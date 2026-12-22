import {dev,array,normDev,validId,cacheResponse,json} from '../lib/providers.js';
export function trendRows(body){return array(body,['games','items','results','list']).map(normDev).filter(g=>validId(g.id)&&typeof g.name==='string');}
export default async function handler(req,res){const p=new URL(req.url,'http://x').searchParams,range=p.get('range')||'24h';res.setHeader('Cache-Control','no-store');if(!['1h','24h','7d'].includes(range))return res.status(400).json({error:'Invalid range'});try{
  // Fixed upstream chart query: no per-visitor history collection or 100 individual requests.
  const body=await dev('/lists/top-playing-now?limit=100');const games=trendRows(body);
  let details=games;
  if(range!=='1h'||!games.some(g=>g.change1h!==null)){
    const ids=[...new Set(games.map(g=>g.id))].slice(0,100);const batches=[];for(let i=0;i<ids.length;i+=50)batches.push(ids.slice(i,i+50));
    const result=await Promise.allSettled(batches.map(b=>dev(`/${range==='7d'?'dashboard':'games'}?ids=${b.join(',')}`)));
    const byId=new Map();for(const r of result)if(r.status==='fulfilled'){try{for(const g of array(r.value,['games','items','results'])){const n=normDev(g);byId.set(n.id,n);}}catch{}}
    details=games.map(g=>{const n=byId.get(g.id);return n?{...g,change1h:n.change1h??g.change1h,change24h:n.change24h??g.change24h,changeWeek:n.changeWeek??g.changeWeek,playing:n.playing??g.playing}:g;});
  }
  const field=range==='1h'?'change1h':range==='24h'?'change24h':'changeWeek';const rows=details.flatMap(g=>{const pct=g[field];if(pct===null||!Number.isFinite(pct))return [];const base=range!=='7d'&&g.playing!==null&&pct>-100?g.playing/(1+pct/100):null;return [{...g,pct,diff:base!==null?Math.round(g.playing-base):null}];});
  if(!rows.length)throw new Error('No historical change statistics returned');
  cacheResponse(res);return res.status(200).json({rows,covered:rows.length,total:games.length,range,source:'DevStack',retrievedAt:new Date().toISOString()});
}catch(e){
  try{const body=await json('https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=bloxrank&device=computer&country=all&sortId=top-trending');const chart=(body.games||[]).filter(g=>validId(g.universeId)&&typeof g.name==='string'&&!g.isSponsored).map(g=>({id:Number(g.universeId),name:g.name,playing:typeof g.playerCount==='number'?g.playerCount:null}));if(!chart.length)throw new Error('Chart empty');cacheResponse(res,120);return res.status(200).json({rows:[],chart,range,source:'Roblox Top Trending chart',historyUnavailable:true,retrievedAt:new Date().toISOString()});}catch{return res.status(502).json({error:'Historical trends temporarily unavailable',detail:e.message});}
}}
