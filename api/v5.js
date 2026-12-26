import {archiveConfig,archiveRPC} from '../lib/archive-db.js';
import {authConfig,readSession} from '../lib/roblox-auth.js';
import {parseIds,ownerKey,market,gameEvidence,passes,avatars,workspaceData,assistantEvidence,dataAnswer} from '../lib/v5-server.js';
import {aiConfig,aiStatus,answerWithAI} from '../lib/v5-ai.js';
import {researchMarket,researchFeed} from '../lib/research-server.js';
import {sanitizeJournal} from '../lib/research.js';
import {cacheResponse} from '../lib/providers.js';
const error=(res,status,message)=>res.status(status).json({error:message});
const body=(req,max=36000)=>{let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{throw Object.assign(Error('Invalid JSON.'),{status:400});}if(!b||typeof b!=='object'||Array.isArray(b)||Buffer.byteLength(JSON.stringify(b))>max)throw Object.assign(Error('Invalid request body.'),{status:400});return b;};
const sameOrigin=(req,c)=>{const origin=req.headers?.origin;return typeof origin==='string'&&!!c&&origin===new URL(c.redirect).origin;};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Cookie');
 const q=new URL(req.url,'http://localhost').searchParams,mode=q.get('mode')||'config',method=req.method||'GET',c=archiveConfig(),auth=authConfig(),session=readSession(req,auth),owner=session?.user?.subject&&/^\d{1,32}$/.test(session.user.subject)?ownerKey(session.user.subject,auth.client):null,ai=aiConfig();
 const horizon=Number(q.get('horizon')||1);
 if(![1,3,7].includes(horizon))return error(res,400,'Invalid forecast horizon.');
 try{
  if(mode==='config'&&method==='GET'){
   const usage=await aiStatus(c,ai,owner);
   return res.status(200).json({generativeConfigured:!!ai&&!!c,connected:!!owner,cloudConfigured:!!c,authConfigured:!!auth,aiProvider:ai?'Cloudflare':null,aiBudget:ai?.budget??null,aiQuotaReady:!!usage,aiUsage:usage});
  }
  if(mode==='research-journal'){
   if(!owner)return error(res,401,'Connect your Roblox account first.');
   if(!c)return error(res,503,'Research database not configured.');
   if(method==='GET')return res.status(200).json(await archiveRPC(c,'br55_journal',{p_owner:owner,p_op:'load'}));
   if(method!=='POST'||!sameOrigin(req,auth))return error(res,403,'Use BloxRank to modify your research journal.');
   const b=body(req,62000),op=b.op;if(!['save','delete'].includes(op)||!Number.isSafeInteger(b.revision)||b.revision<0)return error(res,400,'Invalid journal revision.');
   let data=null;if(op==='save'){try{data=sanitizeJournal(b.data);}catch{return error(res,400,'Invalid research journal.');}}
   const d=await archiveRPC(c,'br55_journal',{p_owner:owner,p_op:op,p_data:data,p_revision:b.revision});
   return res.status(d.conflict?409:d.capacity?503:200).json(d.conflict?{...d,error:'Research journal changed. Load the latest revision first.'}:d.capacity?{...d,error:'Research journal capacity reached.'}:d);
  }
  if(mode==='workspace'){
   if(!owner)return error(res,401,'Connect your Roblox account first.');
   if(!c)return error(res,503,'Workspace database is not configured.');
   if(method==='GET')return res.status(200).json(await archiveRPC(c,'br50_workspace',{p_owner:owner,p_op:'load'}));
   if(method!=='POST'||!sameOrigin(req,auth))return error(res,403,'Use the BloxRank website to modify your workspace.');
   const b=body(req),op=b.op==='delete'?'delete':'save';if(op==='save'&&(!Number.isSafeInteger(b.revision)||b.revision<0))return error(res,400,'Invalid workspace revision.');
   const d=await archiveRPC(c,'br50_workspace',{p_owner:owner,p_op:op,p_data:op==='save'?workspaceData(b.data):null,p_revision:op==='save'?b.revision:null});
   return res.status(d.conflict?409:d.capacity?503:200).json(d.conflict?{...d,error:'Cloud workspace changed. Load the latest revision before saving.'}:d.capacity?{...d,error:'Cloud workspace capacity reached.'}:d);
  }
  if(mode==='assistant'&&method==='POST'){
   const b=body(req),question=typeof b.question==='string'?b.question.trim():'',ids=parseIds(Array.isArray(b.ids)?b.ids.join(','):''),h=Number(b.horizon||1);
   if(!question||question.length>400||![1,3,7].includes(h))return error(res,400,'Enter a question of up to 400 characters.');
   if(b.generative===true&&(!owner||!sameOrigin(req,auth)||!ai||!c))return error(res,403,'Generative AI requires an authorized Roblox connection and owner-configured AI API key. Data assistant remains available.');
   if(b.generative!==true){const evidence=await assistantEvidence(question,ids,h,{provider:true});return res.status(200).json({...dataAnswer(question,evidence),evidence,engine:'Evidence-based data assistant'});}
   const preference=b.model??'auto';if(!['auto','fast','deep'].includes(preference))return error(res,400,'Invalid AI mode.');
   const context=Array.isArray(b.context)?b.context.filter(x=>typeof x==='string').slice(-1).map(x=>x.slice(0,180)):[];
   const result=await answerWithAI({question,ids,h,preference,context,owner,c,ai,loadEvidence:()=>assistantEvidence(question,ids,h,{provider:false}),dataAnswer});
   return res.status(200).json(result);
  }
  if(method!=='GET')return error(res,405,'Method not supported.');
  const ids=parseIds(q.get('ids'));
  let result;
  if(mode==='research-market'){const query=(q.get('q')||'').trim(),genre=(q.get('genre')||'').trim();if(query.length>80||genre.length>100)return error(res,400,'Invalid market filter.');result=await researchMarket(query,genre,c);}
  else if(mode==='research-briefs'||mode==='research-avatar')result=await researchFeed(mode==='research-briefs'?'brief':'avatar',c);
  else if(mode==='market')result=await market(horizon);
  else if(mode==='forecast')result=await gameEvidence(ids,horizon);
  else if(mode==='passes')result=await passes(ids,q.get('cursor')||'');
  else if(mode==='avatar')result=await avatars(q.get('category')||'all',q.get('sort')||'sales',Number(q.get('period')||3),(q.get('q')||'').trim(),q.get('cursor')||'');
  else return error(res,400,'Unknown intelligence tool.');
  // Public-only payloads use bounded edge caching; no private state in these modes.
  res.setHeader('Vary','Accept-Encoding');cacheResponse(res,mode==='market'?120:300);return res.status(200).json(result);
 }catch(e){
  if(mode.startsWith('research-'))return error(res,503,'Research database unavailable. Run the V5.5 SQL migration, then retry.');
  if(mode==='workspace'||mode==='assistant'&&(!e.status||e.status>=500))return error(res,503,'V5 service unavailable. Verify the V5 SQL migration and try again.');
  if(mode==='avatar'){
   if(e.status===429)return error(res,429,'Roblox Marketplace rate limit reached. Wait before retrying.');
   if([401,403].includes(e.status))return error(res,403,'Roblox has restricted public Marketplace access for this request.');
   if(e.status===400&&e.message==='Invalid Marketplace query.')return error(res,400,e.message);
   return error(res,502,'Roblox Marketplace could not return this listing. Try refreshing or changing the category or sort.');
  }
  if([400,401,403,429].includes(e.status))return error(res,e.status,e.status===400?e.message:'Roblox restricted or rate-limited this public request.');
  return error(res,502,'Public data temporarily unavailable. Try again later.');
 }
}
