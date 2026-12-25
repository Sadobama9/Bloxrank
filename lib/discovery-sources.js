import {cached,dev,devPublic,validId,finite,array} from './providers.js';
const HOST='https://devstack.works',INDEX=HOST+'/sitemap-games.xml';
const nonnegative=v=>finite(v)!==null&&v>=0?v:null;
const text=(v,n=250)=>typeof v==='string'?v.trim().slice(0,n):null;
const ccdn=v=>{try{const u=new URL(v);return u.protocol==='https:'&&(u.hostname==='rbxcdn.com'||u.hostname.endsWith('.rbxcdn.com'))?u.href:null;}catch{return null;}};
// Only the public game sitemap explicitly advertised by the provider. No fetching
// of player/creator pages, arbitrary URLs, linked pages, or HTML/script execution.
export function parseGameIndex(xml){
 if(typeof xml!=='string'||xml.length>2_000_000||!/<urlset(?:\s|>)/i.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid game sitemap');
 const out=[],seen=new Set();
 for(const match of xml.matchAll(/<url(?:\s[^>]*)?>\s*([\s\S]*?)<\/url>/gi)){
  const loc=match[1].match(/<loc>\s*([^<]+?)\s*<\/loc>/i)?.[1];
  if(!loc)continue;let u;try{u=new URL(loc.replaceAll('&amp;','&'));}catch{continue;}
  const id=u.searchParams.get('id');
  if(u.origin!==HOST||u.username||u.password||u.pathname!=='/tracker/game'||!validId(id)||seen.has(Number(id)))continue;
  seen.add(Number(id));const rawDate=match[1].match(/<lastmod>\s*(\d{4}-\d{2}-\d{2})\s*<\/lastmod>/i)?.[1];
  out.push({placeId:Number(id),indexUpdated:rawDate&&Number.isFinite(Date.parse(rawDate))?rawDate:null});
  if(out.length>=20000)break;
 }
 if(!out.length)throw Error('Empty game sitemap');return out;
}
// Fail closed unless robots.txt actively advertises this exact game sitemap.
// The provider currently has a single wildcard group. Reject unclear access rules.
export function permitsIndex(robots){
 if(typeof robots!=='string'||robots.length>100000)return false;
 const lines=robots.split(/\r?\n/).map(l=>l.split('#')[0].trim()).filter(Boolean);
 if(!lines.some(l=>/^sitemap\s*:/i.test(l)&&l.slice(l.indexOf(':')+1).trim()===INDEX))return false;
 for(const line of lines){
  if(/^disallow\s*:/i.test(line)){
   const path=line.slice(line.indexOf(':')+1).trim();
   if(path&&('/sitemap-games.xml'.startsWith(path.replace(/\$$/,''))||path.includes('*')))return false;
  }
 }
 return true;
}
let indexBlocked=0;
export async function gameIndex(){
 if(Date.now()<indexBlocked)throw Error('Public index temporarily unavailable');
 try{return await cached('devstack-game-sitemap',21600000,async()=>{
  const robots=await devPublic('/robots.txt',100000,86400000);
  if(!permitsIndex(robots))throw Error('Public index is not permitted');
  const xml=await devPublic('/sitemap-games.xml',2000000,21600000);
  return parseGameIndex(xml);
 });}catch(e){indexBlocked=Date.now()+300000;throw e;}
}
export function indexedRows(index,catalog){
 const byId=new Map((catalog||[]).map(g=>[Number(g.placeId),g]));
 return index.map(x=>{const g=byId.get(x.placeId);return {...x,...(g||{}),placeId:x.placeId,name:g?.name||`Experience ${x.placeId}`,playing:g?.playing??null,icon:g?.icon??null,indexOnly:!g,source:g?'DevStack index + tracked catalog':'DevStack public index'};});
}
export function providerGame(raw){
 const id=Number(raw?.universeId??raw?.id),placeId=Number(raw?.placeId??raw?.rootPlaceId);
 if(!validId(id)||!validId(placeId)||!text(raw?.name))return null;
 const creator=raw.creator,ratio=finite(raw.likeRatio);
 return {id,placeId,name:text(raw.name),creator:text(typeof creator==='string'?creator:creator?.name,150)||'Unknown',creatorId:validId(creator?.id)?Number(creator.id):null,creatorType:['User','Group'].includes(creator?.type)?creator.type:null,playing:nonnegative(raw.playing),visits:nonnegative(raw.visits),favorites:nonnegative(raw.favorites),rating:ratio!==null&&ratio>=0&&ratio<=100?ratio:null,genre:text(raw.genre,100),created:text(raw.created,50),updated:text(raw.updated,50),maxPlayers:nonnegative(raw.maxPlayers),icon:ccdn(raw.icon),change24h:finite(raw.change24h),change1h:finite(raw.change1h),source:'DevStack',trackedSince:nonnegative(raw.trackedSince)};
}
export async function searchProvider(q){
 const raw=await dev('/search?'+new URLSearchParams({q}),300000),seen=new Set();
 return array(raw,['games','items','results']).slice(0,10).map(providerGame).filter(g=>g&&!seen.has(g.id)&&seen.add(g.id));
}
export function mergeSearch(official,additional){
 const ids=new Set(),places=new Set(),rows=[];
 for(const g of [...official,...additional]){
  if(!validId(g?.placeId)||places.has(g.placeId)||validId(g.id)&&ids.has(g.id))continue;
  places.add(g.placeId);if(validId(g.id))ids.add(g.id);rows.push(g);
 }
 return rows.slice(0,50);
}
export async function providerDetail(id,place){
 const raw=await dev(place?`/game/${place}`:`/game/${id}?type=universe`);
 const game=providerGame(raw?.game??raw?.data?.game??raw?.data??raw);
 if(!game||(id&&game.id!==Number(id))||(place&&game.placeId!==Number(place)))return null;
 return game;
}
export function normalizeChanges(body,id,now=Date.now()){
 if(Number(body?.universeId)!==Number(id)||!Array.isArray(body.changes))throw Error('Invalid game changes');
 return body.changes.flatMap(c=>{
  const t=nonnegative(c?.ts);if(t===null||t<1e9||t*1000>now+300000||!['update','title','name','icon','thumbnail','chart','chart-entry','chart_entry','chartEnter','chartEntry'].includes(c.kind))return [];
  const impact=c.impact,before=nonnegative(impact?.before),after=nonnegative(impact?.after),pct=finite(impact?.pct);
  return [{t:t*1000,kind:c.kind,before:['title','name','chart','chart-entry','chart_entry','chartEnter','chartEntry'].includes(c.kind)?text(c.before):null,after:['title','name','chart','chart-entry','chart_entry','chartEnter','chartEntry'].includes(c.kind)?text(c.after):null,playing:nonnegative(c.playing),impact:before!==null&&after!==null?{before,after,pct:pct!==null&&pct>=-100?pct:null,full:impact.full===true}:null}];
 }).sort((a,b)=>b.t-a.t).slice(0,60);
}
