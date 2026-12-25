import {cached,json,dev,array,normDev,validId,finite} from './providers.js';
import {providerGame} from './discovery-sources.js';
import {intelligence} from './scoring.js';
import {archivedGrowth} from './archive-signals.js';
const ROB='https://games.roblox.com/v1/games';
const safe=x=>finite(x)!==null&&x>=0?x:null;
const read=u=>cached(u,120000,()=>json(u));
export async function scanGames(ids){
 const key=ids.join(','),wanted=new Set(ids),meta=new Map(),votes=new Map(),growth=new Map(),supplement=new Map();
 const [m,v,d]=await Promise.allSettled([read(ROB+'?universeIds='+key),read(ROB+'/votes?universeIds='+key),dev('/games?ids='+key)]);
 if(m.status==='fulfilled')for(const g of m.value?.data||[])if(wanted.has(Number(g.id))&&validId(g.rootPlaceId)&&typeof g.name==='string')meta.set(Number(g.id),g);
 if(v.status==='fulfilled')for(const g of v.value?.data||[])if(wanted.has(Number(g.id)))votes.set(Number(g.id),g);
 if(d.status==='fulfilled')try{for(const x of array(d.value,['games','items','results','rows'])){const g=normDev(x);if(wanted.has(g.id)){growth.set(g.id,g);const full=providerGame(x);if(full)supplement.set(g.id,full);}}}catch{}
 const needsArchive=ids.filter(id=>{const v=growth.get(id)?.change24h;return !Number.isFinite(v)||v< -100;});
 const archive=await archivedGrowth(needsArchive).catch(()=>new Map());
 const rows=ids.map(id=>{
  const g=meta.get(id),v=votes.get(id),p=growth.get(id),up=safe(v?.upVotes),down=safe(v?.downVotes);
  let game=g?{id,placeId:g.rootPlaceId,name:g.name,creator:g.creator?.name||null,creatorId:validId(g.creator?.id)?Number(g.creator.id):null,creatorType:['User','Group'].includes(g.creator?.type)?g.creator.type:null,playing:safe(g.playing),visits:safe(g.visits),favorites:safe(g.favoritedCount),rating:up!==null&&down!==null&&up+down>0?100*up/(up+down):null,genre:g.genre_l1||g.genre||null,created:g.created,updated:g.updated}:null;
  const extra=supplement.get(id),fallbackFields=[];
  if(game&&extra?.placeId===game.placeId){
   for(const field of ['playing','visits','favorites','genre','created','updated'])if(game[field]==null&&extra[field]!=null){game[field]=extra[field];fallbackFields.push(field);}
   if(game.rating==null&&v.status==='rejected'&&(!v.reason?.status||v.reason.status>=500)&&extra.rating!=null){game.rating=extra.rating;fallbackFields.push('rating');}
  }
  // Don't fill missing or denied game identity from a third party. A temporary batch
  // outage can use an independently published aggregate, explicitly marked.
  if(!game&&extra&&m.status==='rejected'&&(!m.reason?.status||m.reason.status>=500))game={...extra,metadataSource:'DevStack',fallback:true};
  if(game&&fallbackFields.length)game.fallbackFields=fallbackFields;
  const archived=archive.get(id),provider=p&&(!game||!validId(p.placeId)||p.placeId===game.placeId)?p:null;
  const useArchive=(!Number.isFinite(provider?.change24h)||provider.change24h< -100)&&archived&&!!game;
  const i=intelligence(game,useArchive?{...provider,change24h:archived.change24h}:provider);
  return {id,game,verifiedMetadata:!!g,change24h:i.growth.change24h,change1h:i.growth.change1h,momentum:i.growth.classification,score:i.score,missing:i.missing,growthSource:useArchive?'BloxRank archive · observed 24h comparison':i.growth.source,archiveWindow:useArchive?{from:archived.from,to:archived.to}:null};
 });
 return {rows,partial:m.status==='rejected'||v.status==='rejected'||d.status==='rejected',growthAvailable:d.status==='fulfilled',source:'Roblox + DevStack'};
}
