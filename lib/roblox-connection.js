// Fixed, read-only Roblox Open Cloud connections. Never forward arbitrary URLs,
// request private server receipts, or use a visitor's token in shared caches.
import {createHash} from 'node:crypto';
import {AUTH,BADGE_SCOPE,seal,unseal} from './roblox-auth.js';
import {cached,validId} from './providers.js';
const CLOUD='https://apis.roblox.com';
export const scopeSets={
 account:['openid','profile',BADGE_SCOPE],
 creator:['openid','profile',BADGE_SCOPE,'universe:read','universe.analytics:read','universe.event:read'],
 community:['openid','profile',BADGE_SCOPE,'group:read'],
 full:['openid','profile',BADGE_SCOPE,'universe:read','universe.analytics:read','universe.event:read','group:read']
};
export const allScopes=[...new Set(Object.values(scopeSets).flat())];
export const scopesOf=s=>[...new Set(String(s||'').split(/\s+/).map(v=>v==='openid:read'?'openid':v==='profile:read'?'profile':v).filter(v=>allScopes.includes(v)))];
export const has=(s,scope)=>Array.isArray(s?.scopes)&&s.scopes.includes(scope);
export const cloudId=v=>typeof v==='string'&&/^\d{1,32}$/.test(v)&&!/^0+$/.test(v);
const fail=(status,message)=>Object.assign(new Error(message),{status});
const str=(x,n=150)=>typeof x==='string'?x.slice(0,n):null;
const number=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const cursor=(v,old='')=>typeof v==='string'&&v.length>0&&v.length<=1024&&v!==old?v:null;
function privateRequest(path,token,body){
 if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//'))throw fail(400,'Invalid Roblox path');
 return fetch(CLOUD+path,{headers:{Accept:'application/json',Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(8000),redirect:'error'}).then(async r=>{if(!r.ok)throw fail(r.status,'Roblox denied or could not complete this request.');return r.json();});
}
export async function identity(token){
 const r=await privateRequest('/oauth/v1/userinfo',token);
 if(!cloudId(r.sub))throw fail(502,'Roblox identity unavailable');
 let profileUrl=null;try{const u=new URL(r.profile);if(u.origin==='https://www.roblox.com'&&/^\/users\/\d{1,16}\/profile\/?$/.test(u.pathname)&&!u.search&&!u.hash)profileUrl=u.href;}catch{}
 return {subject:r.sub,displayName:str(r.name??r.nickname,80),username:str(r.preferred_username,80),profileUrl};
}
const requireScope=(s,scope)=>{if(!has(s,scope))throw fail(403,'Connect with the permission required for this tool.');};
const query=(path,params)=>path+'?'+new URLSearchParams(params);
const categories={
 badges:{filter:'badges=true',idFilter:'badgeIds',details:'badgeDetails',key:'badgeId',type:'Badge'},
 passes:{filter:'gamePasses=true',idFilter:'gamePassIds',details:'gamePassDetails',key:'gamePassId',type:'Game pass'},
 assets:{filter:'inventoryItemAssetTypes=*',idFilter:'assetIds',details:'assetDetails',key:'assetId',type:'Asset'},
 collectibles:{filter:'onlyCollectibles=true;inventoryItemAssetTypes=*',details:'assetDetails',key:'assetId',type:'Collectible'}
};
export const inventoryCategories=Object.keys(categories);
let metadataBlockedUntil=0;
async function badgeNames(rows){
 for(let i=0;i<rows.length&&Date.now()>=metadataBlockedUntil;i+=3)await Promise.all(rows.slice(i,i+3).map(async item=>{
  if(!validId(item.id))return;
  const url='https://badges.roblox.com/v1/badges/'+item.id;
  try{const d=await cached(url,600000,async()=>{const r=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(2500)});if(!r.ok){if([401,403,429].includes(r.status))metadataBlockedUntil=Date.now()+60000;throw Error('Badge metadata unavailable');}return r.json();});if(String(d.id)===item.id){item.name=str(d.name);item.description=str(d.description,500);}}catch{}
 }));
}
async function assetNames(rows){
 const ids=rows.map(r=>r.id).filter(validId);if(!ids.length||Date.now()<metadataBlockedUntil)return;
 try{
  const r=await fetch('https://catalog.roblox.com/v1/catalog/items/details',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({items:ids.map(id=>({itemType:'Asset',id:Number(id)}))}),signal:AbortSignal.timeout(3000),redirect:'error'});
  if(!r.ok){if([401,403,429].includes(r.status))metadataBlockedUntil=Date.now()+60000;return;}
  const d=await r.json(),by=new Map((Array.isArray(d.data)?d.data:[]).filter(x=>ids.includes(String(x.id))&&x.itemType==='Asset').map(x=>[String(x.id),x]));
  for(const row of rows){const x=by.get(row.id);if(x){row.name=str(x.name);row.description=str(x.description,500);row.publicPrice=number(x.price);}}
 }catch{}
}
async function pictures(rows,category){
 if(category==='passes')return {};
 const ids=[...new Set(rows.map(r=>r.id).filter(validId))];if(!ids.length)return {};
 const badge=category==='badges',url='https://thumbnails.roblox.com/v1/'+(badge?'badges/icons':'assets')+'?'+new URLSearchParams({[badge?'badgeIds':'assetIds']:ids.join(','),size:'150x150',format:'Png',isCircular:'false'});
 try{const t=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(2500)});if(!t.ok)throw Error('Thumbnail unavailable');const r=await t.json();
  return Object.fromEntries((Array.isArray(r.data)?r.data:[]).flatMap(x=>{try{const u=new URL(x.imageUrl);return ids.includes(String(x.targetId))&&x.state==='Completed'&&u.protocol==='https:'&&(u.hostname==='rbxcdn.com'||u.hostname.endsWith('.rbxcdn.com'))?[[String(x.targetId),u.href]]:[];}catch{return [];}}));
 }catch{return {};}
}
export async function inventory(session,category,pageToken='',itemId=''){
 requireScope(session,BADGE_SCOPE);const spec=categories[category];if(!Object.hasOwn(categories,category)||!cloudId(session.user?.subject)||pageToken.length>1024||itemId&&(!spec.idFilter||!cloudId(itemId)))throw fail(400,'Invalid inventory request.');
 const subject=session.user.subject, params={filter:itemId?spec.idFilter+'='+itemId:spec.filter,maxPageSize:'8',...(pageToken?{pageToken}:{})};
 const data=await privateRequest(query('/cloud/v2/users/'+subject+'/inventory-items',params),session.token);
 if(!Array.isArray(data.inventoryItems))throw fail(502,'Unexpected Roblox inventory response.');
 const seen=new Set(),rows=[];
 for(const x of data.inventoryItems.slice(0,8)){
  const details=x?.[spec.details],id=String(details?.[spec.key]??'');
  if(typeof x?.path!=='string'||!x.path.startsWith('users/'+subject+'/inventory-items/')||!cloudId(id)||itemId&&itemId!==id||seen.has(id))continue;
  seen.add(id); rows.push({id,type:category==='assets'||category==='collectibles'?str(details.inventoryItemAssetType,60)||spec.type:spec.type,addedAt:iso(x.addTime),name:null});
 }
 if(category==='badges')await badgeNames(rows);else if(category==='assets'||category==='collectibles')await assetNames(rows);
 const images=await pictures(rows,category);
 return {items:rows.map(r=>({...r,icon:images[r.id]||null})),nextCursor:cursor(data.nextPageToken,pageToken),category,source:'Roblox Open Cloud · your authorized inventory'};
}
// Only explicit resource IDs from Roblox's authorization grant are eligible;
// never turn wildcard resource grants into guessed or enumerated universes.
export function grantedUniverses(body){
 if(!Array.isArray(body?.resource_infos))throw fail(502,'Unexpected Roblox resource response.');
 const ids=new Set();
 for(const entry of body.resource_infos.slice(0,100))for(const id of (Array.isArray(entry?.resources?.universe?.ids)?entry.resources.universe.ids:[]))if(typeof id==='string'&&validId(id))ids.add(id);
 return [...ids].slice(0,50);
}
async function resources(s,c){
 requireScope(s,'universe:read');
 const r=await fetch(AUTH+'/token/resources',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:s.token,client_id:c.client,client_secret:c.secret}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok)throw fail(r.status,'Roblox could not retrieve your authorized experiences.');
 return grantedUniverses(await r.json());
}
export async function experiences(s,c){
 const ids=await resources(s,c);
 let data=[];if(ids.length){try{const url='https://games.roblox.com/v1/games?'+new URLSearchParams({universeIds:ids.join(',')});const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'error'});if(!r.ok)throw Error();const d=await r.json();data=Array.isArray(d.data)?d.data:[];}catch{}}
 const by=new Map(data.filter(g=>ids.includes(String(g.id))).map(g=>[String(g.id),g]));
 return {games:ids.map(id=>{const g=by.get(id);return {id,name:str(g?.name)||'Universe '+id,publicMetadata:!!g,playing:number(g?.playing),visits:number(g?.visits),favorites:number(g?.favoritedCount)};}),source:'Roblox OAuth resource grant + public game metadata',limit:50};
}
async function checkUniverse(s,c,id,scope){requireScope(s,scope);if(!validId(id))throw fail(400,'Invalid universe ID.');if(!(await resources(s,c)).includes(String(id)))throw fail(403,'This experience is not in your explicitly authorized resource list.');}
export async function universeInfo(s,c,id){
 await checkUniverse(s,c,id,'universe:read');
 const d=await privateRequest('/cloud/v2/universes/'+id,s.token);
 if(typeof d.path!=='string'||d.path!=='universes/'+id)throw fail(502,'Unexpected Roblox experience response.');
 return {id:String(id),name:str(d.displayName??d.name),description:str(d.description,500),createdAt:iso(d.createTime),updatedAt:iso(d.updateTime),visibility:str(d.visibility??d.privacyType,50),source:'Roblox Open Cloud · authorized experience settings'};
}
// Approved aggregate metrics only, with no audience/demographic breakdowns.
export const metrics={DailyActiveUsers:'Daily active users',AverageSessionLengthMinutes:'Average session length (minutes)',AveragePlayTimeMinutesPerDAU:'Average playtime per daily active user (minutes)',ForwardD1Retention:'Day 1 retention (provider value)',ForwardD7Retention:'Day 7 retention (provider value)'};
const fingerprint=s=>createHash('sha256').update(s.token).digest('base64url');
function windowFor(days,now=Date.now()){
 const end=Math.floor(now/86400000)*86400000;
 return {startTime:new Date(end-days*86400000).toISOString(),endTime:new Date(end).toISOString()};
}
export function metricPoints(body,w){
 if(!Array.isArray(body?.response?.values))throw fail(502,'Unexpected Roblox metric response.');
 const rows=new Map(),from=Date.parse(w.startTime),to=Date.parse(w.endTime);
 for(const series of body.response.values.slice(0,5)){if(!Array.isArray(series.dataPoints)||Array.isArray(series.breakdowns)&&series.breakdowns.length)continue;
  for(const p of series.dataPoints.slice(0,100)){const t=Date.parse(p.time);if(Number.isFinite(t)&&t>=from&&t<to&&number(p.value)!==null)rows.set(t,p.value);}
 }
 return [...rows].sort((a,b)=>a[0]-b[0]).map(([t,value])=>({time:new Date(t).toISOString(),value}));
}
const operationRegex=id=>new RegExp('^v1/universes/'+id+'/operations/metrics/([A-Za-z0-9_-]{1,160})$');
function metricResponse(s,c,body,meta){
 if(body?.done===false){
  const match=typeof body.path==='string'&&body.path.match(operationRegex(meta.id));if(!match)throw fail(502,'Invalid Roblox operation response.');
  return {pending:true,ticket:seal(c,{...meta,operation:match[1],session:fingerprint(s),expires:Math.min(s.expires,Date.now()+600000)},'metric'),metric:meta.metric,window:meta.window};
 }
 if(body?.error)throw fail(502,'Roblox metric query did not complete.');
 if(body?.done!==true)throw fail(502,'Unexpected Roblox metric response.');
 return {pending:false,metric:meta.metric,window:meta.window,points:metricPoints(body,meta.window),source:'Roblox Creator Analytics (authorized aggregate)'};
}
export async function metric(s,c,id,key,days){
 if(!Object.hasOwn(metrics,key)||![7,30,90].includes(days))throw fail(400,'Invalid analytics metric or date range.');
 await checkUniverse(s,c,id,'universe.analytics:read');
 const window=windowFor(days),body=await privateRequest('/analytics-query-api/v1/universes/'+id+'/metrics',s.token,{metric:key,granularity:'OneDay',...window});
 return metricResponse(s,c,body,{id:String(id),metric:key,window});
}
export async function pollMetric(s,c,ticket){
 const meta=unseal(c,ticket,'metric');if(!meta||meta.session!==fingerprint(s)||!validId(meta.id)||!Object.hasOwn(metrics,meta.metric)||!/^[-\w]{1,160}$/.test(meta.operation))throw fail(400,'This metric request is expired or invalid.');
 await checkUniverse(s,c,meta.id,'universe.analytics:read');
 const data=await privateRequest('/analytics-query-api/v1/universes/'+meta.id+'/operations/metrics/'+meta.operation,s.token);
 return metricResponse(s,c,data,meta);
}
export async function events(s,c,id,pageToken=''){
 if(pageToken.length>1024)throw fail(400,'Invalid page token.');await checkUniverse(s,c,id,'universe.event:read');
 const params={pageSize:'20',endsAfter:new Date(Date.now()-30*86400000).toISOString(),...(pageToken?{pageToken}:{})};
 const b=await privateRequest(query('/virtual-events/v3/universes/'+id+'/game-events',params),s.token);
 const arr=b.gameEvents??b.events;if(!Array.isArray(arr))throw fail(502,'Unexpected Roblox events response.');
 const items=arr.slice(0,20).flatMap(x=>{if(x.universeId!=null&&String(x.universeId)!==String(id))return [];return [{title:str(x.title,150)||'Untitled event',description:str(x.description,500),startTime:iso(x.startTime),endTime:iso(x.endTime),visibility:str(x.visibility,30)}];});
 return {items,nextCursor:cursor(b.nextPageToken,pageToken),source:'Roblox Open Cloud experience events'};
}
export async function communityRoles(s,id,pageToken=''){
 requireScope(s,'group:read');if(!validId(id)||pageToken.length>1024)throw fail(400,'Invalid community request.');
 const b=await privateRequest(query('/cloud/v2/groups/'+id+'/roles',{maxPageSize:'25',...(pageToken?{pageToken}:{})}),s.token);
 if(!Array.isArray(b.groupRoles??b.roles))throw fail(502,'Unexpected Roblox community roles response.');
 const items=(b.groupRoles??b.roles).slice(0,25).flatMap(x=>{
  if(typeof x.path!=='string'||!new RegExp('^groups/'+id+'/roles/\\d+$').test(x.path))return [];
  return [{name:str(x.displayName??x.name,100)||'Role',rank:number(x.rank),memberCount:number(x.memberCount),description:str(x.description,300)}];
 });
 return {items,nextCursor:cursor(b.nextPageToken,pageToken),source:'Roblox Open Cloud community roles'};
}
