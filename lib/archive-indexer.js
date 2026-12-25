import {array,validId} from './providers.js';
import {parseGameIndex,permitsIndex} from './discovery-sources.js';
import {runWebIndex} from './web-indexer.js';
const HOST='https://devstack.works';
const charts=['top-playing-now','rising','new','breakout','most-liked','updated','top-trending','up-and-coming','fun-with-friends','top-revisited','top-earning'];
const nonneg=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const rating=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100?n:null;
const text=(s,max)=>typeof s==='string'&&s.trim()?s.trim().slice(0,max):null;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export function archiveRow(raw,known){
 const g=raw?.game?{...raw.game,...raw}:raw;
 const id=Number(g?.universeId??g?.id),place=Number(g?.placeId??g?.rootPlaceId??known?.place_id);
 if(!validId(id)||!validId(place)||known&&(id!==Number(known.universe_id)||place!==Number(known.place_id)))return null;
 const name=text(g?.name,250)||text(known?.name,250);
 if(!name)return null;
 return {id,placeId:place,name,playing:nonneg(g.playing),visits:nonneg(g.visits),favorites:nonneg(g.favorites),rating:rating(g.likeRatio),genre:text(g.genre,100)};
}
function uniqueRows(rows){const ids=new Set(),places=new Set();return rows.filter(g=>g&&!ids.has(g.id)&&!places.has(g.placeId)&&ids.add(g.id)&&places.add(g.placeId));}
function pauseFor(e){if(e.status===429){const sec=/^\d+$/.test(e.retryAfter||'')?Number(e.retryAfter):NaN,date=Number.isFinite(sec)?NaN:Date.parse(e.retryAfter||'');return Math.ceil(Math.min(604800,Math.max(3600,Number.isFinite(sec)&&sec>0?sec:0,Number.isFinite(date)?(date-Date.now())/1000:0)));}return e.status===401||e.status===403?86400:0;}
const failure=e=>e.status===429?'rate limited':e.status===401||e.status===403?'provider restricted':e.code==='deadline'?'time budget reached':'temporary source or database error';
export class ArchiveBudget {
 constructor({fetcher=fetch,clock=Date.now,sleep=wait,maxRequests=10,deadline=clock()+43000}={}){Object.assign(this,{fetcher,clock,sleep,maxRequests,deadline,requests:0,next:0});}
 canRun(){return this.requests<this.maxRequests&&this.clock()+7000<this.deadline;}
 async read(path,{xml=false,bytes=2000000}={}){
  // All callers construct paths from fixed documented endpoints and validated public IDs.
  if(!/^\/(robots\.txt|sitemap-games\.xml|api\/lists\/(top-playing-now|rising|new|breakout|most-liked|updated|top-trending|up-and-coming|fun-with-friends|top-revisited|top-earning)\?limit=100|api\/games\?ids=\d+(,\d+){0,49}|api\/game\/\d+)$/.test(path))throw Error('Unapproved archive request');
  if(!this.canRun()){const e=Error('Job budget');e.code='deadline';throw e;}
  await this.sleep(Math.max(0,this.next-this.clock()));
  this.requests++;this.next=this.clock()+1150;
  const r=await this.fetcher(HOST+path,{headers:{Accept:xml?'text/plain, application/xml, text/xml':'application/json','User-Agent':'BloxRank/4.3 (scheduled public game archive)'},redirect:'error',signal:AbortSignal.timeout(5500)});
  if(!r.ok){const e=Error('Provider unavailable');e.status=r.status;e.retryAfter=r.headers.get('retry-after');throw e;}
  if(Number(r.headers.get('content-length'))>bytes)throw Error('Provider response too large');
  const reader=r.body?.getReader();if(!reader)throw Error('Missing response');let total=0;const parts=[];
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>bytes){await reader.cancel();throw Error('Provider response too large');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
  const body=Buffer.concat(parts).toString('utf8');return xml?body:JSON.parse(body);
 }
}
// The store has a durable lease, a due queue and hourly uniqueness. A public
// page request never calls this collector or writes to the database.
export async function runIndexer({write,budget=new ArchiveBudget(),retentionDays=90,newLimit=4,batchLimit=6}){
 const claim=await write('claim');
 if(!claim?.claimed)return {status:'skipped',reason:'Already running, recently run or paused'};
 let saved=0,seeded=0,updated=0,attempted=0,result='ok',pauseSeconds=0,web={};const seenIds=new Set(),seenPlaces=new Set();
 const ingest=async rows=>{rows=rows.filter(g=>!seenIds.has(g.id)&&!seenPlaces.has(g.placeId));if(!rows.length)return;for(const g of rows){seenIds.add(g.id);seenPlaces.add(g.placeId);}const r=await write('ingest',{rows});saved+=Number(r.saved)||0;updated+=Number(r.games)||0;};
 try{
  // Prune before collection. A failure stops writes.
  await write('prune',{days:retentionDays});
  if(claim.web?.enabled){ web=await runWebIndex({budget,write,claim,ingest}); seeded+=web.webSeeded||0; }
  // Rotating public charts supply verified universe/place pairs. No guessed IDs.
  const chartCount=claim.seedDue?2:3;
  for(let c=0;c<chartCount&&budget.canRun();c++){
   const chart=charts[(((Number(claim.runNumber)||1)-1)*3+c)%charts.length],body=await budget.read('/api/lists/'+chart+'?limit=100');
   await ingest(uniqueRows(array(body,['games','items','results','list','rows']).slice(0,100).map(g=>archiveRow(g))));
  }
  if(claim.seedDue&&budget.canRun()){
   const robots=await budget.read('/robots.txt',{xml:true,bytes:100000});
   if(permitsIndex(robots)&&budget.canRun()){
    const index=parseGameIndex(await budget.read('/sitemap-games.xml',{xml:true}));
    seeded+=Number((await write('seed',{places:index.map(x=>x.placeId)})).added)||0;
   }else if(!permitsIndex(robots)){await write('seed',{places:[]});}
   // An unadvertised/disallowed sitemap is not crawled. Charts can still be used.
  }
  const pick=await write('pick');
  // Prefer efficient bulk refreshes while reserving room for new roots. If
  // there are few due games, spend spare slots resolving up to four candidates.
  const due=(pick.games||[]).filter(g=>validId(g.universe_id)&&validId(g.place_id)).slice(0,Math.min(8,batchLimit)*50);
  const available=Math.max(0,(budget.maxRequests??10)-budget.requests);
  const resolveLimit=Math.min(4,newLimit,available,Math.max(1,available-Math.ceil(due.length/50)));
  for(const place of (pick.places||[]).filter(validId).slice(0,resolveLimit)){
   if(!budget.canRun())break;
   attempted++;
   try{
    const body=await budget.read('/api/game/'+place);
    const g=archiveRow(body?.game??body?.data?.game??body?.data??body);
    if(g&&g.placeId===Number(place))await ingest([g]);else await write('defer',{places:[Number(place)]});
   }catch(e){if(e.status===404){await write('defer',{places:[Number(place)]});continue;}throw e;}
  }
  for(let i=0;i<due.length&&budget.canRun();i+=50){
   const group=due.slice(i,i+50),map=new Map(group.map(g=>[Number(g.universe_id),g]));
   const body=await budget.read('/api/games?ids='+[...map.keys()].join(','));
   const rows=uniqueRows(array(body,['games','items','results','rows']).flatMap(raw=>{
    const id=Number(raw?.universeId??raw?.id??raw?.game?.universeId??raw?.game?.id),known=map.get(id);
    if(!known)return [];return [archiveRow(raw,known)];
   }));
   attempted+=group.length;await ingest(rows);
   const returned=new Set(rows.map(r=>r.id)),missing=[...map.keys()].filter(id=>!returned.has(id));
   if(missing.length)await write('defer',{ids:missing});
  }
  // The next invocation resumes the persistent queue; no parallel retry or catch-up bursts.
 }catch(e){result=failure(e);pauseSeconds=pauseFor(e);}
 await write('finish',{result,requests:budget.requests,pauseSeconds});
 return {status:result==='ok'?'ok':'partial',result,requests:budget.requests,saved,seeded,updated,attempted,pausedSeconds:pauseSeconds,...web};
}
