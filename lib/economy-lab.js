// BloxRank V5.6.0: deterministic single-currency progression model.
// User-authored assumptions only, no external APIs or prediction of real players.
export const MODEL_VERSION=1;
export const FIELDS=[
 {key:'wallet',label:'Starting currency',unit:'units',min:0,max:1e9,step:1},
 {key:'reward',label:'Reward per action',unit:'units',min:0,max:1e7,step:0.1},
 {key:'actions',label:'Actions per active minute',unit:'actions/min',min:0,max:600,step:0.1},
 {key:'passive',label:'Other income per minute',unit:'units/min',min:0,max:1e9,step:0.1},
 {key:'fixedSink',label:'Fixed recurring spend',unit:'units/min',min:0,max:1e9,step:0.1},
 {key:'sinkPct',label:'Share of earnings spent',unit:'%',min:0,max:100,step:0.1},
 {key:'firstCost',label:'First upgrade price',unit:'units',min:1,max:1e9,step:1},
 {key:'costGrowth',label:'Price multiplier per upgrade',unit:'×',min:1,max:3,step:0.01},
 {key:'earnGrowth',label:'Income multiplier per upgrade',unit:'×',min:1,max:3,step:0.01},
 {key:'minutesDay',label:'Active minutes per day',unit:'min/day',min:1,max:1440,step:1}
];
export const SHARED_FIELDS=[
 {key:'goal',label:'Target upgrades',unit:'upgrades',min:1,max:40,step:1,integer:true},
 {key:'days',label:'Comparison horizon',unit:'play days',min:1,max:90,step:1,integer:true},
 {key:'targetWait',label:'Max desired wait per upgrade',unit:'active min',min:0.1,max:10080,step:0.1}
];
const base={wallet:0,reward:10,actions:6,passive:0,fixedSink:5,sinkPct:10,firstCost:250,costGrowth:1.65,earnGrowth:1.3,minutesDay:30};
export function exampleDraft(preset='simulator'){
 const p=preset==='idle'?{...base,reward:1,actions:5,passive:12,firstCost:150,costGrowth:1.75,earnGrowth:1.45,fixedSink:0}:preset==='rpg'?{...base,reward:45,actions:1.5,passive:0,firstCost:400,costGrowth:1.45,earnGrowth:1.15,fixedSink:8,sinkPct:15}:base;
 return {version:MODEL_VERSION,name:preset==='idle'?'Idle game':preset==='rpg'?'Quest RPG':'Simulator',shared:{goal:12,days:7,targetWait:15},a:{...p},b:{...p,costGrowth:Math.max(1,Math.round((p.costGrowth-.15)*100)/100)}};
}
function numbers(source,fields){const values={},errors={};for(const f of fields){const raw=source?.[f.key],n=(typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''&&/^[+\-]?(?:\d+\.?\d*|\.\d+)(?:e[+\-]?\d+)?$/i.test(raw.trim()))?Number(raw):NaN;if(!Number.isFinite(n)||n<f.min||n>f.max||f.integer&&!Number.isInteger(n)){errors[f.key]=f.label+' must be '+(f.integer?'a whole number ':'')+'between '+f.min+' and '+f.max+'.';}else values[f.key]=n;}return {values,errors};}
export function validateDraft(draft){
 const s=numbers(draft?.shared,SHARED_FIELDS),a=numbers(draft?.a,FIELDS),b=numbers(draft?.b,FIELDS);
 const errors={shared:s.errors,a:a.errors,b:b.errors};
 const valid=Object.values(errors).every(x=>Object.keys(x).length===0);
 return {valid,errors,model:valid?{version:MODEL_VERSION,name:typeof draft.name==='string'?draft.name.trim().slice(0,80)||'Untitled scenario':'Untitled scenario',shared:s.values,a:a.values,b:b.values}:null};
}
export function importDraft(text){
 if(typeof text!=='string'||text.length>40000)throw Error('Choose an Economy Lab JSON file up to 40 KB.');
 let d;try{d=JSON.parse(text)}catch{throw Error('Invalid JSON file.');}
 if(!d||Array.isArray(d)||d.version!==MODEL_VERSION)throw Error('Unsupported Economy Lab file version.');
 const v=validateDraft(d);if(!v.valid)throw Error('The imported model contains missing or out-of-range assumptions.');
 return v.model;
}
// Order: continuous earn and recurring spend during active play; buy the next
// sequential upgrade immediately when the wallet can afford it. No offline
// rewards. Negative net flow cannot create debt; recurring spend is reduced.
export function simulate(s,shared){
 const t=numbers(s,FIELDS),u=numbers(shared,SHARED_FIELDS);
 if(Object.keys(t.errors).length||Object.keys(u.errors).length)throw Error('Invalid simulation assumptions');
 s=t.values;shared=u.values;
 const horizon=s.minutesDay*shared.days,initial=s.wallet,rows=[];
 let wallet=initial,time=0,earned=0,recurring=0,unfunded=0,upgradeSpend=0,level=0,biggestWait=0,blocked=null;
 const rate=l=>(s.reward*s.actions+s.passive)*s.earnGrowth**l;
 const flow=l=>{const income=rate(l),spend=s.fixedSink+income*s.sinkPct/100;return {income,spend,net:income-spend};};
 const advance=(duration,l)=>{const {income,spend}=flow(l),inflow=income*duration,demand=spend*duration;const paid=Math.min(demand,wallet+inflow);earned+=inflow;recurring+=paid;unfunded+=Math.max(0,demand-paid);wallet=Math.max(0,wallet+inflow-paid);time+=duration;};
 for(let i=0;i<shared.goal;i++){
  const cost=Math.round(s.firstCost*s.costGrowth**i),{income,spend,net}=flow(i);
  const wait=wallet>=cost?0:net>0?(cost-wallet)/net:Infinity;
  const available=Math.max(0,horizon-time);
  // If available cash covers a purchase, it happens even at time zero or at horizon.
  if(!Number.isFinite(wait)||wait>available){
   blocked={upgrade:i+1,reason:!Number.isFinite(wait)?'Non-positive net income':'Beyond comparison horizon',estimatedWait:Number.isFinite(wait)?wait:null,cost};
   break;
  }
  advance(wait,i);
  // Round-off at the threshold only; clamp a sub-ulp residual.
  wallet=Math.max(0,wallet-cost);upgradeSpend+=cost;level++;biggestWait=Math.max(biggestWait,wait);
  const next=flow(i+1).net,delta=next-net;
  rows.push({upgrade:level,cost,wait,totalMinutes:time,playDays:time/s.minutesDay,wallet,income,recurringRate:spend,net,paybackMinutes:delta>0?cost/delta:null,overTarget:wait>shared.targetWait});
 }
 const goalMinutes=level===shared.goal?time:null;
 advance(Math.max(0,horizon-time),level);
 return {horizon,level,goalMinutes,goalDays:goalMinutes===null?null:goalMinutes/s.minutesDay,firstMinutes:rows[0]?.totalMinutes??null,startingWallet:initial,endingWallet:wallet,earned,recurring,unfunded,upgradeSpend,biggestWait:rows.length?biggestWait:null,overTarget:rows.filter(x=>x.overTarget).length,finalNet:flow(level).net,blocked,rows};
}
export function compareDraft(draft){const v=validateDraft(draft);if(!v.valid)return {...v,a:null,b:null};return {...v,a:simulate(v.model.a,v.model.shared),b:simulate(v.model.b,v.model.shared)};}
export function resultsCSV(draft){
 const result=compareDraft(draft);if(!result.valid)throw Error('Fix assumptions before exporting.');
 const {model,a,b}=result;
 // Only constant labels and validated numbers are emitted, avoiding formula injection.
 const n=x=>x==null?'':String(x);
 const lines=['scenario,upgrade,cost,wait_active_minutes,cumulative_active_minutes,play_day_equivalent,wallet_after_purchase,income_per_minute,recurring_demand_per_minute,net_rate,payback_active_minutes,over_target'];
 for(const [label,r] of [['baseline',a],['candidate',b]])for(const x of r.rows)lines.push([label,x.upgrade,x.cost,x.wait,x.totalMinutes,x.playDays,x.wallet,x.income,x.recurringRate,x.net,x.paybackMinutes,x.overTarget].map(n).join(','));
 lines.push('','scenario,goal,completed,horizon_active_minutes,goal_active_minutes,goal_play_days,earned,paid_recurring,unfunded_recurring,upgrade_spend,ending_wallet');
 for(const [label,r] of [['baseline',a],['candidate',b]])lines.push([label,model.shared.goal,r.level,r.horizon,r.goalMinutes,r.goalDays,r.earned,r.recurring,r.unfunded,r.upgradeSpend,r.endingWallet].map(n).join(','));
 return lines.join('\r\n')+'\r\n';
}
