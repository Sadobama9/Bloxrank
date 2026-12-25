import {gameScore} from './analytics.js';
import {historyConfidence,healthScore,momentum} from './game-intelligence.js';
// A provider's measured 24h change is preferred; otherwise require strong historical
// coverage before deriving a full-day change. Partial samples never create a breakout.
export function resolvedGrowth(provider,points,now=Date.now()){
 const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=-100;
 const confidence=historyConfidence(points,'24h',now);
 const change24h=valid(provider?.change24h)?provider.change24h:confidence.complete&&valid(confidence.stats?.pct)?confidence.stats.pct:null;
 return {change24h,change1h:valid(provider?.change1h)?provider.change1h:null,source:valid(provider?.change24h)?provider.growthSource==='BloxRank archive · observed 24h comparison'?provider.growthSource:'DevStack growth':change24h!==null?'DevStack recorded history':null,classification:momentum(change24h)};
}
export function intelligence(game,provider,points,now=Date.now()){
 const growth=resolvedGrowth(provider,points,now);
 return {growth,...gameScore(game,growth.change24h),health:healthScore(game,points,now)};
}
