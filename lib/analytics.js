const isNum = n => typeof n === 'number' && Number.isFinite(n);
const nonneg = n => isNum(n) && n >= 0;
const clamp = n => Math.max(0, Math.min(100, n));
export const scoreWeights = {Popularity:40, Momentum:25, Approval:20, 'Favorite intensity':15};
// Fixed benchmarks, not percentiles. Missing inputs never count as zero.
export function gameScore(g, change24h) {
  const components = {
    Popularity: nonneg(g?.playing) ? clamp(100*Math.log10(1+g.playing)/6) : null,
    Momentum: isNum(change24h)&&change24h>=-100 ? clamp(50+change24h/2) : null,
    Approval: nonneg(g?.rating)&&g.rating<=100 ? g.rating : null,
    'Favorite intensity': nonneg(g?.favorites)&&nonneg(g?.visits)&&g.visits>0 ? clamp(10000*g.favorites/g.visits) : null,
  };
  const missing = Object.keys(components).filter(k=>components[k]===null);
  const score = missing.length ? null : Math.round(Object.entries(components).reduce((s,[k,v])=>s+v*scoreWeights[k]/100,0)*10)/10;
  return {score,components,missing};
}
export function rankGames(games, trends) {
  const byId=new Map((trends||[]).map(g=>[Number(g.id),g.pct]));
  return games.map(g=>({...g,...gameScore(g,byId.get(Number(g.id)))})).filter(g=>g.score!==null).sort((a,b)=>b.score-a.score||b.playing-a.playing||a.id-b.id);
}
export const intervals={'24h':900000,'7d':3600000,'30d':14400000};
export function summarizeHistory(points,range,now=Date.now()) {
  const step=intervals[range], days={'24h':1,'7d':7,'30d':30}[range];
  if(!step)return null;
  const pts=[...new Map(points.filter(p=>isNum(p.t)&&p.t>=now-days*86400000&&p.t<=now&&nonneg(p.players)).map(p=>[p.t,p])).values()].sort((a,b)=>a.t-b.t);
  if(!pts.length)return null;
  const values=pts.map(p=>p.players),mean=values.reduce((a,b)=>a+b,0)/values.length;
  const first=pts[0],last=pts.at(-1), change=pts.length>1?last.players-first.players:null;
  const buckets=new Set(pts.map(p=>Math.floor((now-p.t)/step))).size;
  return {pts,peak:Math.max(...pts.map(p=>nonneg(p.peak)?Math.max(p.peak,p.players):p.players)),low:Math.min(...values),mean,change,pct:change!==null&&first.players>0?100*change/first.players:null,coverage:Math.min(100,100*buckets/(days*86400000/step)),cv:pts.length>1&&mean>0?100*Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/values.length)/mean:null};
}
export const engagementFields=['avgPlayers','peak','visitsPerDay','favoritesPerDay','favPer1k','sessionMin','hoursPerDay'];
export function normalizeEngagement(body,id){
  const root=body?.data??body;
  const source=Array.isArray(root)?root:root?.games??root?.rows??root?.results??root?.items??(root?.game?[root.game]:[]);
  const rows=Array.isArray(source)?source:Object.entries(source||{}).map(([key,v])=>({...v,universeId:v?.universeId??key}));
  const row=rows.find(r=>Number(r?.universeId??r?.id??r?.game?.universeId??r?.game?.id)===Number(id));
  if(!row)return null;
  const stats=row.stats??row.metrics??row;
  const days=stats.fullDays??row.fullDays??root?.fullDays??body?.fullDays;
  if(!Number.isInteger(days)||days<1||days>7)return null;
  const metrics=Object.fromEntries(engagementFields.map(k=>[k,nonneg(stats[k])?stats[k]:null]));
  return Object.values(metrics).some(v=>v!==null)?{fullDays:days,...metrics}:null;
}
