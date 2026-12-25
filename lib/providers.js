const DEV='https://devstack.works/api';
const memo=new Map(), pending=new Map();
let tail=Promise.resolve(), next=0, blockedUntil=0;
export const finite=v=>typeof v==='number' && Number.isFinite(v)?v:null;
export const validId=v=>/^\d{1,16}$/.test(String(v)) && Number.isSafeInteger(Number(v)) && Number(v)>0;
export async function json(url){const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)});if(!r.ok){const e=new Error(`Upstream returned ${r.status}`);e.status=r.status; e.retryAfter=r.headers.get('retry-after');throw e;}return r.json();}
// Bounded warm-instance cache; shared CDN caching is configured by the API routes.
export async function cached(key,ttl,load){const old=memo.get(key);if(old&&Date.now()-old.at<ttl)return old.value;if(pending.has(key))return pending.get(key);const p=Promise.resolve().then(load).then(value=>{memo.set(key,{at:Date.now(),value});if(memo.size>200)memo.delete(memo.keys().next().value);return value;}).finally(()=>pending.delete(key));pending.set(key,p);return p;}
function devQueue(load){const queuedAt=Date.now();const run=tail.catch(()=>{}).then(async()=>{if(Date.now()<blockedUntil)throw new Error('History provider rate limited; try again later');if(Date.now()-queuedAt>12000)throw new Error('History provider queue busy; retry later');await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));next=Date.now()+1100;try{return await load();}catch(e){if(e.status===429){const retry=Number(e.retryAfter),date=Date.parse(e.retryAfter||'');blockedUntil=Date.now()+Math.max(60000,retry>0?retry*1000:Number.isFinite(date)?date-Date.now():0);}throw e;}});tail=run.catch(()=>{});return run;}
export function dev(path,ttl=900000){return cached(DEV+path,ttl,()=>devQueue(()=>json(DEV+path)));}
// Fixed provider paths only. Share the API pacing and cooldown; never follow links.
export function devPublic(path,maxBytes,ttl){
 if(!['/robots.txt','/sitemap-games.xml'].includes(path))throw Error('Unsupported public index');
 const url='https://devstack.works'+path;
 return cached(url,ttl,()=>devQueue(async()=>{
  const r=await fetch(url,{headers:{Accept:'text/plain, application/xml, text/xml','User-Agent':'BloxRank/4.2 (public game index)'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok){const e=new Error('Public index unavailable');e.status=r.status;e.retryAfter=r.headers.get('retry-after');throw e;}
  if(Number(r.headers.get('content-length'))>maxBytes)throw Error('Public index too large');
  const reader=r.body?.getReader();if(!reader)throw Error('Empty public index');
  let n=0;const chunks=[];try{while(true){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>maxBytes){await reader.cancel();throw Error('Public index too large');}chunks.push(Buffer.from(v.value));}}finally{reader.releaseLock();}
  return Buffer.concat(chunks).toString('utf8');
 }));
}
export function array(body,keys){if(Array.isArray(body))return body;for(const root of [body,body?.data]){if(Array.isArray(root))return root;for(const k of keys)if(Array.isArray(root?.[k]))return root[k];}throw new Error('Unexpected provider response format');}
export function normDev(g){g={...g.game,...g};const id=Number(g.universeId??g.id),placeId=Number(g.placeId??g.rootPlaceId);return {id,placeId,name:g.name,creator:typeof g.creator==='string'?g.creator:g.creator?.name||'Unknown',playing:finite(g.playing),visits:finite(g.visits),favorites:finite(g.favorites),rating:finite(g.likeRatio),genre:g.genre||null,icon:typeof g.icon==='string'&&g.icon.startsWith('https://')?g.icon:null,created:g.created,updated:g.updated,maxPlayers:g.maxPlayers,change1h:finite(g.change1h),change24h:finite(g.change24h),changeWeek:finite(g.changeWeek),revenue:finite(g.estRevenue?.monthlyUsd)};}
export function historyPoints(body){return array(body,['points','history','players','series','samples']).flatMap(p=>{if(!Array.isArray(p))return [];const [sec,playing,max]=p;if(!Number.isFinite(sec)||sec<1e9||sec>Date.now()/1000+300||!Number.isFinite(playing)||playing<0)return [];return [{t:sec*1000,players:playing,peak:finite(max)}];}).sort((a,b)=>a.t-b.t).filter((p,i,a)=>!i||p.t!==a[i-1].t);}
export function roliRows(body){if(!body?.success||!body.games||typeof body.games!=='object')throw new Error('Catalog unavailable');return Object.entries(body.games).flatMap(([placeId,row])=>validId(placeId)&&Array.isArray(row)&&typeof row[0]==='string'&&row[0].trim()&&Number.isFinite(row[1])&&row[1]>=0?[{placeId:Number(placeId),name:row[0],playing:row[1],icon:typeof row[2]==='string'&&row[2].startsWith('https://')?row[2]:null}]:[]);}
export function cacheResponse(res,seconds=900){res.setHeader('Cache-Control',`public, s-maxage=${seconds}, stale-while-revalidate=${seconds}`);}
