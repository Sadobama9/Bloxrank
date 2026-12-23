import {summarizeHistory,intervals} from './analytics.js';
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const clamp=n=>Math.max(0,Math.min(100,n));
export const momentumLabels=['Breakout','Rising','Stable','Cooling down','Falling','Unavailable'];
export function momentum(change){
 if(!finite(change)||change< -100)return 'Unavailable';
 return change>=50?'Breakout':change>=10?'Rising':change<=-30?'Falling':change<=-10?'Cooling down':'Stable';
}
export const healthWeights={Momentum:35,Consistency:25,Approval:20,'Favorite intensity':20};
// Require a near-full day of observations, not just two endpoints.
export function historyConfidence(points,range,now=Date.now()){
 const stats=summarizeHistory(points||[],range,now);
 if(!stats)return {label:'Unavailable',stats:null,coverage:0,latest:null,complete:false};
 const step=intervals[range],duration={'24h':86400000,'7d':604800000,'30d':2592000000}[range];
 const latest=stats.pts.at(-1).t;
 const complete=stats.coverage>=75&&stats.pts[0].t<=now-duration+2*step&&latest>=now-2*step;
 return {label:complete?'Strong coverage':'Limited coverage',stats,coverage:stats.coverage,latest,complete};
}
export function healthScore(game,points,now=Date.now()){
 const confidence=historyConfidence(points,'24h',now),s=confidence.stats;
 const components={
  Momentum:confidence.complete&&finite(s?.pct)?clamp(50+s.pct/2):null,
  Consistency:confidence.complete&&finite(s?.cv)?clamp(100-s.cv):null,
  Approval:finite(game?.rating)&&game.rating>=0&&game.rating<=100?game.rating:null,
  'Favorite intensity':finite(game?.favorites)&&game.favorites>=0&&finite(game?.visits)&&game.visits>0?clamp(10000*game.favorites/game.visits):null
 };
 const missing=Object.keys(components).filter(k=>components[k]===null);
 return {components,missing,confidence,score:missing.length?null:Math.round(Object.keys(components).reduce((s,k)=>s+components[k]*healthWeights[k]/100,0)*10)/10};
}
// Align starting observations to a shared time, never interpolate. Exclude a line if
// its first observation at/after the anchor is too late or has zero players.
export function normalizedLines(lines,range){
 const eligible=lines.filter(l=>l.pts.length>=2);
 if(!eligible.length)return [];
 const anchor=Math.max(...eligible.map(l=>l.pts[0].t)), tolerance=intervals[range];
 return eligible.flatMap(l=>{
  const pts=l.pts.filter(p=>p.t>=anchor),base=pts[0];
  if(!base||base.t-anchor>tolerance||base.players<=0||pts.length<2)return [];
  return [{...l,baseline:base.t,pts:pts.map(p=>({...p,index:100*p.players/base.players}))}];
 });
}
export const discoveryModes={
 all:'All tracked games', gems:'Underrated gems', emerging:'Emerging games', steady:'Steady activity',
 cooling:'Declining giants', studios:'Growing studios', rated:'Highly rated smaller games'
};
export const discoveryRules={
 all:'Current leaderboard plus DevStack rising-chart games (merged by universe ID).',
 gems:'100–10,000 players, at least 85% liked and 24h growth of 10% or more.',
 emerging:'100–50,000 players and 24h growth of 50% or more.',
 steady:'Both 1h and 24h changes are strictly between −10% and +10%. This is a two-window activity filter, not measured historical consistency.',
 cooling:'At least 10,000 players and a 24h decline of 10% or more.',
 studios:'Roblox creator ID and type match at least two leaderboard games each rising 10% or more over 24h. Not a studio-wide growth estimate.',
 rated:'100–10,000 players and at least 90% liked.'
};
export function discoveryRows(games,trends,rising){
 const byId=new Map();
 for(const g of [...(trends||[]),...(rising||[])]) {
  const old=byId.get(g.id)||{};
  byId.set(g.id,{...old,...Object.fromEntries(Object.entries(g).filter(([,v])=>v!=null)),change24h:g.change24h??g.pct??old.change24h});
 }
 for(const g of games||[]){
  const old=byId.get(g.id)||{};
  byId.set(g.id,{...old,...g,change24h:old.change24h,change1h:old.change1h,live:true});
 }
 return [...byId.values()].filter(g=>typeof g.name==='string').map(g=>({...g,momentum:momentum(g.change24h)}));
}
const creator=g=>g.live&&['User','Group'].includes(g.creatorType)&&Number.isSafeInteger(g.creatorId)&&g.creatorId>0?`${g.creatorType}:${g.creatorId}`:null;
// Related suggestions, never counted as qualifying growing studios.
export function individualStudioSignals(rows){
 const qualified=new Set(filterDiscovery(rows,'studios').map(creator));
 return rows.filter(g=>creator(g)&&!qualified.has(creator(g))&&finite(g.change24h)&&g.change24h>=10).sort((a,b)=>b.change24h-a.change24h);
}
export function filterDiscovery(rows,mode){
 const growing=new Map();
 for(const g of rows){const k=creator(g);if(k&&finite(g.change24h)&&g.change24h>=10)growing.set(k,(growing.get(k)||0)+1);}
 return rows.filter(g=>{
  const p=g.playing,r=g.rating,c=g.change24h,h=g.change1h;
  const small=finite(p)&&p>=100&&p<=10000;
  const rated=min=>finite(r)&&r>=min&&r<=100;
  const valid=finite(c)&&c>=-100;
  switch(mode){
   case 'gems':return small&&rated(85)&&valid&&c>=10;
   case 'emerging':return finite(p)&&p>=100&&p<=50000&&valid&&c>=50;
   case 'steady':return valid&&Math.abs(c)<10&&finite(h)&&Math.abs(h)<10;
   case 'cooling':return finite(p)&&p>=10000&&valid&&c<=-10;
   case 'studios':return !!creator(g)&&growing.get(creator(g))>=2&&valid&&c>=10;
   case 'rated':return small&&rated(90);
   default:return true;
  }
 }).sort((a,b)=>mode==='cooling'?(a.change24h-b.change24h):mode==='rated'?(b.rating-a.rating):(b.change24h??-Infinity)-(a.change24h??-Infinity)||((b.playing??-1)-(a.playing??-1)));
}
