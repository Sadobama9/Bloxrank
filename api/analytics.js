import {dev,array,normDev,validId,cacheResponse} from '../lib/providers.js';
import {normalizeEngagement} from '../lib/analytics.js';
export default async function handler(req,res){
 const q=new URL(req.url,'http://x').searchParams,mode=q.get('mode'),id=q.get('id'),list=q.get('list')||'rising',range=q.get('range')||'24h';
 res.setHeader('Cache-Control','no-store');
 if(!['list','game','engagement'].includes(mode)||(mode!=='list'&&!validId(id))||(mode==='list'&&(!['rising','new','breakout'].includes(list)||!['1h','24h','7d'].includes(range))))return res.status(400).json({error:'Invalid analytics request'});
 try{
  let data;
  if(mode==='list'){
   const path=`/lists/${list}?limit=100${list==='rising'?`&window=${range}`:list==='new'?'&days=30':'&days=45'}`;
   const body=await dev(path), seen=new Set();
   let rows=array(body,['games','items','results','list']).map(normDev).filter(g=>validId(g.id)&&typeof g.name==='string'&&g.name.trim()&&!seen.has(g.id)&&seen.add(g.id));
   if(list==='rising'&&range!=='1h'){
    const field=range==='7d'?'changeWeek':'change24h';
    const missing=rows.filter(g=>g[field]==null||g.rating==null||g.playing==null).map(g=>g.id).slice(0,100), byId=new Map();
    const batches=[];for(let i=0;i<missing.length;i+=50)batches.push(missing.slice(i,i+50));
    const extra=await Promise.allSettled(batches.map(ids=>dev(`/${range==='7d'?'dashboard':'games'}?ids=${ids.join(',')}`)));
    for(const r of extra)if(r.status==='fulfilled'){try{for(const raw of array(r.value,['games','items','results','rows'])){const g=normDev(raw);byId.set(g.id,g);}}catch{}}
    rows=rows.map(g=>{const n=byId.get(g.id);return n?{...g,[field]:n[field]??g[field],rating:n.rating??g.rating,playing:n.playing??g.playing}:g;});
   }
   data={rows,list,range};
  }else if(mode==='game'){
   const body=await dev(`/game/${id}?type=universe`),game=normDev(body.game??body.data?.game??body.data??body);
   if(game.id!==Number(id))throw Error('Mismatched game response');
   data={game};
  }else{
   const body=await dev(`/compare?ids=${id}`);data={engagement:normalizeEngagement(body,id)};
  }
  cacheResponse(res);return res.status(200).json({...data,source:'DevStack',retrievedAt:new Date().toISOString()});
 }catch(e){return res.status(502).json({error:'Analytics data temporarily unavailable',detail:e.message});}
}
