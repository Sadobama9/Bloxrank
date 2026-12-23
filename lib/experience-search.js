// Roblox's publicly reachable Omni Search web endpoint. Search is not an exhaustive index.
import {createHash} from 'node:crypto';
import {cached,json,validId,finite} from './providers.js';
const BASE='https://apis.roblox.com/search-api/omni-search';
const cdn=v=>{try{const u=new URL(v);return u.protocol==='https:'&&(u.hostname==='rbxcdn.com'||u.hostname.endsWith('.rbxcdn.com'))?u.href:null;}catch{return null;}};
const nonneg=v=>finite(v)!==null&&v>=0?v:null;
let blockedUntil=0;
export function normalizeExperienceSearch(body){
 if(!Array.isArray(body?.searchResults))throw Error('Unexpected Roblox search response');
 const seen=new Set(),games=[];
 for(const group of body.searchResults){
  if(group?.contentGroupType!=='Game'||!Array.isArray(group.contents))continue;
  for(const g of group.contents){
   if(!g||g.isSponsored===true||!validId(g.universeId)||!validId(g.rootPlaceId)||typeof g.name!=='string'||!g.name.trim())continue;
   const id=Number(g.universeId);if(seen.has(id))continue;seen.add(id);
   const up=nonneg(g.totalUpVotes),down=nonneg(g.totalDownVotes);
   games.push({id,placeId:Number(g.rootPlaceId),name:g.name.slice(0,250),creator:typeof g.creatorName==='string'?g.creatorName.slice(0,150)||null:null,playing:nonneg(g.playerCount),rating:up!==null&&down!==null&&up+down>0?100*up/(up+down):null,maturity:typeof g.ageRecommendationDisplayName==='string'?g.ageRecommendationDisplayName.slice(0,80):null,icon:null,source:'Roblox search'});
  }
 }
 const token=typeof body.nextPageToken==='string'&&body.nextPageToken.length<=1800?body.nextPageToken:null;
 return {games,nextToken:token||null};
}
function session(q){const h=createHash('sha256').update('BloxRank-search:'+q).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export async function searchExperiences(q,token=''){
 const params=new URLSearchParams({searchQuery:q,sessionId:session(q)});
 if(token)params.set('pageToken',token);
 const url=BASE+'?'+params;
 return cached(url,120000,async()=>{
  if(Date.now()<blockedUntil)throw Error('Roblox search rate limited');
  let data;
  try{data=normalizeExperienceSearch(await json(url));}
  catch(e){if(e.status===429)blockedUntil=Date.now()+Math.min(300000,Math.max(30000,(Number(e.retryAfter)||60)*1000));throw e;}
  const ids=data.games.map(g=>g.id),pics=new Map();
  // Enrichment is optional, never turns a valid search into an error.
  if(ids.length&&ids.length<=100){try{const u='https://thumbnails.roblox.com/v1/games/icons?'+new URLSearchParams({universeIds:ids.join(','),size:'150x150',format:'Png',isCircular:'false'});const result=await cached(u,600000,()=>json(u));for(const x of result.data||[])if(x.state==='Completed'&&cdn(x.imageUrl))pics.set(Number(x.targetId),cdn(x.imageUrl));}catch{}}
  return {games:data.games.map(g=>({...g,icon:pics.get(g.id)??null})),nextToken:data.nextToken===token?null:data.nextToken};
 });
}
