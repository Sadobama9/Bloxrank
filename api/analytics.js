import {dev,array,normDev,validId,cacheResponse} from '../lib/providers.js';
import {normalizeChanges} from '../lib/discovery-sources.js';
import {scanGames} from '../lib/scan.js';
import {normalizeEngagement} from '../lib/analytics.js';
import {archivedGrowth} from '../lib/archive-signals.js';
import {exploreIntelligence,exploreViews} from '../lib/explore-intelligence.js';
export default async function handler(req,res){
 const q=new URL(req.url,'http://x').searchParams,mode=q.get('mode'),id=q.get('id'),list=q.get('list')||'rising',range=q.get('range')||'24h';
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET')return res.status(405).json({error:'GET only'});
 if(mode==='explore'){
  const view=q.get('view')||'all',page=Number(q.get('page')||1);
  if(!exploreViews.includes(view)||!Number.isInteger(page)||page<1||page>1667)return res.status(400).json({error:'Invalid discovery view or page'});
  try{const data=await exploreIntelligence(view,page);cacheResponse(res,data.partial?60:180);return res.status(200).json({...data,source:'Verified Roblox metadata, DevStack charts and BloxRank archive',retrievedAt:new Date().toISOString()});}catch{return res.status(502).json({error:'Discovery temporarily unavailable. Retry to continue.'});}
 }
 if(mode==='scan'){
  const raw=(q.get('ids')||'').split(',');
  if(!raw.length||raw.length>50||!raw.every(validId))return res.status(400).json({error:'Supply up to 50 valid universe IDs'});
  const ids=[...new Set(raw.map(Number))].sort((a,b)=>a-b);
  try{const data=await scanGames(ids);cacheResponse(res,data.partial?30:120);return res.status(200).json({...data,retrievedAt:new Date().toISOString()});}
  catch{return res.status(502).json({error:'Game intelligence temporarily unavailable'});}
 }
 if(mode==='coverage'){try{const b=await dev('/stats',300000);if(!Number.isSafeInteger(b?.trackedGames)||b.trackedGames<0)throw Error('Invalid coverage');cacheResponse(res,300);return res.status(200).json({trackedGames:b.trackedGames,playingInTracked:Number.isFinite(b.playingInTracked)&&b.playingInTracked>=0?b.playingInTracked:null,lastUpdate:Number.isFinite(b.lastUpdate)&&b.lastUpdate>1e9?b.lastUpdate*1000:null,source:'DevStack',retrievedAt:new Date().toISOString()});}catch{return res.status(502).json({error:'Provider coverage unavailable'});}}
 if(!['list','game','engagement','changes'].includes(mode)||(mode!=='list'&&!validId(id))||(mode==='list'&&(!['rising','new','breakout'].includes(list)||!['1h','24h','7d'].includes(range))))return res.status(400).json({error:'Invalid analytics request'});
 try{
  let data;
  if(mode==='list'){
   const path=`/lists/${list}?limit=100${list==='rising'?`&window=${range}`:list==='new'?'&days=30':'&days=45'}`;
   const body=await dev(path), seen=new Set();
   let rows=array(body,['games','items','results','list']).map(normDev).filter(g=>validId(g.id)&&typeof g.name==='string'&&g.name.trim()&&!seen.has(g.id)&&seen.add(g.id));
   if(list==='breakout'||list==='rising'&&range!=='1h'){
    const weekly=list==='rising'&&range==='7d',field=weekly?'changeWeek':'change24h';
    const missing=rows.filter(g=>g[field]==null||g.rating==null||g.playing==null).map(g=>g.id).slice(0,100), byId=new Map();
    const batches=[];for(let i=0;i<missing.length;i+=50)batches.push(missing.slice(i,i+50));
    const extra=await Promise.allSettled(batches.map(ids=>dev(`/${weekly?'dashboard':'games'}?ids=${ids.join(',')}`)));
    for(const r of extra)if(r.status==='fulfilled'){try{for(const raw of array(r.value,['games','items','results','rows'])){const g=normDev(raw);byId.set(g.id,g);}}catch{}}
    rows=rows.map(g=>{const n=byId.get(g.id);return n?{...g,[field]:n[field]??g[field],rating:n.rating??g.rating,playing:n.playing??g.playing}:g;});
   }
   data={rows,list,range};
  }else if(mode==='game'){
   let game=null,trackedSince=null,historyError=null;
   try{
    const body=await dev(`/game/${id}?type=universe`),raw=body.game??body.data?.game??body.data??body;
    game=normDev(raw);if(game.id!==Number(id))throw Error('Mismatched game response');
    trackedSince=Number.isFinite(raw.trackedSince)&&raw.trackedSince>1e9&&raw.trackedSince*1000<=Date.now()+300000?raw.trackedSince*1000:null;
   }catch(e){game=null;historyError=e;}
   if(!Number.isFinite(game?.change24h)||game.change24h< -100){
    const a=(await archivedGrowth([Number(id)]).catch(()=>new Map())).get(Number(id));
    if(a)game={...game,id:Number(id),change24h:a.change24h,growthSource:'BloxRank archive · observed 24h comparison',archiveWindow:{from:a.from,to:a.to}};
   }
   if(!game&&historyError&&historyError.status!==404)throw historyError;
   data={game,tracking:{requested:!historyError,trackedSince}};
  }else if(mode==='changes'){data={changes:normalizeChanges(await dev(`/game/${id}/changes`),id)};
  }else{
   const body=await dev(`/compare?ids=${id}`);data={engagement:normalizeEngagement(body,id)};
  }
  cacheResponse(res);return res.status(200).json({...data,source:'DevStack',retrievedAt:new Date().toISOString()});
 }catch(e){if(mode==='game'&&e.status===404){cacheResponse(res,120);return res.status(200).json({game:null,source:'DevStack',retrievedAt:new Date().toISOString()});}return res.status(502).json({error:'Analytics data temporarily unavailable',detail:e.message});}
}
