import {discover,get} from './games.js';
import {cached,json,roliRows,validId,cacheResponse} from '../lib/providers.js';
import {searchExperiences} from '../lib/experience-search.js';
import {gameIndex,indexedRows,searchProvider,mergeSearch,providerDetail} from '../lib/discovery-sources.js';
import {randomInt} from 'node:crypto';
import {archivePage,webMatches} from '../lib/archive-signals.js';
const ROB='https://games.roblox.com/v1/games';
const norm=g=>({id:g.id,placeId:g.rootPlaceId,name:g.name,creator:g.creator?.name||'Unknown',creatorId:g.creator?.id??null,creatorType:g.creator?.type??null,playing:g.playing,visits:g.visits,favorites:g.favoritedCount,rating:null,genre:g.genre_l1||g.genre,description:g.description,created:g.created,updated:g.updated,maxPlayers:g.maxPlayers});
async function catalog(){return cached('rolimons',600000,async()=>{const rows=roliRows(await json('https://api.rolimons.com/games/v1/gamelist'));if(!rows.length)throw new Error('Empty catalog');return rows;});}
async function fallback(){const {ids}=await discover();const games=[];for(let i=0;i<Math.min(ids.length,250);i+=50){const body=await get(`${ROB}?universeIds=${ids.slice(i,i+50)}`,1);games.push(...(body.data||[]).filter(g=>g.rootPlaceId).map(norm));}return games;}
async function tracked(){try{return {rows:await catalog(),source:'Rolimon’s tracked catalog'};}catch{return {rows:await cached('roblox-catalog-fallback',120000,fallback),source:'Roblox chart candidates (fallback)'};}}
const transient=e=>!e.status||e.status>=500;
async function details(id,place){
 let resolved=id,game;
 try{
  if(place){const r=await json(`https://apis.roblox.com/universes/v1/places/${place}/universe`);resolved=r.universeId;}
  if(!validId(resolved))return null;
  const g=(await json(`${ROB}?universeIds=${resolved}`)).data?.find(x=>Number(x.id)===Number(resolved));
  if(!g?.rootPlaceId)return null;
  game=norm(g);
 }catch(e){
  // A separate, documented aggregate source is a fallback for transient failure,
  // never for forbidden, private, missing, or rate-limited resources.
  if(!transient(e))throw e;
  const fallback=await providerDetail(resolved,validId(resolved)?null:place).catch(()=>null);
  if(fallback)return {game:{...fallback,metadataSource:'DevStack',fallback:true},source:'DevStack (Roblox temporarily unavailable)'};
  throw e;
 }
 const [votes,icon]=await Promise.allSettled([json(`${ROB}/votes?universeIds=${resolved}`),json(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${resolved}&size=150x150&format=Png&isCircular=false`)]);
 if(votes.status==='fulfilled'){const r=votes.value.data?.find(x=>Number(x.id)===Number(resolved)),total=r?.upVotes+r?.downVotes;if(total>0){game.rating=100*r.upVotes/total;game.upVotes=r.upVotes;game.downVotes=r.downVotes;}}
 if(icon.status==='fulfilled')game.icon=icon.value.data?.find(x=>Number(x.targetId)===Number(resolved)&&x.state==='Completed')?.imageUrl||null;
 // Field-level provenance. If an endpoint is temporarily down, use the provider
 // snapshot only for that missing field. Never replace an observed zero.
 const gaps=[...(votes.status==='rejected'&&transient(votes.reason)?['rating']:[]),...(icon.status==='rejected'&&transient(icon.reason)?['icon']:[])];
 if(gaps.length){const old=await providerDetail(resolved,null).catch(()=>null);if(old&&old.placeId===game.placeId){game.fallbackFields=[];for(const k of gaps)if(old[k]!=null){game[k]=old[k];game.fallbackFields.push(k);}}}
 return {game:{...game,metadataSource:'Roblox'},source:game.fallbackFields?.length?'Roblox + DevStack fallback':'Roblox'};
}
// Resolve a small number of public place-only search matches. Never guess universe IDs.
async function resolvePlaceMatches(games){
 const rows=[...games],started=Date.now();
 let attempts=0;
 for(let i=0;i<rows.length&&attempts<5&&Date.now()-started<5000;i++){
  const g=rows[i];if(validId(g.id)||!validId(g.placeId))continue;attempts++;
  try{
   const url='https://apis.roblox.com/universes/v1/places/'+g.placeId+'/universe';
   const r=await cached(url,600000,async()=>{const v=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(2500)});if(!v.ok)throw Object.assign(Error('Place lookup unavailable'),{status:v.status});return v.json();});if(validId(r.universeId))rows[i]={...g,id:Number(r.universeId)};
  }catch(e){if([401,403,429].includes(e.status))break;}
 }
 return mergeSearch(rows,[]);
}
function pageRows(rows,search,sort,page){const filtered=rows.filter(g=>!search||g.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='unlisted'?Number(b.indexOnly)-Number(a.indexOnly)||a.placeId-b.placeId:(b.playing??-1)-(a.playing??-1)||a.placeId-b.placeId);const start=(page-1)*30;return {games:filtered.slice(start,start+30),done:start+30>=filtered.length,coverage:rows.length,matched:filtered.length};}
export default async function handler(req,res){
 const p=new URL(req.url,'http://x').searchParams,id=p.get('id'),place=p.get('place'),mode=p.get('mode')||'catalog',cursor=p.get('cursor')||'',search=(p.get('search')||'').trim();
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET')return res.status(405).json({error:'GET only'});
 if((id!==null&&!validId(id))||(place!==null&&!validId(place))||(id&&place)||!['catalog','search','expanded','index','provider'].includes(mode)||search.length>80||cursor.length>1920||(cursor&&!/^(r:.+|t:[1-9]\d{0,3}|t:10000)$/.test(cursor))||(!['search','expanded'].includes(mode)&&cursor))return res.status(400).json({error:'Invalid game search or ID'});
 try{
  if(id||place){const result=await details(id,place);if(!result)return res.status(404).json({error:'Game not found'});cacheResponse(res,120);return res.status(200).json({...result,retrievedAt:new Date().toISOString()});}
  if(mode==='provider'){
   if(!search)return res.status(400).json({error:'Enter a game name to search'});
   const games=await searchProvider(search);cacheResponse(res,300);
   return res.status(200).json({games,done:true,nextCursor:null,source:'DevStack tracked search',scope:'provider',coverage:null,retrievedAt:new Date().toISOString()});
  }
  if(mode==='index'){
   const [index,labels]=await Promise.all([gameIndex(),catalog().catch(()=>[])]);
   const rows=indexedRows(index,labels),page=Math.min(10000,Math.max(1,Math.floor(Number(p.get('page')))||1));
   const sort=['playing','name','unlisted'].includes(p.get('sort'))?p.get('sort'):'unlisted';
   const d=pageRows(rows,search,sort,page);cacheResponse(res,1800);
   return res.status(200).json({...d,unlisted:rows.filter(g=>g.indexOnly).length,source:'DevStack public game sitemap + Rolimon’s labels',scope:'index',retrievedAt:new Date().toISOString()});
  }
  if(mode==='search'||mode==='expanded'){
   if(!search)return res.status(400).json({error:'Enter a game name to search'});
   if(!cursor.startsWith('t:')){
    try{
     const d=await searchExperiences(search,cursor.startsWith('r:')?cursor.slice(2):'');
     let extra=[],partial=false;
     if(mode==='expanded'&&!cursor)try{extra=await searchProvider(search);}catch{partial=true;}
     const archived=mode==='expanded'&&!cursor?await archivePage(1,search,'playing').catch(()=>({games:[]})):{games:[]};
     const web=mode==='expanded'&&!cursor?await webMatches(search):[];
     const games=mergeSearch(d.games,mergeSearch(extra,mergeSearch(archived.games,web))),added=games.length-d.games.length;
     cacheResponse(res,120);
     return res.status(200).json({games,done:!d.nextToken,nextCursor:d.nextToken?'r:'+d.nextToken:null,source:mode==='expanded'?'Roblox + DevStack + archive search':'Roblox experience search',scope:'roblox',supplemented:Math.max(0,added),notice:partial?'DevStack supplemental search unavailable; showing Roblox results.':null,coverage:null,retrievedAt:new Date().toISOString()});
    }catch(e){if(cursor)return res.status(502).json({error:'Roblox search page temporarily unavailable. Retry to continue.'});}
   }
   const {rows,source}=await tracked(),page=cursor?Number(cursor.slice(2)):1,d=pageRows(rows,search,'playing',page);
   if(mode==='expanded'){if(!cursor){const [extra,archived]=await Promise.all([searchProvider(search).catch(()=>[]),archivePage(1,search,'playing').catch(()=>({games:[]}))]);const merged=mergeSearch([...extra,...archived.games],d.games);if(merged.length>d.games.length)d.matched=null;d.games=merged;}d.games=await resolvePlaceMatches(d.games);if(!cursor){const web=await webMatches(search);const merged=mergeSearch(d.games,web);if(merged.length>d.games.length)d.matched=null;d.games=merged;}}
   cacheResponse(res,60);return res.status(200).json({...d,source,scope:'fallback',nextCursor:d.done||page>=10000?null:'t:'+(page+1),notice:'Roblox search is unavailable. Showing matching tracked-source games; retry Roblox search for wider coverage.',retrievedAt:new Date().toISOString()});
  }
  const {rows,source}=await tracked();
  if(p.get('random')==='1'){if(!rows.length)throw new Error('No games available');const exclude=Number(p.get('exclude'));const options=rows.filter(g=>g.placeId!==exclude);const pool=options.length?options:rows;const pick=pool[randomInt(pool.length)];return res.status(200).json({game:pick,coverage:rows.length,source});}
  const sort=p.get('sort')==='name'?'name':'playing',page=Math.min(10000,Math.max(1,Math.floor(Number(p.get('page')))||1));
  const d=pageRows(rows,search,sort,page);cacheResponse(res,600);return res.status(200).json({...d,source,scope:'catalog',retrievedAt:new Date().toISOString()});
 }catch(e){if(e.status===404)return res.status(404).json({error:'No public Roblox game found.'});if(e.status===429)return res.status(429).json({error:'Roblox is rate limiting requests. Try again later.'});if(e.status===401||e.status===403)return res.status(403).json({error:'Roblox restricts access to this game or data.'});return res.status(502).json({error:'Game catalog temporarily unavailable'});}
}
