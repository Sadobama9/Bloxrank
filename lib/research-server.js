import {archiveRPC,archiveConfig} from './archive-db.js';
import {cached} from './providers.js';
import {avatars} from './v5-server.js';
import {marketResearch,dailyBrief,avatarResearch} from './research.js';
export async function researchMarket(query='',genre='',c=archiveConfig()){
 if(!c)throw Error('Archive database not configured');
 const raw=await cached('br55-market:'+c.url+':'+JSON.stringify([query,genre]),120000,()=>archiveRPC(c,'br55_market',{p_query:query,p_genre:genre}));
 return {...marketResearch(raw),genreOptions:raw.genreOptions||[]};
}
export async function researchFeed(kind,c=archiveConfig()){
 if(!c)throw Error('Archive database not configured');
 const d=await cached('br55-feed:'+c.url+':'+kind,60000,()=>archiveRPC(c,'br55_daily_feed',{p_op:'read',p_kind:kind}));
 return kind==='avatar'?avatarResearch(d.snapshots):{snapshots:d.snapshots||[],scope:'One archive research brief per successful collector day; UTC dates.'};
}
export async function collectResearch(c,{deadline=Date.now()+25000}={}){
 // Two bounded independent tasks, at most one additional public Roblox request.
 // No retries, no AI, no work after the normal Vercel time budget.
 if(Date.now()+16000>deadline)return {brief:'deferred',avatar:'deferred'};
 let due;try{due=await archiveRPC(c,'br55_daily_feed',{p_op:'claim',p_kind:'all'});}catch{return {brief:'unavailable',avatar:'unavailable'};}
 const budget=()=>deadline-Date.now();
 const brief=async()=>{
  if(!due.brief)return 'not due or cooling down';
  if(budget()<11000)return 'deferred';
  try{
   const m=marketResearch(await archiveRPC(c,'br55_market',{p_query:'',p_genre:''}));
   if(!m.observed)return 'no comparable sample';
   if(budget()<5500)return 'deferred';
   await archiveRPC(c,'br55_daily_feed',{p_op:'record',p_kind:'brief',p_value:dailyBrief(m)});
   return 'stored';
  }catch{return 'unavailable';}
 };
 const avatar=async()=>{
  if(!due.avatar)return 'not due or cooling down';
  if(budget()<11000)return 'deferred';
  try{
   const a=await avatars('all','sales',3,'','',{fresh:true});
   if(!a.items.length)return 'no results';
   if(budget()<5500)return 'deferred';
   await archiveRPC(c,'br55_daily_feed',{p_op:'record',p_kind:'avatar',p_value:{key:a.key,items:a.items,retrievedAt:a.retrievedAt}});
   return 'stored';
  }catch(e){return e.status===429?'rate limited':'unavailable';}
 };
 const [b,a]=await Promise.all([brief(),avatar()]);
 return {brief:b,avatar:a};
}
