import {authConfig,AUTH,makeState,stateHeader,readState,equalState,clearState,clearSession,sessionHeader,readSession,challenge} from '../lib/roblox-auth.js';
import {scopeSets,scopesOf,has,identity,inventory,experiences,metric,pollMetric,events,communityRoles,universeInfo} from '../lib/roblox-connection.js';
import {validId} from '../lib/providers.js';
const redirect=(res,to)=>{res.setHeader('Location',to);res.status(303);return res.end?.();};
const message=(res,code,error)=>res.status(code).json({error});
const safeBack=(s,suffix='')=>s.returnTo==='badge'&&validId(s.target)?'/#players='+s.target+':badges':s.returnTo==='creator'&&validId(s.target)?'/#connection=creator:'+s.target+suffix:s.returnTo==='community'&&validId(s.target)?'/#connection=community:'+s.target+suffix:'/#connection'+suffix;
const appError=e=>e.status===403?'Roblox did not grant permission for this resource or tool. Connect with the relevant permission and select the experience on Roblox.':e.status===401?'Your Roblox session is no longer authorized. Connect again.':e.status===429?'Roblox is rate limiting this request. Wait before trying again.':e.status===400?e.message:'Roblox temporarily could not return this data. Try again later.';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Vary','Cookie');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const q=new URL(req.url,'http://localhost').searchParams,mode=q.get('mode'),config=authConfig(),session=readSession(req,config);
 if(mode==='logout'){
  if(req.method!=='POST')return message(res,405,'POST only');
  // No refresh token is ever persisted; disconnect clears the local session.
  res.setHeader('Set-Cookie',[clearSession(),clearState()]);return res.status(200).json({ok:true});
 }
 if(req.method&&req.method!=='GET')return message(res,405,'GET only');
 if(mode==='session')return res.status(200).json({configured:!!config,connected:!!session?.user,account:session?.user||null,scopes:session?.scopes||[],expiresAt:session?.expires||null});
 if(!config)return message(res,503,'Roblox sign-in has not been configured by the BloxRank owner.');
 if(mode==='start'){
  const target=q.get('id'),intent=q.get('intent')||'account',returnTo=q.get('return')||(target?'badge':'connection');
  if(!Object.hasOwn(scopeSets,intent)||!['connection','badge','creator','community'].includes(returnTo)||target&&!validId(target)||returnTo!=='connection'&&!validId(target))return message(res,400,'Invalid connection request');
  const state=makeState(target||null,intent,returnTo);res.setHeader('Set-Cookie',stateHeader(config,state));
  const params=new URLSearchParams({client_id:config.client,redirect_uri:config.redirect,response_type:'code',scope:scopeSets[intent].join(' '),state:state.value,code_challenge:challenge(state.verifier),code_challenge_method:'S256'});
  return redirect(res,AUTH+'/authorize?'+params);
 }
 if(['inventory','resources','metric','operation','events','roles','universe'].includes(mode)){
  if(!session?.user)return message(res,401,'Connect your Roblox account first.');
  try{
   const id=q.get('id'),page=q.get('cursor')||'';
   const result=mode==='inventory'?await inventory(session,q.get('category')||'badges',page,q.get('item')||''):mode==='resources'?await experiences(session,config):mode==='metric'?await metric(session,config,id,q.get('metric'),Number(q.get('days'))):mode==='operation'?await pollMetric(session,config,q.get('ticket')):mode==='events'?await events(session,config,id,page):mode==='universe'?await universeInfo(session,config,id):await communityRoles(session,id,page);
   return res.status(200).json({...result,retrievedAt:new Date().toISOString()});
  }catch(e){const status=[400,401,403,429].includes(e.status)?e.status:502;return message(res,status,appError(e));}
 }
 if(mode)return message(res,400,'Unknown Roblox connection mode.');
 const state=readState(req,config);res.setHeader('Set-Cookie',clearState());
 if(!state||!Object.hasOwn(scopeSets,state.intent)||typeof state.verifier!=='string'||!equalState(state.value,q.get('state')))return message(res,400,'Invalid or expired Roblox sign-in. Return to BloxRank and try again.');
 const back=safeBack(state),code=q.get('code');
 if(q.has('error')||!code||code.length>2048)return redirect(res,'/#connection=denied');
 try{
  const r=await fetch(AUTH+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:config.client,client_secret:config.secret,redirect_uri:config.redirect,code_verifier:state.verifier}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return redirect(res,'/#connection=failed');
  const d=await r.json(),seconds=Math.min(900,Math.floor(d.expires_in)),scopes=scopesOf(d.scope).filter(v=>scopeSets[state.intent].includes(v));
  if(typeof d.access_token!=='string'||d.access_token.length>2400||String(d.token_type).toLowerCase()!=='bearer'||!scopes.includes('openid')||!Number.isFinite(seconds)||seconds<30)return redirect(res,'/#connection=failed');
  const user=await identity(d.access_token);
  const cookie=sessionHeader(config,{token:d.access_token,user,scopes,expires:Date.now()+seconds*1000},seconds);
  if(cookie.length>4000)return redirect(res,'/#connection=failed');
  res.setHeader('Set-Cookie',[clearState(),cookie]);
  return redirect(res,back);
 }catch{return redirect(res,'/#connection=failed');}
}
