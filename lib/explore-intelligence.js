import {array,cached,dev,validId,normDev,json} from './providers.js';
import {archivePage} from './archive-signals.js';
import {scanGames} from './scan.js';
import {gameScore} from './analytics.js';
import {momentum} from './game-intelligence.js';
const ROB='https://games.roblox.com';
const views={score:'top-playing-now',all:'top-playing-now',rising:'rising',breakout:'breakout',new:'new',gems:'rising',emerging:'breakout',steady:'top-playing-now',cooling:'top-playing-now',studios:'rising',rated:'most-liked'};
export const exploreViews=Object.keys(views);
const validGrowth=v=>Number.isFinite(v)&&v>=-100;
function normalize(g){const n=normDev(g);return validId(n.id)&&validId(n.placeId)&&typeof n.name==='string'&&n.name.trim()?n:null;}
function dedupe(rows){const ids=new Set(),places=new Set();return rows.filter(g=>g&&validId(g.id)&&validId(g.placeId)&&typeof g.name==='string'&&!ids.has(g.id)&&!places.has(g.placeId)&&ids.add(g.id)&&places.add(g.placeId));}
function mergeScan(seeds,scan){
 const by=new Map(scan.rows.map(r=>[r.id,r]));
 return seeds.map(g=>{
  const r=by.get(g.id),m=r?.game&&r.game.placeId===g.placeId?r.game:null;
  const combined={...g,...Object.fromEntries(Object.entries(m||{}).filter(([,v])=>v!=null))};
  const measured=r&&(!r.game||m)?r:null;
  const change24h=validGrowth(measured?.change24h)?measured.change24h:validGrowth(g.change24h)?g.change24h:null;
  const change1h=validGrowth(measured?.change1h)?measured.change1h:validGrowth(g.change1h)?g.change1h:null;
  // Archive metadata is timestamped and is not silently deemed current.
  const live=!!m&&r.verifiedMetadata===true;
  return {...combined,change24h,change1h,score:gameScore(combined,change24h).score,momentum:momentum(change24h),verifiedMetadata:live,live,scoreSource:live?'Roblox + measured growth':g.observedAt?'Archived metadata + measured growth':'Provider metadata + measured growth',growthSource:validGrowth(measured?.change24h)?measured.growthSource:validGrowth(g.change24h)?'DevStack chart':null,archiveWindow:measured?.archiveWindow??null};
 });
}
export async function publicPortfolio(type,id){
 if(!['Group','User'].includes(type)||!validId(id))throw Error('Invalid creator');
 const url=ROB+'/v2/'+(type==='Group'?'groups':'users')+'/'+id+'/'+(type==='Group'?'gamesV2':'games')+'?accessFilter=Public&limit=25&sortOrder=Desc';
 const data=await cached(url,600000,()=>json(url));
 return array(data,['games']).slice(0,25).flatMap(g=>validId(g.id)&&validId(g.rootPlaceId??g.rootPlace?.id)&&typeof g.name==='string'?[{id:Number(g.id),placeId:Number(g.rootPlaceId??g.rootPlace.id),name:g.name,source:'Roblox public creator portfolio'}]:[]);
}
export async function expandStudios(rows,{lookups=4,portfolio=publicPortfolio,scan=scanGames,deadline=Date.now()+22000}={}){
 const candidates=rows.filter(g=>g.live&&['Group','User'].includes(g.creatorType)&&validId(g.creatorId)&&validGrowth(g.change24h)&&g.change24h>=10).sort((a,b)=>b.change24h-a.change24h);
 const unique=new Map();for(const g of candidates){const key=g.creatorType+':'+g.creatorId;if(!unique.has(key))unique.set(key,g);}
 const picked=[...unique.values()].slice(0,lookups);
 const results=await Promise.allSettled(picked.map(g=>portfolio(g.creatorType,g.creatorId)));
 const known=new Set(rows.map(g=>g.id)),add=[];
 results.forEach((r,i)=>{if(r.status==='fulfilled'){const c=picked[i];for(const g of r.value.slice(0,12))if(!known.has(g.id)){known.add(g.id);add.push({...g,expectedType:c.creatorType,expectedCreator:c.creatorId});}}});
 let partial=results.some(r=>r.status==='rejected'),extra=[];
 if(add.length&&Date.now()<deadline-8500){try{const seeds=dedupe(add).slice(0,48),scanResult=await scan(seeds.map(g=>g.id).sort((a,b)=>a-b));partial||=scanResult.partial;
  extra=mergeScan(seeds,scanResult).filter(g=>g.live&&g.creatorType===g.expectedType&&g.creatorId===g.expectedCreator);
 }catch{partial=true;}}else if(add.length)partial=true;
 const all=dedupe([...rows,...extra]);
 return {rows:all,studiosChecked:picked.length,portfolioGames:extra.length,partial};
}
export async function exploreIntelligence(view,page=1,{readArchive=archivePage,readDev=dev,scan=scanGames,expand=expandStudios}={}){
 if(!exploreViews.includes(view)||!Number.isInteger(page)||page<1||page>1667)throw Error('Invalid explore parameters');
 const started=Date.now(),list=views[view],path='/lists/'+list+'?limit=100'+(list==='rising'?'&window=24h':list==='new'?'&days=30':list==='breakout'?'&days=45':'');
 // Fetch bounded chart plus actual archive page; pages beyond the chart use the archive only.
 const results=await Promise.allSettled([readArchive(page,'','playing'),page<=5?readDev(path):Promise.resolve({games:[]})]);
 const a=results[0],d=results[1];let partial=results.some(r=>r.status==='rejected'),arch=a.status==='fulfilled'?a.value:{games:[],done:true,configured:false};
 let chart=[];if(d.status==='fulfilled')try{chart=array(d.value,['games','items','results','list','rows']).slice(0,100).map(normalize).filter(Boolean);}catch{partial=true;}
 // Preserve chart growth fields on overlapping archive IDs, keep unique archive candidates.
 const chartPage=chart.slice((page-1)*20,page*20),by=new Map(chart.map(g=>[g.id,g]));
 const archived=arch.games.map(g=>({...g,...Object.fromEntries(Object.entries(by.get(g.id)||{}).filter(([,v])=>v!=null&&by.get(g.id)?.placeId===g.placeId))}));
 const eligible=dedupe(view==='studios'?[...chartPage,...archived]:[...archived,...chartPage]).slice(0,50);
 const hasNext=page<1667&&(arch.done===false||chart.length>page*20);
 if(!eligible.length)return {games:[],partial,archiveCoverage:arch.coverage??0,archiveCount:0,chartCount:0,done:!hasNext,nextPage:hasNext?page+1:null,studiosChecked:0,portfolioGames:0};
 let data;try{data=await scan(eligible.map(g=>g.id).sort((a,b)=>a-b));partial||=data.partial;}catch{partial=true;data={rows:[]};}
 let rows=mergeScan(eligible,data),studio={studiosChecked:0,portfolioGames:0};
 if(view==='studios'&&page===1){if(Date.now()-started<10000){studio=await expand(rows,{deadline:started+26000});rows=studio.rows;partial||=studio.partial;}else partial=true;}
 return {games:rows,partial,archiveCoverage:arch.coverage??0,archiveCount:archived.length,chartCount:chartPage.length,studiosChecked:studio.studiosChecked,portfolioGames:studio.portfolioGames,done:!hasNext,nextPage:hasNext?page+1:null};
}
