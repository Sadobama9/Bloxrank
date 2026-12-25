import {randomUUID,timingSafeEqual} from 'node:crypto';
import {archiveConfig,archiveWriter,archiveRPC} from '../lib/archive-db.js';
import {ArchiveBudget,runIndexer} from '../lib/archive-indexer.js';
function authorized(req,secret){
 const header=req.headers?.authorization;
 if(typeof secret!=='string'||secret.length<16||typeof header!=='string')return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b);
}
function int(env,key,def,min,max){const n=Number(env[key]);return Number.isInteger(n)&&n>=min&&n<=max?n:def;}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const env=process.env,config=archiveConfig(env);
 // No secrets or database needed to upgrade an existing Vercel deployment.
 if(env.BLOXRANK_INDEXER_ENABLED!=='true')return res.status(200).json({status:'disabled'});
 if(!authorized(req,env.CRON_SECRET))return res.status(401).json({error:'Unauthorized'});
 if(!config)return res.status(503).json({error:'Archive database not configured'});
 try{
  const started=Date.now(); const d=await runIndexer({write:archiveWriter(config,randomUUID()),budget:new ArchiveBudget({maxRequests:14}),
   retentionDays:int(env,'BLOXRANK_RETENTION_DAYS',90,7,90),newLimit:int(env,'BLOXRANK_NEW_PER_RUN',4,0,4),
   batchLimit:int(env,'BLOXRANK_BATCHES_PER_RUN',6,1,8)});
  if(d.status!=='skipped'&&Date.now()-started<50000){try{d.workspaceAlerts=await archiveRPC(config,'br50_alerts',{});}catch{d.workspaceAlerts={status:'unavailable'};}}
  return res.status(d.status==='partial'?503:200).json(d);
 }catch{return res.status(503).json({error:'Archive job unavailable; check database setup and cron logs'});}
}
