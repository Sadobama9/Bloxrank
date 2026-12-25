// Transparent forecast, price research and evidence-driven answers. Pure functions, no network.
export const DAY=86400000;
export const MODEL='Robust daily log-trend v1';
export const validId=v=>/^\d{1,16}$/.test(String(v))&&Number.isSafeInteger(Number(v))&&Number(v)>0;
export const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export const median=v=>{const a=[...v].sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null};
const quantile=(a,p)=>{const x=[...a].sort((a,b)=>a-b);return x.length?x[Math.floor((x.length-1)*p)]:null};
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const round=x=>Math.round(x*10)/10;
export function dailySeries(points,now=Date.now(),defaultSource='DevStack'){
 const by=new Map();
 for(const p of Array.isArray(points)?points.slice(0,12000):[]){
  if(!positive(p?.players)||!positive(p.t)||p.t>now||p.t<now-35*DAY)continue;
  const src=typeof p.source==='string'&&['DevStack','Roblox public'].includes(p.source)?p.source:p.source==null?defaultSource:null;
  if(!src)continue; const d=Math.floor(p.t/DAY),key=src+':'+d;
  if(!by.has(key)||by.get(key).t<p.t)by.set(key,{t:p.t,day:d,players:p.players,source:src});
 }
 const groups={};for(const p of by.values())(groups[p.source]??=[]).push(p);
 return Object.values(groups).map(a=>a.sort((x,y)=>x.t-y.t));
}
function contiguous(series){
 let start=series.length-1;
 while(start>0&&series[start].day-series[start-1].day===1&&series[start].t-series[start-1].t>=10*3600000&&series[start].t-series[start-1].t<=38*3600000)start--;
 return series.slice(Math.max(start,series.length-28));
}
function model(train,horizon){
 const base=train.at(-1).players,tail=train.slice(-8),changes=[];
 for(let i=1;i<tail.length;i++)changes.push(Math.log1p(tail[i].players)-Math.log1p(tail[i-1].players));
 // Robust slope, shrunk toward persistence and capped for extrapolation.
 const slope=clamp(median(changes)||0,-.30,.30)*.65;
 return {value:Math.max(0,Math.round(Math.expm1(Math.log1p(base)+slope*horizon))),slope};
}
export function forecast(points,horizon=1,now=Date.now(),defaultSource='DevStack'){
 if(![1,3,7].includes(horizon))throw Error('Unsupported horizon');
 const candidates=dailySeries(points,now,defaultSource).map(contiguous).filter(a=>a.length&&now-a.at(-1).t<=2*DAY).sort((a,b)=>b.length-a.length||b.at(-1).t-a.at(-1).t);
 const a=candidates[0]||[],observed=a.at(-1);
 const base={model:MODEL,horizon,source:observed?.source??null,samples:a.length,asOf:observed?.t??null,history:a.map(x=>({t:x.t,players:x.players})),observed:observed?.players??null};
 if(a.length<5)return {...base,status:'insufficient',reason:'Need at least five consecutive, reasonably spaced daily observations from one fresh source.'};
 if(observed.t+horizon*DAY<=now)return {...base,status:'insufficient',reason:'The latest sample is older than this forecast horizon. Choose a longer horizon or wait for a fresh observation.'};
 const errors=[],absolute=[],baseline=[],directions=[];
 for(let i=5;i+horizon-1<a.length;i++){
  const train=a.slice(0,i),actual=a[i+horizon-1].players,prev=train.at(-1).players,pred=model(train,horizon).value;
  errors.push(Math.log1p(actual)-Math.log1p(pred));absolute.push(Math.abs(actual-pred));baseline.push(Math.abs(actual-prev));
  directions.push(Math.sign(pred-prev)===Math.sign(actual-prev)?1:0);
 }
 const avg=x=>x.length?x.reduce((s,v)=>s+v,0)/x.length:null;
 const v=model(a,horizon),persistence=errors.length>=5&&avg(absolute)>=avg(baseline);
 // If the trend fails its chronological validation, use the persistence benchmark.
 const predicted=persistence?observed.players:v.value;
 const change=observed.players>0?round(100*(predicted/observed.players-1)):null;
 const mae=avg(absolute),baselineMae=avg(baseline),validation={samples:errors.length,trendMAE:mae==null?null:round(mae),baselineMAE:baselineMae==null?null:round(baselineMae),trendDirection:errors.length?round(100*avg(directions)):null};
 const bounds=!persistence&&errors.length>=5?[Math.max(0,Math.floor(Math.expm1(Math.log1p(predicted)+quantile(errors,.1)))),Math.max(0,Math.ceil(Math.expm1(Math.log1p(predicted)+quantile(errors,.9))))]:null;
 const confidence=!persistence&&errors.length>=10&&mae<Math.max(1,observed.players*.2)?'Moderate':errors.length>=5?'Limited':'Early';
 // A signal, not a calibrated probability. Avoid classifying zero baselines.
 const signal=change==null?'No percentage baseline':change>=25&&observed.players>=50?'Potential breakout':change>=10?'Rising outlook':change<=-20?'Decline warning':change<=-10?'Cooling outlook':'Stable outlook';
 return {...base,status:'ready',method:persistence?'Persistence benchmark':MODEL,predicted,change,signal,confidence,bounds:bounds?[Math.min(bounds[0],predicted),Math.max(bounds[1],predicted)]:null,target:observed.t+horizon*DAY,validation};
}
export function compareForecasts(rows,horizon=1,now=Date.now()){
 return (rows||[]).filter(g=>validId(g.id)&&typeof g.name==='string').map(g=>({...g,points:undefined,forecast:forecast(g.points,horizon,now)}));
}
export function verifyPrediction(p,points,now=Date.now()){
 if(!p||!positive(p.target)||!positive(p.predicted)||!positive(p.asOf)||!positive(p.observed)||now<p.target)return {status:'pending'};
 if(!['DevStack','Roblox public'].includes(p.source))return {status:'unavailable'};
 const series=dailySeries(points,now).flat().filter(x=>x.source===p.source&&x.t>p.asOf&&Math.abs(x.t-p.target)<=12*3600000).sort((a,b)=>Math.abs(a.t-p.target)-Math.abs(b.t-p.target));
 if(!series.length)return {status:'unavailable'};
 const a=series[0];return {status:'verified',actual:a.players,observedAt:a.t,error:Math.abs(a.players-p.predicted),directionCorrect:Math.sign(a.players-p.observed)===Math.sign(p.predicted-p.observed)};
}
export function priceStats(items){
 const values=(items||[]).map(x=>x.price).filter(positive);
 return {count:items?.length||0,known:values.length,free:values.filter(v=>v===0).length,min:values.length?Math.min(...values):null,median:median(values),max:values.length?Math.max(...values):null};
}
// Observed positive-price quartiles, not inferred optimal prices or revenue.
export function priceBands(items){
 const a=(items||[]).map(x=>x.price).filter(v=>positive(v)&&v>0).sort((x,y)=>x-y);
 const percentile=p=>{if(!a.length)return null;const i=(a.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return Math.round(a[lo]+(a[hi]-a[lo])*(i-lo));};
 return {count:a.length,entry:a.length>=3?percentile(.25):null,typical:percentile(.5),premium:a.length>=3?percentile(.75):null};
}
const label=(v,max=150)=>typeof v==='string'&&v.trim()?v.trim().slice(0,max):null;
const price=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function passRows(data){
 if(!Array.isArray(data?.gamePasses))throw Error('Unexpected game-pass response');
 const seen=new Set();return data.gamePasses.slice(0,50).flatMap(x=>validId(x?.id)&&!seen.has(x.id)&&seen.add(x.id)?[{id:Number(x.id),name:label(x.displayName||x.name)||'Pass '+x.id,price:price(x.price),type:'Pass'}]:[]);
}
export function avatarRows(data){
 if(!Array.isArray(data?.data))throw Error('Unexpected Marketplace response');
 const seen=new Set();const rows=data.data.slice(0,30).flatMap(x=>{
  const type=x?.itemType==='Asset'||x?.itemType===1?'Asset':x?.itemType==='Bundle'||x?.itemType===2?'Bundle':null;
  if(!validId(x?.id)||!type)return [];
  const key=type+':'+Number(x.id);if(seen.has(key))return [];seen.add(key);
  const listing=x.priceStatus==='Free'?0:['OffSale','NoResellers'].includes(x.priceStatus)?null:price(x.price);
  const resale=price(x.lowestPrice);
  const p=listing??(resale>0?resale:null);
  return [{id:Number(x.id),type,name:label(x.name)||'Item '+x.id,price:p,priceKind:listing!=null?'Listing':p!=null?'Resale asking price':null,creator:label(x.creatorName),favorites:price(x.favoriteCount),hasResellers:x.hasResellers===true}];
 });
 if(data.data.length&&!rows.length)throw Error('Marketplace item format changed');
 return rows;
}
export function priceChanges(previous,current){
 if(!previous?.items||!current?.items||previous.key!==current.key||!(current.at>previous.at))return [];
 const by=new Map(previous.items.map(x=>[x.type+':'+x.id,x]));
 return current.items.flatMap(x=>{const old=by.get(x.type+':'+x.id);return old&&old.priceKind===x.priceKind&&positive(old.price)&&positive(x.price)&&x.price!==old.price?[{...x,before:old.price,delta:x.price-old.price}]:[];}).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
}
export function marketMetrics(rows){
 const groups=new Map();
 for(const g of rows||[]){if(!positive(g.playing)||!g.genre||g.genre==='Unknown')continue;const a=groups.get(g.genre)||[];a.push(g);groups.set(g.genre,a);}
 return [...groups].map(([genre,items])=>{
  const players=items.reduce((s,g)=>s+g.playing,0),top=players?100*Math.max(...items.map(g=>g.playing))/players:null;
  const ready=items.filter(x=>x.forecast?.status==='ready'&&x.forecast.change!=null),rising=ready.filter(x=>x.forecast.change>=10).length;
  return {genre,games:items.length,players,median:median(items.map(g=>g.playing)),top:top==null?null:round(top),forecastCoverage:ready.length,rising,leaders:[...items].sort((a,b)=>b.playing-a.playing).slice(0,3).map(({id,name,playing})=>({id,name,playing})),opportunity:items.length>=3&&ready.length>=3&&ready.length>=items.length*.5&&top!=null?Math.round(.4*clamp(Math.log10(1+players/items.length)*20,0,100)+.35*100*rising/ready.length+.25*(100-top)):null};
 }).sort((a,b)=>(b.opportunity??-1)-(a.opportunity??-1)||b.players-a.players);
}
export function intent(question){
 const q=String(question).toLowerCase();
 return /pass(es)?\b|robux|monetiz|pricing|pric(e|es|ing)|avatar|marketplace/.test(q)?'economy':/genre|opportunit|market gap|competition|niche/.test(q)?'market':/declin|fall|losing|drop|cooling/.test(q)?'decline':/compare|benchmark|competitor/.test(q)?'compare':/forecast|predict|breakout|grow|rise|rising|trend|next week/.test(q)?'forecast':'overview';
}
const fmt=n=>positive(n)?Math.round(n).toLocaleString('en-US'):'unavailable';
export function evidenceAnswer(question,evidence){
 const mode=intent(question),games=evidence.games||[],market=evidence.genres||[],economy=evidence.economy||[];
 const refs=[],lines=[];
 if(mode==='economy'){
  if(!economy.length)return {answer:'Select an experience to research its public game-pass prices, or open Economy for avatar Marketplace research. I cannot infer revenue or sales from prices alone.',references:[]};
  for(const g of economy){lines.push(g.name+': '+g.stats.known+' listed prices from '+g.stats.count+' returned passes; median '+fmt(g.stats.median)+' Robux.');refs.push(g.ref);}
  lines.push('Compare the sampled median and price tiers before setting your own price. Pass prices do not reveal sales, earnings, or purchase conversion.');
 }else if(mode==='market'){
  const x=market.filter(x=>x.opportunity!==null).slice(0,4);
  if(!x.length)lines.push('Not enough comparable genre histories to rank market opportunities. Use the market snapshot to inspect measured demand and competition.');
  for(const g of x)lines.push(g.genre+': relative opportunity score '+g.opportunity+'/100, '+g.games+' sampled games and '+g.rising+' rising outlooks out of '+g.forecastCoverage+' with forecasts.');
  lines.push('This is a sampled competition indicator, not a Roblox-wide market gap.');refs.push('market');
 }else{
  const ordered=mode==='decline'?[...games].sort((a,b)=>(a.forecast?.change??Infinity)-(b.forecast?.change??Infinity)):mode==='forecast'?[...games].sort((a,b)=>(b.forecast?.change??-Infinity)-(a.forecast?.change??-Infinity)):games;
  for(const g of ordered.slice(0,6)){
   const f=g.forecast;refs.push(g.ref);
   lines.push(g.name+': '+fmt(g.playing)+' last recorded players. '+(f?.status==='ready'?f.horizon+'-day outlook '+fmt(f.predicted)+' players ('+(f.change==null?'no percentage baseline':(f.change>0?'+':'')+f.change+'%')+'), '+f.signal+', '+f.confidence.toLowerCase()+' evidence.':'Not enough fresh daily observations for a forecast.'));
  }
  if(!games.length)lines.push('No verified game records were returned. Select an experience or wait for the archive to collect more observations.');
  if(mode==='decline')lines.push('Review update timing, retention metrics if you own the game, and competitor activity. Player counts alone do not identify why users left.');
  else if(mode==='compare')lines.push('Compare like-for-like source timestamps and measured growth. For direct four-game comparisons use Compare.');
  else lines.push('Growth estimates are scenarios based on recorded observations, not guarantees. Select individual games for the validation report.');
 }
 return {answer:lines.join('\n\n'),references:[...new Set(refs)]};
}
