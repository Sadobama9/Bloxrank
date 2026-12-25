import {archiveConfig,archiveRPC} from '../lib/archive-db.js';
import {cacheResponse,validId} from '../lib/providers.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET')return res.status(405).json({error:'GET only'});
 const q=new URL(req.url,'http://x').searchParams,mode=q.get('mode')||'status',id=q.get('id'),search=(q.get('search')||'').trim(),sort=q.get('sort')||'playing',page=Number(q.get('page')||1),days=Number(q.get('days')||30);
 if(!['status','catalog','history','web'].includes(mode)||mode==='history'&&!validId(id)||search.length>80||!['playing','name','recent'].includes(sort)||!Number.isInteger(page)||page<1||page>3334||![7,30,90].includes(days))return res.status(400).json({error:'Invalid archive request'});
 const c=archiveConfig();
 if(!c)return res.status(200).json({configured:false,indexingEnabled:false,games:[],points:[],done:true});
 try{
  const d=await archiveRPC(c,'br43_read',{p_mode:mode,p_id:mode==='history'?Number(id):null,p_search:search,p_sort:sort,p_page:page,p_days:days});
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error('Invalid archive result');
  cacheResponse(res,mode==='status'?30:300);return res.status(200).json({...d,configured:true,indexingEnabled:c.enabled&&c.cronReady,source:mode==='web'?'Roblox public sitemap · unverified game links':'BloxRank archive · sampled public game data',retrievedAt:new Date().toISOString()});
 }catch(e){if(mode==='web'&&e.invalidMode)return res.status(200).json({configured:true,webMigrationRequired:true,games:[],done:true,coverage:0,source:'Roblox web discoveries'});return res.status(503).json({error:'Archive unavailable. Check database setup or try again later.'});}
}
