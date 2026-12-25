// Public Roblox website indexing. Only explicitly advertised sitemap roots,
// child sitemaps, and discovered public experience links are eligible.
// No JavaScript execution, cookies, proxy rotation or guessed experience IDs.
import {validId} from './providers.js';
import {gunzipSync} from 'node:zlib';
export const WEB_ORIGIN='https://www.roblox.com';
export const ROOT_SITEMAP=WEB_ORIGIN+'/sitemap-games.xml';
export const WEB_MAX_BYTES=8_000_000;
const escapeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function xmlText(s){return String(s||'').replace(/&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[a-f0-9]{1,6});/gi,x=>{
 const k=x.slice(1,-1).toLowerCase(),known={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
 if(Object.hasOwn(known,k))return known[k];
 const n=k.startsWith('#x')?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
 });}
function safeURL(s){try{const u=new URL(xmlText(s.trim()),WEB_ORIGIN);return u.origin===WEB_ORIGIN&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash?u:null;}catch{return null;}}
export function gameLink(s){
 const u=safeURL(s);
 if(!u)return null;
 const m=u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d{1,16})(?:\/([A-Za-z0-9%_.~\-]{1,200}))?\/?$/i);
 if(!m||!validId(m[1])||/%(?:2f|5c|00|2e)/i.test(m[2]||''))return null;
 let slug='';try{slug=decodeURIComponent(m[2]||'').replace(/[-_]+/g,' ').replace(/[\x00-\x1f\x7f<>]/g,'').slice(0,150);}catch{}
 return {placeId:Number(m[1]),path:u.pathname,slug:slug||null};
}
export function sitemapLink(s){
 const u=safeURL(s);if(!u)return null;
 // Same-host sitemap-shaped paths, expressly referenced by a parent sitemap.
 return /^\/(?:[\w-]+\/){0,3}(?:sitemap[\w.-]*|[\w.-]*games[\w.-]*)\.xml(?:\.gz)?$/i.test(u.pathname)&&!u.pathname.includes('..')?u.pathname:null;
}
export function parseRobots(body){
 if(typeof body!=='string'||body.length>150000)throw Error('Invalid robots document');
 const groups=[],sitemaps=new Set();let group=null,hasRules=false;
 for(const raw of body.split(/\r?\n/)){
  const line=raw.split('#')[0].trim(),i=line.indexOf(':');if(i<0)continue;
  const k=line.slice(0,i).trim().toLowerCase(),v=line.slice(i+1).trim();
  if(k==='sitemap'){if(sitemapLink(v))sitemaps.add(safeURL(v).href);continue;}
  if(k==='user-agent'){
   if(!group||hasRules){group={agents:[],rules:[],delay:0};groups.push(group);hasRules=false;}
   group.agents.push(v.toLowerCase());continue;
  }
  if(!group)continue;
  if(k==='allow'||k==='disallow'){hasRules=true;if(v)group.rules.push({allow:k==='allow',pattern:v});}
  if(k==='crawl-delay'){hasRules=true;const n=Number(v);if(Number.isFinite(n)&&n>=0)group.delay=Math.max(group.delay,n);}
 }
 const specific=groups.filter(g=>g.agents.some(a=>a!=='*'&&'bloxrank'.includes(a))),chosen=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
 if(!chosen.length)throw Error('No applicable crawler rules');
 const rules=chosen.flatMap(g=>g.rules);
 function allowed(path){
  if(typeof path!=='string'||!path.startsWith('/'))return false;
  let best=-1,ok=true;
  for(const r of rules){
   const atEnd=r.pattern.endsWith('$'),p=atEnd?r.pattern.slice(0,-1):r.pattern;
   const re=new RegExp('^'+p.split('*').map(escapeRe).join('.*')+(atEnd?'$':''));
   if(re.test(path)){const len=p.replace(/\*/g,'').length;if(len>best||len===best&&r.allow){best=len;ok=r.allow;}}
  }return ok;
 }
 return {advertised:sitemaps.has(ROOT_SITEMAP),allowed,delay:Math.max(1.5,...chosen.map(g=>g.delay))};
}
export function parseSitemap(body){
 if(typeof body!=='string'||body.length>WEB_MAX_BYTES||/<!DOCTYPE|<!ENTITY/i.test(body))throw Error('Invalid web sitemap');
 const index=/<(?:\w+:)?sitemapindex(?:\s|>)/i.test(body),urlset=/<(?:\w+:)?urlset(?:\s|>)/i.test(body);
 if(index===urlset)throw Error('Unknown public sitemap format');
 const out=[],seen=new Set(),tag=index?'sitemap':'url';
 const records=new RegExp('<(?:\\w+:)?'+tag+'(?:\\s[^>]*)?>[\\s\\S]*?<\\/(?:\\w+:)?'+tag+'>','gi');
 for(const m of body.matchAll(records)){
  const loc=m[0].match(/<(?:\w+:)?loc(?:\s[^>]*)?>\s*([^<]+?)\s*<\/(?:\w+:)?loc>/i)?.[1];
  if(!loc)continue;
  const item=index?sitemapLink(loc):gameLink(loc),key=index?item:item?.placeId;
  if(!key||seen.has(key))continue;seen.add(key);out.push(item);
  if(out.length>50000)throw Error('Sitemap record limit exceeded');
 }
 return {kind:index?'index':'games',items:out};
}
// Public links in actual HTML, not script files, comments, user pages or
// private server URLs. Treat them as candidates, not validated identities.
export function parsePublicGameLinks(body){
 if(typeof body!=='string'||body.length>2_000_000)return [];
 const safe=body.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'');
 const seen=new Set(),out=[];
 for(const tag of safe.matchAll(/<a\b[^<>]{0,8000}>/gi)){
  const href=tag[0].match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const g=href&&gameLink(href[1]??href[2]);
  if(!g||seen.has(g.placeId))continue;
  seen.add(g.placeId);out.push(g);if(out.length>=100)break;
 }
 return out;
}
// Parse data-* fields on the SAME HTML tag, not arbitrary script strings.
export function parseGameHTML(body,expectedPlace){
 if(typeof body!=='string'||body.length>2_000_000||!validId(expectedPlace))return null;
 const records=new Map(),safe=body.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'');
 for(const m of safe.matchAll(/<[a-z][a-z0-9-]*(?:\s[^<>]{0,16000})?>/gi)){
  if(!/\bdata-universe-id\s*=/i.test(m[0]))continue;
  const fields=new Map();
  for(const a of m[0].matchAll(/\s(data-(?:universe-id|root-place-id|place-id|place-name))\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)){
   if(fields.has(a[1].toLowerCase())){fields.clear();break;}
   fields.set(a[1].toLowerCase(),xmlText(a[2]??a[3]));
  }
  const id=fields.get('data-universe-id'),root=fields.get('data-root-place-id'),place=fields.get('data-place-id');
  if(!validId(id)||!validId(root)||!validId(place)||Number(root)!==Number(expectedPlace)||Number(place)!==Number(expectedPlace))continue;
  records.set(Number(id),{id:Number(id),placeId:Number(root)});
 }
 return records.size===1?[...records.values()][0]:null;
}
export function officialRows(metadata,votes,expected){
 const map=new Map(expected.map(g=>[g.id,g.placeId])),ratings=new Map(),seen=new Set(),rows=[];
 const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 for(const v of votes?.data||[]){if(!map.has(Number(v.id)))continue;const up=count(v.upVotes),down=count(v.downVotes);if(up!==null&&down!==null&&up+down>0)ratings.set(Number(v.id),100*up/(up+down));}
 for(const g of metadata?.data||[]){
  const id=Number(g.id),placeId=Number(g.rootPlaceId);
  if(!map.has(id)||map.get(id)!==placeId||seen.has(id)||typeof g.name!=='string'||!g.name.trim())continue;
  seen.add(id);rows.push({id,placeId,name:g.name.trim().slice(0,250),playing:count(g.playing),visits:count(g.visits),favorites:count(g.favoritedCount),rating:ratings.get(id)??null,genre:typeof (g.genre_l1||g.genre)==='string'?(g.genre_l1||g.genre).slice(0,100):null,source:'Roblox public'});
 }
 return rows;
}
export async function boundedBody(r,bytes,{gzip=false}={}){
 if(Number(r.headers.get('content-length'))>bytes)throw Error('Web response too large');
 const reader=r.body?.getReader();if(!reader)throw Error('Empty web response');
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>bytes){await reader.cancel();throw Error('Web response too large');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 let b=Buffer.concat(chunks);
 if(gzip&&b[0]===0x1f&&b[1]===0x8b)b=gunzipSync(b,{maxOutputLength:bytes});
 return b.toString('utf8');
}
