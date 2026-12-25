// Server-only, short-lived per-visitor Roblox authorization. No shared owner cookie,
// shared API token, refresh token persistence, client-side tokens, or public caching.
import {createCipheriv,createDecipheriv,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
const stateCookie='__Host-br450-state',tokenCookie='__Host-br450-session';
export const AUTH='https://apis.roblox.com/oauth/v1';
export const BADGE_SCOPE='user.inventory-item:read';
export function authConfig(env=process.env){
 const client=env.BLOXRANK_ROBLOX_CLIENT_ID,secret=env.BLOXRANK_ROBLOX_CLIENT_SECRET,redirect=env.BLOXRANK_ROBLOX_REDIRECT_URI,key=env.BLOXRANK_ROBLOX_SESSION_KEY;
 let u;try{u=new URL(redirect);}catch{return null;}
 if(!/^\d{1,32}$/.test(client||'')||typeof secret!=='string'||secret.length<16||!/^[0-9a-f]{64}$/i.test(key||'')||u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/api/roblox-auth'||u.search||u.hash)return null;
 return {client,secret,redirect:u.href,key:Buffer.from(key,'hex')};
}
export function seal(config,data,purpose){
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',config.key,nonce);cipher.setAAD(Buffer.from(purpose));
 const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
 return Buffer.concat([nonce,cipher.getAuthTag(),body]).toString('base64url');
}
export function unseal(config,raw,purpose,now=Date.now()){
 if(!config||typeof raw!=='string'||raw.length>3900)return null;
 try{
  const b=Buffer.from(raw,'base64url');if(b.length<29)return null;
  const c=createDecipheriv('aes-256-gcm',config.key,b.subarray(0,12));c.setAAD(Buffer.from(purpose));c.setAuthTag(b.subarray(12,28));
  const value=JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString());
  return Number.isFinite(value?.expires)&&value.expires>now?value:null;
 }catch{return null;}
}
function cookie(req,name){return String(req.headers?.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);}
const makeCookie=(name,value,seconds)=>name+'='+value+'; Path=/; Max-Age='+seconds+'; HttpOnly; Secure; SameSite=Lax';
export const clearState=()=>makeCookie(stateCookie,'',0);
export const clearSession=()=>makeCookie(tokenCookie,'',0);
export const stateHeader=(config,state)=>makeCookie(stateCookie,seal(config,state,'state'),600);
export const sessionHeader=(config,session,seconds)=>makeCookie(tokenCookie,seal(config,session,'session'),seconds);
export const readState=(req,config)=>unseal(config,cookie(req,stateCookie),'state');
export function readSession(req,config=authConfig()){
 const s=unseal(config,cookie(req,tokenCookie),'session');
 return s&&typeof s.token==='string'&&s.token.length<=2400?s:null;
}
export function makeState(target,intent='account',returnTo='connection'){return {value:randomBytes(32).toString('base64url'),verifier:randomBytes(32).toString('base64url'),target,intent,returnTo,expires:Date.now()+600000};}
export const challenge=verifier=>createHash('sha256').update(verifier).digest('base64url');
export function equalState(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
