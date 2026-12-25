import {dev,array,validId,cacheResponse,cached,json} from '../lib/providers.js';
import {suiteGame,mergeSuiteRows} from '../lib/intelligence-suite.js';
const lists=[
 ['popular','/lists/top-playing-now?limit=100'],
 ['rising','/lists/rising?limit=100&window=24h'],
 ['new','/lists/new?limit=100&days=30']
];
function rows(body,max){return array(body,['games','items','results','rows','list']).slice(0,max).map(g=>suiteGame(g)).filter(Boolean);}
async function pool(){
 const started=Date.now(),results=await Promise.allSettled(lists.map(async ([name,path])=>[name,rows(await dev(path),100).filter(g=>g.name)]));
 const inputs=[],unavailable=[];
 results.forEach((r,i)=>r.status==='fulfilled'?inputs.push(r.value):unavailable.push(lists[i][0]));
 let games=mergeSuiteRows(inputs);
 // One bounded batch only, prioritizing rising candidates that need measured growth.
 const missing=games.filter(g=>g.change24h==null||g.change1h==null||g.rating==null||g.genre==null||g.createdAt==null)
 .sort((a,b)=>Number(b.lists.includes('rising'))-Number(a.lists.includes('rising'))||Number(b.lists.includes('new'))-Number(a.lists.includes('new')));
 const ids=missing.slice(0,50).map(g=>g.id).sort((a,b)=>a-b);
 if(ids.length&&Date.now()-started<14000){
  try{
   const wanted=new Set(ids),by=new Map(games.map(g=>[g.id,g]));
   const extra=rows(await dev('/games?ids='+ids.join(',')),50).filter(g=>wanted.has(g.id)).map(g=>({...g,name:g.name||by.get(g.id)?.name}));
   games=mergeSuiteRows([...inputs,['batch',extra]]);
  }catch{unavailable.push('batch growth');}
 }else if(ids.length)unavailable.push('batch growth');
 if(!inputs.length)throw Error('Provider pool unavailable');
 return {games,coverage:Object.fromEntries(inputs.map(([key,g])=>[key,g.length])),unavailable,partial:unavailable.length>0};
}
async function watch(ids){
 const wanted=new Set(ids),sources=[['games','/games?ids='],['dashboard','/dashboard?ids=']];
 const officialUrl='https://games.roblox.com/v1/games?universeIds='+ids.join(',');
 const official=cached(officialUrl,120000,()=>json(officialUrl)).then(body=>array(body,['games']).slice(0,12).map(g=>suiteGame(g,'roblox')).filter(g=>g&&wanted.has(g.id)&&g.placeId&&g.name)).catch(()=>null);
 const results=await Promise.allSettled(sources.map(async ([key,path])=>[key,rows(await dev(path+ids.join(',')),12).filter(g=>wanted.has(g.id))]));
 const inputs=[],unavailable=[];
 // dashboard supplies weekly/peak observations, games supplies recent measured growth.
 results.forEach((r,i)=>r.status==='fulfilled'?inputs.push(r.value):unavailable.push(sources[i][0]));
 const live=await official;
 if(live)inputs.push(['official',live]);else unavailable.push('Roblox metadata');
 if(!inputs.length)throw Error('Watchlist sources unavailable');
 // Some provider batch rows may omit a name. Preserve confirmed ID rows for use with
 // the name already saved locally, instead of dropping metrics or inventing a game.
 const names=new Map(inputs.flatMap(([,rs])=>rs.filter(g=>g.name).map(g=>[g.id,g.name])));
 const data=inputs.map(([k,rs])=>[k,rs.map(g=>({...g,name:g.name||names.get(g.id)||'Game '+g.id}))]);
 const games=mergeSuiteRows(data).map(g=>({...g,name:names.has(g.id)?g.name:null}));
 return {games,unavailable,partial:unavailable.length>0,total:ids.length};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET')return res.status(405).json({error:'GET only'});
 const q=new URL(req.url,'http://x').searchParams,mode=q.get('mode')||'pool',raw=(q.get('ids')||'').split(',');
 if(!['pool','watch'].includes(mode)||mode==='watch'&&(raw.length>12||!raw.every(validId))||mode==='pool'&&q.has('ids'))return res.status(400).json({error:'Invalid intelligence request'});
 try{
  const data=mode==='pool'?await pool():await watch([...new Set(raw.map(Number))].sort((a,b)=>a-b));
  cacheResponse(res,data.partial?60:300);return res.status(200).json({...data,source:mode==='watch'?'Roblox public metadata + DevStack statistics':'DevStack public game statistics',retrievedAt:new Date().toISOString()});
 }catch{return res.status(502).json({error:'Intelligence provider temporarily unavailable. Live game tools remain available.'});}
}
