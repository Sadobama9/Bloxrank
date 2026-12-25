import {archiveConfig,archiveRPC} from '../lib/archive-db.js';
import {authConfig,readSession} from '../lib/roblox-auth.js';
import {parseIds,ownerKey,market,gameEvidence,passes,avatars,workspaceData,assistantEvidence,aiConfig,generateAnswer,dataAnswer} from '../lib/v5-server.js';
import {cacheResponse} from '../lib/providers.js';
const error=(res,status,message)=>res.status(status).json({error:message});
const body=req=>{let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{throw Object.assign(Error('Invalid JSON.'),{status:400});}if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>36000)throw Object.assign(Error('Invalid request body.'),{status:400});return b;};
const sameOrigin=(req,c)=>{const origin=req.headers?.origin;return typeof origin==='string'&&!!c&&origin===new URL(c.redirect).origin;};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Cookie');
 const q=new URL(req.url,'http://localhost').searchParams,mode=q.get('mode')||'config',method=req.method||'GET',c=archiveConfig(),auth=authConfig(),session=readSession(req,auth),owner=session?.user?.subject&&/^\d{1,32}$/.test(session.user.subject)?ownerKey(session.user.subject,auth.client):null,ai=aiConfig();
 const horizon=Number(q.get('horizon')||1);
 if(![1,3,7].includes(horizon))return error(res,400,'Invalid forecast horizon.');
 try{
  if(mode==='config'&&method==='GET')return res.status(200).json({generativeConfigured:!!ai&&!!c,connected:!!owner,cloudConfigured:!!c,authConfigured:!!auth,aiProvider:ai?'Groq':null,aiDailyLimit:ai?.limit??null});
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
   // Claim quota before any model request; fail closed if migration or quota is unavailable.
   let quota=null;if(b.generative===true){quota=await archiveRPC(c,'br50_ai_claim',{p_owner:owner,p_daily:ai.limit});if(!quota?.allowed)return error(res,429,'Daily AI quota reached. Use the free data assistant or try tomorrow.');}
   const evidence=await assistantEvidence(question,ids,h,{provider:b.generative!==true});const data=dataAnswer(question,evidence);
   if(b.generative!==true)return res.status(200).json({...data,evidence,engine:'Evidence-based data assistant'});
   try{const answer=await generateAnswer(question,evidence,ai,Array.isArray(b.context)?b.context.filter(x=>typeof x==='string').slice(-3):[]);return res.status(200).json({answer,evidence,references:data.references,engine:'Generative AI',model:ai.model,provider:'Groq',remaining:quota.remaining});}
   catch(e){return res.status(200).json({...data,evidence,engine:'Evidence-based data assistant',notice:e.status===429?'Groq free-tier rate limit reached. Showing the data assistant; try again later.':[401,403].includes(e.status)?'Groq rejected the configured key or access. Showing the data assistant.':'Groq is temporarily unavailable. Showing the deterministic evidence report instead.',remaining:quota.remaining});}
  }
  if(method!=='GET')return error(res,405,'Method not supported.');
  const ids=parseIds(q.get('ids'));
  let result;
  if(mode==='market')result=await market(horizon);
  else if(mode==='forecast')result=await gameEvidence(ids,horizon);
  else if(mode==='passes')result=await passes(ids,q.get('cursor')||'');
  else if(mode==='avatar')result=await avatars(q.get('category')||'all',q.get('sort')||'sales',Number(q.get('period')||3),(q.get('q')||'').trim(),q.get('cursor')||'');
  else return error(res,400,'Unknown intelligence tool.');
  // Public-only payloads use bounded edge caching; no private state in these modes.
  res.setHeader('Vary','Accept-Encoding');cacheResponse(res,mode==='market'?120:300);return res.status(200).json(result);
 }catch(e){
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
