import {archiveConfig,archiveRPC} from './archive-db.js';
import {validId,cached} from './providers.js';
const H=3600000;
const validCount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
// Separate archive endpoints, no browser credentials, no schema migration. Only
// already-retained game observations, with exact universe identity and time bounds.
export function archiveChanges(rows,ids,now=Date.now()){
 const allowed=new Set(ids.map(Number)),groups=new Map();
 for(const r of rows||[]){
  const id=Number(r.universe_id),t=Date.parse(r.observed_at);
  if(!allowed.has(id)||!Number.isFinite(t)||t>now||!validCount(r.playing))continue;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push({t,playing:r.playing,source:r.source||'DevStack'});
 }
 const result=new Map();
 for(const [id,pts] of groups){
  const latest=pts.filter(p=>p.t>=now-H).sort((a,b)=>b.t-a.t)[0];
  if(!latest)continue;
  const target=latest.t-24*H;
  const base=pts.filter(p=>p.source===latest.source&&Math.abs(p.t-target)<=H).sort((a,b)=>Math.abs(a.t-target)-Math.abs(b.t-target))[0];
  if(!base||base.playing<=0)continue;
  result.set(id,{change24h:100*(latest.playing-base.playing)/base.playing,from:base.t,to:latest.t});
 }
 return result;
}
export async function archivedGrowth(ids,now=Date.now(),config=archiveConfig()){
 ids=[...new Set(ids.filter(validId).map(Number))].slice(0,50).sort((a,b)=>a-b);
 if(!config||!ids.length)return new Map();
 // 3 hours around yesterday plus latest hour. Cover up to 5 hourly rows per game.
 const iso=t=>new Date(t).toISOString(),url=new URL(config.url+'/rest/v1/br43_samples');
 url.search=new URLSearchParams({select:'universe_id,observed_at,playing,source',universe_id:'in.('+ids.join(',')+')',or:'(and(bucket.gte.'+iso(now-27*H)+',bucket.lte.'+iso(now-22*H)+'),and(bucket.gte.'+iso(now-2*H)+',bucket.lte.'+iso(now)+'))',order:'observed_at.desc',limit:'500'});
 const key='archive-growth:'+config.url+':'+ids.join(',')+':'+Math.floor(now/300000);
 const rows=await cached(key,120000,async()=>{
  const headers={Accept:'application/json',apikey:config.key};if(config.key.startsWith('eyJ'))headers.Authorization='Bearer '+config.key;
  let r=await fetch(url.href,{headers,redirect:'error',signal:AbortSignal.timeout(5000)});
  if(r.status===400){const legacy=await r.json().catch(()=>null);if(legacy?.code==='42703'){
    url.searchParams.set('select','universe_id,observed_at,playing');r=await fetch(url.href,{headers,redirect:'error',signal:AbortSignal.timeout(5000)});
  }}
  if(!r.ok)throw Error('Archive growth unavailable');
  const data=await r.json();if(!Array.isArray(data))throw Error('Unexpected archive growth');return data.slice(0,500);
 });
 return archiveChanges(rows,ids,now);
}
export async function archivePage(page=1,search='',sort='recent'){
 const c=archiveConfig();if(!c)return {games:[],configured:false,done:true,coverage:0};
 return cached('archive-page:'+c.url+':'+page+':'+search+':'+sort,120000,async()=>{
  const d=await archiveRPC(c,'br43_read',{p_mode:'catalog',p_id:null,p_search:search,p_sort:sort,p_page:page,p_days:30});
  if(!Array.isArray(d?.games))throw Error('Invalid archive catalog');
  return {...d,configured:true,games:d.games.filter(g=>validId(g.id)&&validId(g.placeId)&&typeof g.name==='string').slice(0,30)};
 });
}

// Search the stored URL labels without initiating a live crawl. Unknown names
// and universe IDs remain explicitly unverified until opened/collected.
export async function webMatches(search,config=archiveConfig()){
 if(!config||typeof search!=='string'||!search.trim()||search.length>80)return [];
 return cached('web-matches:'+config.url+':'+search.toLowerCase(),180000,async()=>{
  try{
   const d=await archiveRPC(config,'br43_read',{p_mode:'web',p_id:null,p_search:search,p_sort:'recent',p_page:1,p_days:30});
   return (Array.isArray(d?.games)?d.games:[]).filter(g=>validId(g.placeId)&&typeof g.name==='string'&&g.indexOnly===true).slice(0,8).map(g=>({placeId:Number(g.placeId),name:g.name.slice(0,250),slugLabel:g.slugLabel===true,indexOnly:true,playing:null,source:'Roblox public website link'}));
  }catch{return [];} // old schema or transient database outage
 });
}
