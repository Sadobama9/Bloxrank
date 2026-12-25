import {parseRobots,parseSitemap,parseGameHTML,parsePublicGameLinks,gameLink,officialRows,WEB_ORIGIN,WEB_MAX_BYTES,sitemapLink,boundedBody} from './web-discovery.js';
import {validId} from './providers.js';
const statHost='https://games.roblox.com';
const realInt=(v,f=0)=>Number.isSafeInteger(v)&&v>=0?v:f;
const fail=(status,retryAfter)=>Object.assign(Error('Public web source unavailable'),{status,retryAfter});
export function pauseWeb(e){
 if(e.status===429){const v=e.retryAfter||'',secs=/^\d+$/.test(v)?Number(v):(Date.parse(v)-Date.now())/1000;return Math.min(604800,Math.max(3600,Number.isFinite(secs)?Math.ceil(secs):3600));}
 return e.status===401||e.status===403?86400:1800;
}
export async function webRead(budget,path,{kind='html',policy=null}={}){
 const isStats=kind==='stats',isRobots=path==='/robots.txt';
 if(isStats){
  if(!/^\/v1\/games(?:\/votes)?\?universeIds=\d{1,16}(?:,\d{1,16}){0,49}$/.test(path))throw Error('Unapproved public statistics path');
 }else if(isRobots){
  if(kind!=='robots')throw Error('Unapproved robots request');
 }else if(!policy?.allowed(path)||(kind==='sitemap'?!sitemapLink(path):kind!=='html'||!gameLink(path)))throw Error('Unapproved public web path');
 // No redirects to login or other hosts.
 if(!budget.canRun())throw Object.assign(Error('Collection time budget'),{code:'deadline'});
 const delay=policy?policy.delay*1000:1500;
 if(delay>10000||budget.clock()+Math.max(0,budget.next-budget.clock())+8000>=budget.deadline)throw Object.assign(Error('Collection time budget'),{code:'deadline'});
 await budget.sleep(Math.max(0,budget.next-budget.clock()));
 budget.requests++;budget.next=budget.clock()+Math.max(1500,delay);
 const r=await budget.fetcher((isStats?statHost:WEB_ORIGIN)+path,{headers:{Accept:isStats?'application/json':kind==='sitemap'?'application/xml,text/xml,application/gzip':isRobots?'text/plain':'text/html','User-Agent':'BloxRank/4.6 (public game index; https://bloxrank-gamma.vercel.app/privacy.html)'},redirect:'manual',signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw fail(r.status,r.headers.get('retry-after'));
 const limit=kind==='sitemap'?WEB_MAX_BYTES:isRobots?150000:2_000_000;
 const body=await boundedBody(r,limit,{gzip:kind==='sitemap'});
 return isStats?JSON.parse(body):body;
}
async function publicStats(budget,expected){
 if(!expected.length)return [];
 const ids=[...new Set(expected.map(x=>x.id))].filter(validId);
 if(!ids.length||ids.length>50)return [];
 const path='/v1/games',q='?universeIds='+ids.join(',');
 const metadata=await webRead(budget,path+q,{kind:'stats'});
 if(!Array.isArray(metadata?.data))throw Error('Invalid official game response');
 let votes=null;
 try{if(budget.canRun())votes=await webRead(budget,path+'/votes'+q,{kind:'stats'});}catch(e){if([401,403,429].includes(e.status))throw e;}
 return officialRows(metadata,votes,expected);
}
// One sitemap shard + bounded slice per discovery run. Offsets persisted only
// after the seed transaction succeeds; restarting never guesses unseen IDs.
export async function crawlSitemap({budget,policy,write,state}){
 if(!policy.advertised||!policy.allowed('/sitemap-games.xml')){await write('web_progress',{result:'Official game sitemap not advertised or allowed',delaySeconds:86400});return {seeded:0,discovered:0};}
 const root=parseSitemap(await webRead(budget,'/sitemap-games.xml',{kind:'sitemap',policy}));
 let shard=realInt(state.shard),offset=realInt(state.offset),games,shards=1;
 if(root.kind==='index'){
  const children=root.items.filter(p=>p!=='/sitemap-games.xml'&&policy.allowed(p));
  if(!children.length)throw Error('No permitted game sitemap children');
  shards=children.length;shard%=shards;
  const nested=parseSitemap(await webRead(budget,children[shard],{kind:'sitemap',policy}));
  if(nested.kind!=='games')throw Error('Nested sitemap format unsupported');
  games=nested.items;
 }else{shard=0;games=root.items;}
 if(!games.length)throw Error('No game links in public sitemap');
 if(offset>=games.length)offset=0;
 const batch=games.slice(offset,offset+5000),next=offset+batch.length>=games.length;
 const report=await write('web_seed',{rows:batch,shard:next?(shard+1)%shards:shard,offset:next?0:offset+batch.length,shards,result:'Public sitemap read',delaySeconds:21600});
 return {seeded:realInt(report.added),discovered:batch.length};
}
// Optional migration-gated collector. Existing DevStack collection remains
// compatible without migration. Source rate limits pause only web collection.
export async function runWebIndex({budget,write,claim,ingest,maxWeb=7}){
 const state=claim.web;if(!state?.enabled||state.paused)return {webSeeded:0,webDiscovered:0,webVerified:0,webResult:state?.paused?'paused':'migration required'};
 const start=budget.requests,remaining=()=>Math.min(maxWeb-(budget.requests-start),budget.maxRequests-budget.requests);
 let report={webSeeded:0,webDiscovered:0,webVerified:0,webResult:'ok'};
 try{
  const policy=parseRobots(await webRead(budget,'/robots.txt',{kind:'robots'}));
  if(policy.delay>10)throw Error('Crawler delay exceeds serverless budget');
  budget.next=Math.max(budget.next,budget.clock()+policy.delay*1000);
  if(state.seedDue&&remaining()>=3){
   const seeded=await crawlSitemap({budget,policy,write,state});
   report.webSeeded=seeded.seeded;report.webDiscovered=seeded.discovered;
  }
  // Prioritize verifying actual public HTML game links, not individual users.
  const pick=await write('web_pick');
  const refresh=async()=>{
  // Once scraped games are verified, refresh up to fifty in one public batch.
  // They are not dependent on DevStack knowing the game.
  if(remaining()>=2&&budget.canRun()){
   const due=(pick.games||[]).slice(0,50).filter(x=>validId(x.id)&&validId(x.placeId));
   if(due.length){
    const rows=await publicStats(budget,due.map(g=>({id:Number(g.id),placeId:Number(g.placeId)})));
    await ingest(rows);report.webRefreshed=rows.length;
    const known=new Set(rows.map(x=>x.id)),missing=due.filter(g=>!known.has(Number(g.id))).map(g=>Number(g.id));
    if(missing.length)await write('defer',{ids:missing});
   }
  }
  };
  const refreshedFirst=(Number(claim.runNumber)||1)%2===0;
  if(refreshedFirst)await refresh();
  const found=[],links=new Map();
  for(const candidate of (pick.places||[]).slice(0,4)){
   if(remaining()<3||!budget.canRun())break;
   const g=gameLink(candidate.path);
   if(!g||g.placeId!==Number(candidate.placeId)||!policy.allowed(g.path)){await write('web_defer',{places:[Number(candidate.placeId)]});continue;}
   try{
    const html=await webRead(budget,g.path,{policy});
    const row=parseGameHTML(html,g.placeId);
    if(row){found.push(row);for(const link of parsePublicGameLinks(html)){if(links.size>=100)break;if(link.placeId!==g.placeId&&policy.allowed(link.path))links.set(link.placeId,link);}}else await write('web_defer',{places:[g.placeId]});
   }catch(e){if(e.status===404||e.status===410||e.status>=300&&e.status<400){await write('web_defer',{places:[g.placeId]});continue;}throw e;}
  }
  if(links.size){const d=await write('web_links',{rows:[...links.values()]});report.webLinked=realInt(d.added);report.webSeeded+=report.webLinked;}
  if(found.length&&remaining()>=2&&budget.canRun()){
   const rows=await publicStats(budget,found);
   await ingest(rows);report.webVerified=rows.length;
   const present=new Set(rows.map(x=>x.placeId)),missing=found.filter(x=>!present.has(x.placeId)).map(x=>x.placeId);
   if(missing.length)await write('web_defer',{places:missing});
  }
  if(!refreshedFirst)await refresh();
 }catch(e){
  report.webResult=e.status===429?'rate limited':e.status===401||e.status===403?'source restricted':e.code==='deadline'?'time budget reached':'public web source unavailable';
  await write('web_pause',{result:report.webResult,seconds:pauseWeb(e)});
 }
 return report;
}
