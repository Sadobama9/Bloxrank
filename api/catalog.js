import {discover,get} from './games.js';
import {cached,json,roliRows,validId,cacheResponse} from '../lib/providers.js';
import {searchExperiences} from '../lib/experience-search.js';
import {randomInt} from 'node:crypto';
const ROB='https://games.roblox.com/v1/games';
const norm=g=>({id:g.id,placeId:g.rootPlaceId,name:g.name,creator:g.creator?.name||'Unknown',creatorId:g.creator?.id??null,creatorType:g.creator?.type??null,playing:g.playing,visits:g.visits,favorites:g.favoritedCount,rating:null,genre:g.genre_l1||g.genre,description:g.description,created:g.created,updated:g.updated,maxPlayers:g.maxPlayers});
async function catalog(){return cached('rolimons',600000,async()=>{const rows=roliRows(await json('https://api.rolimons.com/games/v1/gamelist'));if(!rows.length)throw new Error('Empty catalog');return rows;});}
async function fallback(){const {ids}=await discover();const games=[];for(let i=0;i<Math.min(ids.length,250);i+=50){const body=await get(`${ROB}?universeIds=${ids.slice(i,i+50)}`,1);games.push(...(body.data||[]).filter(g=>g.rootPlaceId).map(norm));}return games;}
async function tracked(){try{return {rows:await catalog(),source:'Rolimon’s tracked catalog'};}catch{return {rows:await cached('roblox-catalog-fallback',120000,fallback),source:'Roblox chart candidates (fallback)'};}}
async function details(id,place){if(place){const r=await json(`https://apis.roblox.com/universes/v1/places/${place}/universe`);id=r.universeId;}if(!validId(id))return null;const g=(await json(`${ROB}?universeIds=${id}`)).data?.find(x=>Number(x.id)===Number(id));if(!g?.rootPlaceId)return null;const out=norm(g);await Promise.allSettled([json(`${ROB}/votes?universeIds=${id}`).then(v=>{const r=v.data?.find(x=>Number(x.id)===Number(id)),total=r?.upVotes+r?.downVotes;if(total>0){out.rating=100*r.upVotes/total;out.upVotes=r.upVotes;out.downVotes=r.downVotes;}}),json(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${id}&size=150x150&format=Png&isCircular=false`).then(v=>{out.icon=v.data?.find(x=>Number(x.targetId)===Number(id)&&x.state==='Completed')?.imageUrl||null;})]);return out;}
function pageRows(rows,search,sort,page){const filtered=rows.filter(g=>!search||g.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):b.playing-a.playing||a.placeId-b.placeId);const start=(page-1)*30;return {games:filtered.slice(start,start+30),done:start+30>=filtered.length,coverage:rows.length,matched:filtered.length};}
export default async function handler(req,res){
 const p=new URL(req.url,'http://x').searchParams,id=p.get('id'),place=p.get('place'),mode=p.get('mode')||'catalog',cursor=p.get('cursor')||'',search=(p.get('search')||'').trim();
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET')return res.status(405).json({error:'GET only'});
 if((id!==null&&!validId(id))||(place!==null&&!validId(place))||(id&&place)||!['catalog','search'].includes(mode)||search.length>80||cursor.length>1920||(cursor&&!/^(r:.+|t:[1-9]\d{0,3}|t:10000)$/.test(cursor))||(mode==='catalog'&&cursor))return res.status(400).json({error:'Invalid game search or ID'});
 try{
  if(id||place){const game=await details(id,place);if(!game)return res.status(404).json({error:'Game not found'});cacheResponse(res,120);return res.status(200).json({game,source:'Roblox',retrievedAt:new Date().toISOString()});}
  if(mode==='search'){
   if(!search)return res.status(400).json({error:'Enter a game name to search'});
   if(!cursor.startsWith('t:')){
    try{
     const d=await searchExperiences(search,cursor.startsWith('r:')?cursor.slice(2):'');cacheResponse(res,120);
     return res.status(200).json({games:d.games,done:!d.nextToken,nextCursor:d.nextToken?'r:'+d.nextToken:null,source:'Roblox experience search',scope:'roblox',coverage:null,retrievedAt:new Date().toISOString()});
    }catch(e){if(cursor)return res.status(502).json({error:'Roblox search page temporarily unavailable. Retry to continue.'});}
   }
   const {rows,source}=await tracked(),page=cursor?Number(cursor.slice(2)):1,d=pageRows(rows,search,'playing',page);
   cacheResponse(res,60);return res.status(200).json({...d,source,scope:'fallback',nextCursor:d.done||page>=10000?null:'t:'+(page+1),notice:'Roblox search is unavailable. Showing only matching tracked games; retry live search for wider coverage.',retrievedAt:new Date().toISOString()});
  }
  const {rows,source}=await tracked();
  if(p.get('random')==='1'){if(!rows.length)throw new Error('No games available');const exclude=Number(p.get('exclude'));const options=rows.filter(g=>g.placeId!==exclude);const pool=options.length?options:rows;const pick=pool[randomInt(pool.length)];return res.status(200).json({game:pick,coverage:rows.length,source});}
  const sort=p.get('sort')==='name'?'name':'playing',page=Math.min(10000,Math.max(1,Math.floor(Number(p.get('page')))||1));
  const d=pageRows(rows,search,sort,page);cacheResponse(res,600);return res.status(200).json({...d,source,scope:'catalog',retrievedAt:new Date().toISOString()});
 }catch(e){if(e.status===404)return res.status(404).json({error:'No public Roblox game found.'});if(e.status===429)return res.status(429).json({error:'Roblox is rate limiting requests. Try again later.'});if(e.status===401||e.status===403)return res.status(403).json({error:'Roblox restricts access to this game or data.'});return res.status(502).json({error:'Game catalog temporarily unavailable'});}
}
