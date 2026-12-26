// V5.5 decision research: pure, bounded, source-aware derived measurements.
import {DAY,dailySeries,median,positive,validId,priceStats,priceBands} from './v5-intelligence.js';
const H=3600000,round=x=>Math.round(x*10)/10,finite=x=>typeof x==='number'&&Number.isFinite(x),srcOK=x=>['DevStack','Roblox public'].includes(x);
const short=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
export const pctChange=(a,b)=>positive(a)&&positive(b)&&a>0?round(100*(b/a-1)):null;
const dateMs=v=>typeof v==='number'?v:Date.parse(v||'');
function nearest(series,last,h,tolerance){
 const p=series.filter(x=>x.t<last.t&&Math.abs(x.t-(last.t-h))<=tolerance).sort((a,b)=>Math.abs(a.t-(last.t-h))-Math.abs(b.t-(last.t-h)))[0];
 return p?{change:pctChange(p.players,last.players),from:p.t,to:last.t,baseline:p.players}:null;
}
export function gameSignal(game,now=Date.now()){
 const groups=dailySeries((game.points||game.history||[]).filter(p=>srcOK(p.source)),now),fresh=groups.filter(a=>now-a.at(-1).t<=2*DAY).sort((a,b)=>b.at(-1).t-a.at(-1).t||b.length-a.length);
 let a=fresh.find(a=>a[0].source===game.source)||fresh[0]||[],latest=a.at(-1);
 const snap=dateMs(game.observedAt);
 if(srcOK(game.source)&&positive(game.playing)&&finite(snap)&&snap<=now&&now-snap<=2*DAY&&(!latest||snap>latest.t)){
  // Only use metadata from the same archive source; never append cross-provider live values.
  a=fresh.find(s=>s[0].source===game.source)||[];
  a=a.filter(p=>p.day!==Math.floor(snap/DAY));a=[...a,{t:snap,day:Math.floor(snap/DAY),players:game.playing,source:game.source}].sort((x,y)=>x.t-y.t);latest=a.at(-1);
 }
 const g24=latest?nearest(a,latest,DAY,4*H):null,g7=latest?nearest(a,latest,7*DAY,DAY):null;
 const recent=latest?a.filter(p=>p.t>latest.t-7*DAY):[],prior=latest?a.filter(p=>p.t<=latest.t-7*DAY&&p.t>latest.t-14*DAY):[],older=latest?a.filter(p=>p.t<=latest.t-14*DAY&&p.t>latest.t-21*DAY):[];
 const growth=recent.length>=3&&prior.length>=3?pctChange(median(prior.map(x=>x.players)),median(recent.map(x=>x.players))):null;
 const lastGrowth=prior.length>=3&&older.length>=3?pctChange(median(older.map(x=>x.players)),median(prior.map(x=>x.players))):null;
 const stage=growth==null?'Collecting history':growth>=15?(lastGrowth!=null&&lastGrowth<=-15?'Recovery signal':'Growth signal'):growth<=-15?'Decline signal':'Stable activity';
 return {id:Number(game.id),name:short(game.name,200)||'Game '+game.id,genre:short(game.genre,100)||null,playing:latest?.players??null,source:latest?.source??null,observedAt:latest?.t??null,change24h:g24?.change??null,change7d:g7?.change??null,baseline24h:g24,baseline7d:g7,samples:a.length,stage,phaseChange:growth,phaseSamples:[prior.length,recent.length],rating:game.rating??null};
}
export function marketResearch(raw,now=Date.now()){
 const games=(raw?.games||[]).filter(g=>validId(g.id)).slice(0,80).map(g=>gameSignal(g,now)).filter(g=>positive(g.playing)&&g.source);
 const groups=new Map();for(const g of games){if(!g.genre)continue;const k=g.source+'|'+g.genre;const items=groups.get(k)||[];items.push(g);groups.set(k,items);}
 const genres=[...groups.values()].map(items=>{
  const n=items.length,total=items.reduce((s,g)=>s+g.playing,0),known=items.filter(g=>finite(g.change7d)),growth=known.filter(g=>g.change7d>=15),concentration=total>0?round(100*Math.max(...items.map(g=>g.playing))/total):null;
  return {genre:items[0].genre,source:items[0].source,games:n,players:total,median:median(items.map(g=>g.playing)),concentration,growthCoverage:known.length,rising:growth.length,medianGrowth:median(known.map(g=>g.change7d)),leaders:[...items].sort((a,b)=>b.playing-a.playing).slice(0,3).map(g=>({id:g.id,name:g.name,playing:g.playing})),signal:n>=3&&known.length>=3&&known.length>=n*.5?(median(known.map(g=>g.change7d))>=10&&concentration!=null&&concentration<=65?'Broad growth signal':median(known.map(g=>g.change7d))<=-10?'Cooling sample':'Mixed activity'):'Insufficient coverage'};
 }).sort((a,b)=>b.games-a.games||b.players-a.players);
 return {games,genres,eligible:raw?.eligible??raw?.coverage??null,archiveTotal:raw?.archiveTotal??raw?.coverage??null,returned:raw?.games?.length??0,observed:games.length,with24h:games.filter(g=>finite(g.change24h)).length,with7d:games.filter(g=>finite(g.change7d)).length,source:'BloxRank retained archive; mixed sources never combined for growth',retrievedAt:new Date(now).toISOString(),scope:'At most 80 recent archived matching games; popular and smaller samples. Not Roblox-wide demand.'};
}
export function benchmark(game,pool,now=Date.now()){
 const g=gameSignal(game,now);
 if(!g.genre||!g.source||!positive(g.playing)||g.playing<=0)return {count:0,percentile:null,median:null,medianGrowth:null,reason:'Fresh same-source game, genre and positive players required.'};
 const peers=(pool||[]).filter(x=>x.id!==g.id&&x.source===g.source&&x.genre?.toLowerCase()===g.genre.toLowerCase()&&positive(x.playing)&&x.playing>=g.playing/4&&x.playing<=g.playing*4&&Math.abs(x.observedAt-g.observedAt)<=2*DAY);
 const n=peers.length;
 return {count:n,percentile:n>=3?round(100*(peers.filter(x=>x.playing<g.playing).length+.5*peers.filter(x=>x.playing===g.playing).length)/n):null,median:n>=3?median(peers.map(x=>x.playing)):null,medianGrowth:peers.filter(x=>finite(x.change7d)).length>=3?median(peers.filter(x=>finite(x.change7d)).map(x=>x.change7d)):null,source:g.source,reason:n<3?'At least 3 similar-size, same-genre, same-source peers needed.':null,peers:peers.slice(0,8).map(x=>({id:x.id,name:x.name,playing:x.playing}))};
}
export function updateImpact(game,eventDate,now=Date.now()){
 const t=Date.parse(eventDate+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)||!finite(t)||t>=now)return {status:'invalid'};
 const groups=dailySeries((game.history||game.points||[]).filter(p=>srcOK(p.source)),now).map(a=>({source:a[0].source,before:a.filter(p=>p.t>=t-7*DAY&&p.t<t),after:a.filter(p=>p.t>=t+DAY&&p.t<t+8*DAY)})).sort((a,b)=>Math.min(b.before.length,b.after.length)-Math.min(a.before.length,a.after.length));
 const a=groups[0];if(!a||a.before.length<3||a.after.length<3)return {status:'insufficient',beforeN:a?.before.length??0,afterN:a?.after.length??0};
 const before=median(a.before.map(x=>x.players)),after=median(a.after.map(x=>x.players));
 return {status:'ready',source:a.source,before,after,change:pctChange(before,after),beforeN:a.before.length,afterN:a.after.length,complete:now>=t+8*DAY};
}
export function creatorActions(signal,peer,impact,prices){
 const out=[];
 if(signal.stage==='Collecting history')out.push({title:'Collect comparable daily observations',metric:'At least 3 samples in each 7-day window',reason:'History is too sparse for a lifecycle conclusion.'});
 else if(signal.stage==='Decline signal')out.push({title:'Investigate player drop-off',metric:'Compare 7-day median concurrent activity',reason:'Recent daily median is below the previous week. Review your own retention and update timing.'});
 else if(signal.stage==='Growth signal'||signal.stage==='Recovery signal')out.push({title:'Test onboarding for new players',metric:'Track first-session completion and returning players',reason:'The observed sample shows growth; confirm with creator analytics.'});
 else out.push({title:'Test one discoverability change',metric:'Track comparable 7-day median activity',reason:'Measured activity is stable; isolate changes before assessing impact.'});
 if(peer.percentile!=null&&peer.percentile<50)out.push({title:'Review comparable experiences',metric:'Track same-source peer percentile',reason:'Observed players are below the midpoint of the sampled peer cohort.'});
 if(impact?.status==='ready')out.push({title:'Document the update experiment',metric:'Compare the next matching pre/post window',reason:'Observed association is not proof of an update effect.'});
 if(prices?.known>0)out.push({title:'Benchmark transparent pass pricing',metric:'Measure conversion in your own authorized creator analytics',reason:'Public listing prices do not measure revenue or purchases.'});
 return out;
}
export function avatarResearch(snapshots){
 const sorted=(snapshots||[]).filter(s=>Array.isArray(s.value?.items)&&s.value.key==='catalog-v2|all|sales|3|').sort((a,b)=>String(b.day).localeCompare(String(a.day))).slice(0,30);
 const current=sorted[0],previous=sorted[1],old=new Map((previous?.value.items||[]).map((x,i)=>[x.type+':'+x.id,{...x,rank:i+1}]));
 const items=(current?.value.items||[]).map((x,i)=>{const k=x.type+':'+x.id,p=old.get(k);return {...x,key:k,rank:i+1,previousRank:p?.rank??null,rankChange:p?p.rank-(i+1):null,priceChange:p&&x.priceKind===p.priceKind&&positive(p.price)&&positive(x.price)?x.price-p.price:null,previousPrice:p&&x.priceKind===p.priceKind?p.price:null};});
 return {currentDay:current?.day??null,previousDay:previous?.day??null,observedAt:current?.value.retrievedAt??null,items,history:sorted.map(s=>({day:s.day,observedAt:s.value.retrievedAt,items:s.value.items.map((x,i)=>({key:x.type+':'+x.id,price:x.price,priceKind:x.priceKind,rank:i+1}))})),stats:priceStats(items),scope:'First 30 results for all items, sales sort, past week. Returned-list rank is not sales or market value.'};
}
export function dailyBrief(m){
 const ranked=m.games.filter(g=>finite(g.change24h)&&g.baseline24h?.baseline>0&&g.baseline24h.baseline>=20);
 return {retrievedAt:m.retrievedAt,scope:m.scope,eligible:m.eligible,archiveTotal:m.archiveTotal,observed:m.observed,with24h:m.with24h,with7d:m.with7d,rising:[...ranked].filter(g=>g.change24h>0).sort((a,b)=>b.change24h-a.change24h).slice(0,8),falling:[...ranked].filter(g=>g.change24h<0).sort((a,b)=>a.change24h-b.change24h).slice(0,8),genres:m.genres.slice(0,12),note:'Leaders require a same-source observation 20–28 hours earlier with at least 20 players. No claims of causation.'};
}
export const emptyJournal=()=>({projects:[],tasks:[],avatarWatch:[],genre:''});
export function sanitizeJournal(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid research journal');
 const list=(v,n)=>Array.isArray(v)?v.slice(0,n):[],key=x=>/^[A-Za-z0-9_-]{1,80}$/.test(x||'')?x:null;
 const projects=list(input.projects,12).filter(x=>key(x?.key)&&short(x.title,100)).map(x=>({key:x.key,title:short(x.title,100),at:short(x.at,40),summary:short(x.summary,3000),ids:list(x.ids,4).filter(validId).map(Number)}));
 const tasks=list(input.tasks,50).filter(x=>key(x?.key)&&short(x.title,160)).map(x=>({key:x.key,title:short(x.title,160),done:x.done===true,metric:short(x.metric,140)}));
 const avatarWatch=list(input.avatarWatch,30).filter(x=>validId(x?.id)&&['Asset','Bundle'].includes(x.type)).map(x=>({id:Number(x.id),type:x.type,name:short(x.name,150)||'Item '+x.id}));
 const unique=(a,f)=>[...new Map(a.map(x=>[f(x),x])).values()];
 return {projects:unique(projects,x=>x.key),tasks:unique(tasks,x=>x.key),avatarWatch:unique(avatarWatch,x=>x.type+':'+x.id),genre:short(input.genre,100)};
}
export function researchSummary({concept,market,studies,prices,impactDate}){
 const lines=['Research concept: '+(concept||'Selected experiences'),'Collected: '+(market?.retrievedAt||'Not available'),'Archive scope: '+(market?.scope||'No sample')];
 if(market)lines.push('Returned '+market.returned+' / '+(market.eligible??'unknown')+' eligible archived games; '+market.with7d+' with matched 7-day growth.');
 for(const s of studies||[]){const g=s.signal,b=s.peer,i=s.impact,p=prices?.games?.find(x=>x.id===g.id);lines.push('',g.name+' | '+(g.source||'unavailable')+' | '+(g.observedAt?new Date(g.observedAt).toISOString():'No observation'),'Observed players '+(g.playing??'unavailable')+'; 7-day change '+(g.change7d==null?'unavailable':g.change7d+'%')+'; '+g.stage,'Peer cohort '+b.count+'; percentile '+(b.percentile??'insufficient'));if(impactDate)lines.push('User-specified update '+impactDate+': '+(i?.status==='ready'?'Median '+i.before+' → '+i.after+'; '+i.beforeN+'/'+i.afterN+' observations; '+(i.change??'unknown')+'%; '+i.source+'; association only.':'Insufficient matched observations.'));if(p?.status==='ok'){const b=priceBands(p.items);lines.push('Listed passes: '+p.stats.known+'/'+p.stats.count+' prices; paid median '+(b.typical??'unavailable')+' Robux; not earnings.');}for(const a of s.actions)lines.push('Action: '+a.title+' — '+a.metric+' ('+a.reason+')');}
 lines.push('All results are sample-based; no inferred revenue, causation or guaranteed forecasts.');
 return lines.join('\n').slice(0,14000);
}
