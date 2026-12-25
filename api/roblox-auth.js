import {authConfig,AUTH,makeState,stateHeader,readState,equalState,clearState,clearSession,sessionHeader} from '../lib/roblox-auth.js';
import {validId} from '../lib/providers.js';
const redirect=(res,to)=>{res.setHeader('Location',to);res.status(303);return res.end?.();};
const message=(res,code,error)=>res.status(code).json({error});
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const q=new URL(req.url,'http://localhost').searchParams,mode=q.get('mode'),config=authConfig();
 if(mode==='logout'){
  if(req.method!=='POST')return message(res,405,'POST only');
  res.setHeader('Set-Cookie',clearSession());return res.status(200).json({ok:true});
 }
 if(req.method&&req.method!=='GET')return message(res,405,'GET only');
 if(!config)return message(res,503,'Roblox sign-in has not been configured by the BloxRank owner.');
 if(mode==='start'){
  const target=q.get('id');if(!validId(target))return message(res,400,'Invalid profile ID');
  const state=makeState(Number(target));res.setHeader('Set-Cookie',stateHeader(config,state));
  const params=new URLSearchParams({client_id:config.client,redirect_uri:config.redirect,response_type:'code',scope:'badge:read',state:state.value});
  return redirect(res,AUTH+'/authorize?'+params);
 }
 const state=readState(req,config);res.setHeader('Set-Cookie',clearState());
 if(!state||!validId(state.target)||!equalState(state.value,q.get('state')))return message(res,400,'Invalid or expired Roblox sign-in. Return to the profile and try again.');
 const back='/#players='+state.target+':badges',code=q.get('code');
 if(q.has('error')||!code||code.length>2048)return redirect(res,back);
 try{
  const r=await fetch(AUTH+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:config.client,client_secret:config.secret,redirect_uri:config.redirect}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return redirect(res,back);
  const d=await r.json(),seconds=Math.min(900,Math.floor(d.expires_in));
  if(typeof d.access_token!=='string'||d.access_token.length>2400||String(d.token_type).toLowerCase()!=='bearer'||!String(d.scope||'').split(/\s+/).includes('badge:read')||!Number.isFinite(seconds)||seconds<30)return redirect(res,back);
  res.setHeader('Set-Cookie',[clearState(),sessionHeader(config,{token:d.access_token,expires:Date.now()+seconds*1000},seconds)]);
  return redirect(res,back);
 }catch{return redirect(res,back);}
}
