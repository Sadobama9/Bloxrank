// V4.4: pure, deterministic tools shared by server, UI and tests.
// Missing values are never substituted with zero.
export const isNum=x=>typeof x==='number'&&Number.isFinite(x);
export const count=x=>isNum(x)&&x>=0?x:null;
const percent=x=>isNum(x)&&x>=-100?x:null;
const clamp=x=>Math.max(0,Math.min(100,x));
const day=86400000,step=14400000;
export const validGameId=x=>/^\d{1,16}$/.test(String(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0;
const text=(v,max=250)=>typeof v==='string'&&v.trim()?v.trim().slice(0,max):null;
export function timestamp(v,now=Date.now()){
 if(v==null||v==='')return null;
 const n=isNum(v)?v<1e12?v*1000:v:typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?Date.parse(v):NaN;
 return Number.isFinite(n)&&n>=Date.UTC(2006,0,1)&&n<=now+300000?n:null;
}
const cdn=v=>{try{const u=new URL(v);return u.protocol==='https:'&&(u.hostname==='rbxcdn.com'||u.hostname.endsWith('.rbxcdn.com'))?u.href:null;}catch{return null;}};
export function suiteGame(raw,kind='provider',now=Date.now()){
 const g=raw?.game?{...raw.game,...raw}:raw;
 if(!g||!validGameId(g.universeId??g.id))return null;
 const id=Number(g.universeId??g.id),place=g.placeId??g.rootPlaceId,ratio=g.likeRatio??g.rating;
 return {id,placeId:validGameId(place)?Number(place):null,name:text(g.name),genre:text(g.genre_l1||g.genre,120),creator:text(typeof g.creator==='string'?g.creator:g.creator?.name,150),
  playing:count(g.playing??g.playerCount),visits:count(g.visits),favorites:count(g.favorites??g.favoritedCount),
  rating:isNum(ratio)&&ratio>=0&&ratio<=100?ratio:null,maxPlayers:count(g.maxPlayers),createdAt:timestamp(g.createdAt??g.created,now),updatedAt:timestamp(g.updatedAt??g.updated,now),
  change1h:percent(g.change1h),change24h:percent(g.change24h),changeWeek:percent(g.changeWeek),avg24:count(g.avg24),peak24:count(g.peak24),
  peak:count(g.peak),peakAt:timestamp(g.peakAt,now),icon:cdn(g.icon),snapshotSource:kind==='roblox'?'Roblox':'DevStack'};
}
export function mergeSuiteRows(lists){
 const by=new Map(),places=new Map();
 for(const [key,rows] of lists){
  for(const raw of rows||[]){
   if(!raw||!validGameId(raw.id))continue;
   const old=by.get(raw.id);
   if(old?.placeId&&raw.placeId&&old.placeId!==raw.placeId)continue;
   if(raw.placeId&&places.has(raw.placeId)&&places.get(raw.placeId)!==raw.id)continue;
   if(raw.placeId)places.set(raw.placeId,raw.id);
   const g={...old,...Object.fromEntries(Object.entries(raw).filter(([k,v])=>v!=null&&k!=='lists')),lists:[...new Set([...(old?.lists||[]),...(raw.lists||[]),key].filter(Boolean))]};
   // Keep provider numbers on the measured provider chart; use live Roblox as a
   // fallback only for a field absent in the provider result.
   if(old&&raw.playing==null)g.snapshotSource=old.snapshotSource;
   if(old&&key==='roblox'){
    for(const field of ['playing','visits','favorites','rating','genre','createdAt','updatedAt','maxPlayers','name','creator','icon'])if(old[field]!=null)g[field]=old[field];
    g.snapshotSource=old.playing!=null?old.snapshotSource:raw.snapshotSource;
   }
   by.set(g.id,g);
  }
 }
 return [...by.values()].filter(x=>x.name).sort((a,b)=>(b.playing??-1)-(a.playing??-1)||a.id-b.id);
}
export const ageDays=(g,now=Date.now())=>isNum(g?.createdAt)&&g.createdAt<=now?(now-g.createdAt)/day:null;
export function radarRows(rows,{min=100,max=50000,growth=10,multi=false}={}){
 return rows.filter(g=>count(g.playing)!==null&&g.playing>=min&&g.playing<=max&&percent(g.change24h)!==null&&g.change24h>=growth&&(!multi||g.change1h>=5))
 .map(g=>({...g,signal:g.change1h>=5?'Multi-window rise':isNum(g.change1h)&&g.change1h<0?'Cooling after rise':g.change24h>=50?'24h surge':'24h rise'}))
 .sort((a,b)=>b.change24h-a.change24h||b.playing-a.playing);
}
export function genreMetrics(rows){
 const groups=new Map(),total=rows.reduce((s,g)=>s+(count(g.playing)??0),0);
 for(const g of rows){const k=g.genre||'Unknown';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(g);}
 return [...groups].map(([name,games])=>{
  const activity=games.filter(g=>count(g.playing)!==null),players=activity.length?activity.reduce((s,g)=>s+g.playing,0):null;
  const growth=activity.filter(g=>percent(g.change24h)!==null),rising=growth.filter(g=>g.change24h>=10).length;
  const top=players>0?100*Math.max(...activity.map(g=>g.playing))/players:null,breadth=growth.length?100*rising/growth.length:null;
  const avg=activity.length?players/activity.length:null;
  // Relative to the sampled cohort, never a market gap estimate.
  const score=name!=='Unknown'&&activity.length>=3&&growth.length>=3&&growth.length>=activity.length*.5&&activity.length>=games.length*.75&&top!==null?
   Math.round(.4*clamp(100*Math.log10(1+avg)/5)+.35*breadth+.25*(100-top)):null;
  return {name,games:games.length,activity:activity.length,players,share:players!==null&&total>0?100*players/total:null,avg,top,breadth,growthCovered:growth.length,rising,score,leaders:[...activity].sort((a,b)=>b.playing-a.playing).slice(0,3)};
 }).sort((a,b)=>(b.players??-1)-(a.players??-1));
}
export function launchRows(rows,days=30,now=Date.now()){
 return rows.filter(g=>ageDays(g,now)!==null&&ageDays(g,now)<=days).map(g=>({...g,age:ageDays(g,now)})).sort((a,b)=>(b.playing??-1)-(a.playing??-1));
}
export const discoveryPresets={
 gems:{label:'Hidden gems',min:100,max:10000,rating:85,age:0,growth:false},
 quiet:{label:'Smaller communities',min:1,max:2000,rating:0,age:0,growth:false},
 new:{label:'New & active',min:100,max:50000,rating:0,age:30,growth:false},
 rising:{label:'Growing games',min:100,max:50000,rating:0,age:0,growth:true},
 any:{label:'Custom',min:0,max:100000000,rating:0,age:0,growth:false}
};
export function discoverMatches(rows,prefs,now=Date.now()){
 return rows.filter(g=>count(g.playing)!==null&&g.playing>=prefs.min&&g.playing<=prefs.max&&(!prefs.genre||prefs.genre===g.genre)&&(!prefs.rating||isNum(g.rating)&&g.rating>=prefs.rating)&&(!prefs.age||ageDays(g,now)!==null&&ageDays(g,now)<=prefs.age)&&(!prefs.growth||isNum(g.change24h)&&g.change24h>=10)&&(!prefs.server||count(g.maxPlayers)!==null&&g.maxPlayers>0&&g.maxPlayers<=prefs.server))
 .sort((a,b)=>prefs.sort==='smaller'?a.playing-b.playing:prefs.sort==='growth'?(b.change24h??-Infinity)-(a.change24h??-Infinity):prefs.sort==='recent'?(b.createdAt??0)-(a.createdAt??0):prefs.sort==='players'?b.playing-a.playing:(b.rating??-1)-(a.rating??-1)||b.playing-a.playing);
}
export function windowStats(points,start,end,now=Date.now()){
 if(!isNum(start)||!isNum(end)||end<=start||end>now)return {mean:null,coverage:0,peak:null,samples:0,complete:false};
 const buckets=new Map();
 for(const p of points||[]){if(!isNum(p.t)||p.t<start||p.t>=end||count(p.players)===null)continue;const k=Math.floor((p.t-start)/step);if(!buckets.has(k)||buckets.get(k).t<p.t)buckets.set(k,p);}
 const pts=[...buckets.values()].sort((a,b)=>a.t-b.t),expected=Math.ceil((end-start)/step),coverage=Math.min(100,100*pts.length/expected);
 const complete=coverage>=75&&pts[0]?.t<=start+step*2&&pts.at(-1)?.t>=end-step*2;
 return {mean:complete?pts.reduce((s,p)=>s+p.players,0)/pts.length:null,coverage,samples:pts.length,complete,peak:complete?Math.max(...pts.map(p=>p.players)):null};
}
export const pctBetween=(a,b)=>isNum(a)&&a>0&&isNum(b)&&b>=0?100*(b-a)/a:null;
export function launchMilestones(points,createdAt,now=Date.now()){
 if(!isNum(createdAt)||createdAt>now)return [];
 return [1,7,14,30].map(n=>({day:n,...windowStats(points,createdAt+(n-1)*day,createdAt+n*day,now),pending:createdAt+n*day>now}));
}
export function lifecycle(points,g,now=Date.now()){
 const weeks=[3,2,1].map(i=>windowStats(points,now-i*7*day,now-(i-1)*7*day,now));
 const previous=pctBetween(weeks[0].mean,weeks[1].mean),recent=pctBetween(weeks[1].mean,weeks[2].mean);
 let stage='Insufficient history';
 if(previous!==null&&recent!==null){
  stage=previous<=-20&&recent>=25?'Reviving':previous>=10&&recent>=50?'Exploding':previous<=-10&&recent<=-20?'Declining':
    recent>=25&&isNum(ageDays(g,now))&&ageDays(g,now)<=90?'Emerging':Math.abs(previous)<=15&&Math.abs(recent)<=15?'Established':'Mixed trend';
 }
 return {stage,weeks,previous,recent};
}
export function eventImpact(change){
 const i=change?.impact,before=count(i?.before),after=count(i?.after);if(before===null||after===null)return null;
 return {before,after,delta:after-before,pct:pctBetween(before,after),full:i.full===true};
}
export const alertTypes={players:'Players at or above',rise:'24h growth at or above',fall:'24h drop at or above',update:'New game update'};
export function evaluateAlerts(rules,rows,state={},at=Date.now()){
 const map=new Map(rows.map(g=>[g.id,g])),baselines={...state.baselines},events=[...(state.events||[])];
 for(const rule of rules){
  if(!validGameId(rule.id)||!Object.hasOwn(alertTypes,rule.type))continue;
  const g=map.get(rule.id);if(!g)continue;
  const key=rule.key,old=baselines[key];
  if(old?.checkedAt>=at)continue;
  const value=rule.type==='update'?g.updatedAt:rule.type==='players'?g.playing:rule.type==='rise'?g.change24h:isNum(g.change24h)?-g.change24h:null;
  if(!isNum(value))continue;
  if(rule.type!=='update'&&(!isNum(rule.threshold)||rule.threshold<0))continue;
  const met=rule.type==='update'?false:value>=rule.threshold;
  const hit=rule.type==='update'?isNum(old?.value)&&value>old.value:met&&(!old||old.value<rule.threshold);
  if(hit){
   const kind=rule.type==='update'?'New update reported':old?'Threshold crossed':'Already meets threshold';
   const event={key:key+'-'+at,id:g.id,name:g.name||rule.name,type:rule.type,kind,value,threshold:rule.threshold,t:at,read:false};
   events.unshift(event);
  }
  baselines[key]={value:rule.type==='update'&&isNum(old?.value)?Math.max(old.value,value):value,checkedAt:at};
 }
 const active=new Set(rules.map(r=>r.key));
 return {baselines:Object.fromEntries(Object.entries(baselines).filter(([k])=>active.has(k))),events:events.slice(0,100)};
}
