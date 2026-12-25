import {useState,useEffect} from 'react';
import {get,useRemote} from './remote.js';
import {validId} from './intelligence.js';
import {gameScore} from '../lib/analytics.js';
import {momentum} from '../lib/game-intelligence.js';
// One bounded batch per page. Metadata from a failed request does not replace a valid
// search result or turn an unknown number into zero.
export function useScan(games){
 const ids=[...new Set((games||[]).map(g=>g.id).filter(validId).map(Number))].slice(0,50).sort((a,b)=>a-b);
 const state=useRemote(ids.length?'/api/analytics?mode=scan&ids='+ids.join(','):null);
 const byId=new Map((state.data?.rows||[]).map(g=>[g.id,g]));
 const rows=(games||[]).map(g=>{
  const d=byId.get(Number(g.id));if(!d)return g;
  if(d.game&&g.placeId&&d.game.placeId!==g.placeId)return g;
  const merged={...g,...Object.fromEntries(Object.entries(d.game||{}).filter(([,v])=>v!=null)),icon:g.icon||d.game?.icon};
  const change24h=Number.isFinite(d.change24h)?d.change24h:Number.isFinite(g.change24h)?g.change24h:null;
  return {...merged,change24h,change1h:d.change1h??g.change1h,score:Number.isFinite(d.score)?d.score:gameScore(merged,change24h).score,momentum:momentum(change24h),missing:Number.isFinite(d.score)?d.missing:gameScore(merged,change24h).missing,growthSource:d.growthSource,archiveWindow:d.archiveWindow,verifiedMetadata:d.verifiedMetadata===true||d.verifiedMetadata==null&&!!d.game&&!d.game.fallback};
 });
 return {...state,rows};
}
export function useRobloxIntelligence(enabled,view='all'){
 const [text,setText]=useState(''),[query,setQuery]=useState(''),[cursor,setCursor]=useState(''),[message,setMessage]=useState(''),[page,setPage]=useState(1);
 useEffect(()=>{setPage(1);},[view]);
 const direct=query.match(/^universe:\s*(\d+)$/i),place=query.match(/^(?:https?:\/\/(?:www\.)?roblox\.com\/games\/)?(\d+)(?:\/[^?#]*)?(?:[?#].*)?$/i);
 const url=enabled&&query?(direct?'/api/catalog?id='+direct[1]:place?'/api/catalog?place='+place[1]:'/api/catalog?mode=expanded&search='+encodeURIComponent(query)+(cursor?'&cursor='+encodeURIComponent(cursor):'')):null;
 const results=useRemote(url),browse=useRemote(enabled&&!query?'/api/analytics?mode=explore&view='+view+'&page='+page:null),scan=useScan(enabled&&query?(results.data?.game?[results.data.game]:results.data?.games||[]):[]);
 const submit=e=>{e.preventDefault();const q=text.trim();if(!q||q.length>80&&!/^https?:\/\//i.test(q)){setMessage('Enter a game name or Roblox game ID.');return;}setMessage('');setCursor('');if(q===query&&!cursor)results.retry();else setQuery(q);};
 const clear=()=>{setText('');setQuery('');setCursor('');setPage(1);setMessage('');};
 return {text,setText,query,cursor,setCursor,submit,message,results:query?results:browse,scan,rows:query?scan.rows:browse.data?.games||[],browse,page,setPage,clear,enabled};
}
export function SearchIntelControls({s}){
 return <div className="card intel-search"><form onSubmit={s.submit}><label><span>Find Roblox games</span><input type="search" aria-label="Find Roblox games" placeholder="Game name, ID or URL" value={s.text} onChange={e=>s.setText(e.target.value)}/></label><button className="surprise" type="submit">Search</button></form>{s.query&&<button onClick={s.clear}>Clear search · browse indexed games</button>}{s.message&&<small role="alert">{s.message}</small>}{s.results.data?.notice&&<small>{s.results.data.notice}</small>}{s.results.error&&<div className="compact-notice">{s.results.error} <button onClick={s.results.retry}>Retry search</button></div>}{(s.results.busy||s.scan.busy)&&<small role="status">{s.results.busy?(s.query?'Searching game sources…':'Loading verified chart and archive games…'):'Checking scores and growth…'}</small>}{s.scan.error&&<div className="compact-notice">Intelligence request failed. <button onClick={s.scan.retry}>Retry</button></div>}{s.scan.data?.partial&&<small>Some sources are unavailable. Missing values remain unscored.</small>}{s.query&&s.results.data&&<small>{s.rows.length} results on this page · not a global ranking</small>}{!s.query&&s.browse.data&&<small>{s.browse.data.archiveCount||0} archive games · {s.browse.data.chartCount||0} provider chart candidates · {s.browse.data.archiveCoverage||0} available in the archive. Browse or search by name, place ID or URL.</small>}{!s.query&&s.browse.data?.partial&&<small>Some data sources were unavailable. Only measured values are shown.</small>}</div>;
}
export function SearchIntelPager({s}){return <div className="actions intel-pagination">{!s.query&&s.page>1&&<button onClick={()=>s.setPage(p=>p-1)}>Previous archive page</button>}{!s.query&&s.browse.data?.nextPage&&<button onClick={()=>s.setPage(s.browse.data.nextPage)}>Next archive page →</button>}{s.cursor&&<button onClick={()=>s.setCursor('')}>First page</button>}{s.results.data?.nextCursor&&<button onClick={()=>s.setCursor(s.results.data.nextCursor)}>Next results →</button>}</div>;}
