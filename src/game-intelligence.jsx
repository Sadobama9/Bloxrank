import {useState} from 'react';
import {useRobloxIntelligence,SearchIntelControls,SearchIntelPager} from './search-intelligence.jsx';
import {useRemote} from './remote.js';
import {momentum,healthScore,healthWeights,discoveryRows,filterDiscovery,individualStudioSignals,discoveryModes,discoveryRules} from '../lib/game-intelligence.js';
const n=v=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en',{maximumFractionDigits:1}):'Unavailable';
export const percent=v=>typeof v==='number'&&Number.isFinite(v)?`${v>0?'+':''}${n(v)}%`:'Unavailable';
export const stamp=v=>v!=null&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleString():'Unavailable';
export function Momentum({change}){const label=momentum(change);return <span className={`momentum-pill ${['Breakout','Rising'].includes(label)?'positive':['Cooling down','Falling'].includes(label)?'negative':''}`}>{label}</span>}
export function Confidence({confidence,range,source='DevStack',retrievedAt}){return <div className="confidence"><strong>{confidence.label}</strong><small>{source} · {range} · {n(confidence.coverage)}% sample coverage</small><small>Latest observation: {stamp(confidence.latest)} · Response assembled: {stamp(retrievedAt)}</small></div>}
export function HealthCard({game,points,loading,error,retry,retrievedAt}){
 const result=healthScore(game,points);
 return <section className="card health-card"><div className="intel-heading"><div><h3>Game Health Score</h3><small>24-hour historical performance · v1</small></div><strong className="scorebig">{loading?'…':result.score===null?'—':result.score.toFixed(1)}<small> / 100</small></strong></div>
 {error&&<p className="warn">History unavailable: {error} {retry&&<button onClick={retry}>Retry history</button>}</p>}
 {!loading&&result.score===null&&<p>Not scored. Missing or insufficient: {result.missing.join(', ')}.</p>}
 {Object.entries(result.components).map(([k,v])=><div className="scoremetric" key={k}><div><span>{k} · {healthWeights[k]}%</span><b>{n(v)}</b></div><div className="scoretrack"><i style={{width:`${v??0}%`}}/></div></div>)}
 <Confidence confidence={result.confidence} range="24h" retrievedAt={retrievedAt}/>
 <details><summary>How the health score is calculated</summary><p>Momentum = 50 + half the first-to-last observed player percentage change. Consistency = 100 minus relative variation (standard deviation / average × 100). Both require at least 75% of 15-minute sample buckets and observations within 30 minutes of both ends of the day. Approval = official Roblox like ratio; favorite intensity = favorites / lifetime visits × 10,000. Every component is capped to 0–100. All four are required. This is a heuristic, not retention or a prediction. Metadata is from Roblox and may have a different update time from history.</p></details></section>
}
function LabGameCard({g,cmp,toggle}){return <article className="card lab-card"><div className="lab-game">{g.icon?<img src={g.icon} alt="" loading="lazy"/>:<span className="img"/>}<div><a href={`#game-${g.id}=analytics`}><b>{g.name}</b></a><small>{g.creator||'Unknown creator'}</small></div></div><div className="intel-heading"><Momentum change={g.change24h}/><strong>{percent(g.change24h)}</strong></div><div className="lab-facts"><span>{n(g.playing)} playing</span><span>{g.rating==null?'Rating unavailable':`${n(g.rating)}% liked`}</span></div><small>{g.score!=null?`BloxRank Score ${g.score.toFixed(1)} / 100 · `:''}{g.momentum==='Unavailable'?'No measured 24h change':'24h measured growth'}</small><button disabled={cmp.length>=4&&!cmp.includes(g.id)} aria-pressed={cmp.includes(g.id)} onClick={()=>toggle(g.id)}>{cmp.includes(g.id)?'Remove from comparison':'+ Compare'}</button></article>;}
export default function DiscoveryLab({data,stale,cmp,toggle}){
 const [scope,setScope]=useState('charts'),searching=scope==='roblox',search=useRobloxIntelligence(searching);
 const [mode,setMode]=useState('all'),[q,setQ]=useState(''),[genre,setGenre]=useState(''),[min,setMin]=useState('0');
 const trends=useRemote(searching?null:'/api/trends?range=24h'),rising=useRemote(searching?null:'/api/analytics?mode=list&list=rising&range=24h');
 const rows=searching?search.rows.map(g=>({...g,live:g.verifiedMetadata===true,momentum:momentum(g.change24h)})):discoveryRows(data?.games,trends.data?.historyUnavailable?[]:trends.data?.rows,rising.data?.rows);
 const qualifying=filterDiscovery(rows,mode);
 const filtered=qualifying.filter(g=>g.name.toLowerCase().includes(q.trim().toLowerCase())&&(!genre||g.genre===genre)&&(!Number(min)||(typeof g.playing==='number'&&g.playing>=Number(min))));
 const loading=searching?search.results.busy||search.scan.busy:trends.busy||rising.busy;
 const partial=searching?false:!!(trends.error||trends.data?.historyUnavailable||rising.error);
 const hasFilters=!!(q.trim()||genre||Number(min));
 const related=mode==='studios'&&!loading&&!qualifying.length&&!hasFilters?individualStudioSignals(rows).slice(0,6):[];
 const clearFilters=()=>{setQ('');setGenre('');setMin('0');};
 const browseAll=()=>{clearFilters();setMode('all');};
 const retry=()=>{trends.retry();rising.retry();};
 const emptyTitle=searching&&!search.query?'Search Roblox games':qualifying.length&&hasFilters?'No games match your filters':!rows.length?'Game data unavailable':mode==='studios'?'No qualifying growing studios':'No games in this category';
 return <div className="lab-page"><header className="page-heading"><h1>Discovery Lab</h1><p>Discover games by growth, activity and ratings.</p></header>
 <section className="card lab-controls" aria-label="Discovery filters">
 <label className="lab-field lab-scope"><span>Data scope</span><select aria-label="Discovery data scope" value={scope} onChange={e=>{setScope(e.target.value);clearFilters();}}><option value="charts">Tracked charts</option><option value="roblox">Roblox search</option></select></label>
  <label className="lab-field lab-category"><span>Category</span><select value={mode} onChange={e=>setMode(e.target.value)}>{Object.entries(discoveryModes).map(([k,label])=><option key={k} value={k}>{k==='all'&&searching?'All search results':k==='rated'?'Highly rated small games':label}</option>)}</select></label>
  <label className="lab-field lab-search"><span>Search games</span><input type="search" placeholder="Game name" value={q} onChange={e=>setQ(e.target.value)}/></label>
  <label className="lab-field"><span>Genre</span><select value={genre} onChange={e=>setGenre(e.target.value)}><option value="">All genres</option>{[...new Set(rows.map(g=>g.genre).filter(Boolean))].sort().map(g=><option key={g}>{g}</option>)}</select></label>
  <label className="lab-field"><span>Min. players</span><select value={min} onChange={e=>setMin(e.target.value)}>{[0,100,1000,10000].map(v=><option key={v} value={v}>{v?`${n(v)}+`:'Any'}</option>)}</select></label>
  {hasFilters&&<button className="lab-reset" onClick={clearFilters}>Clear filters</button>}
 </section>
 {searching&&<SearchIntelControls s={search}/>}<div className="lab-results-bar"><div role="status"><strong>{loading&&!rows.length?'Loading…':`${filtered.length} ${filtered.length===1?'game':'games'}`}</strong><small>{rows.length} {searching?'search results':'tracked'} · {rows.filter(g=>g.momentum!=='Unavailable').length} with 24h data</small></div><a className="lab-compare-link" href="#compare">Compare ({cmp.length}/4)</a></div>
 <details className="lab-method"><summary>Filter rules &amp; data sources</summary><p><b>{discoveryModes[mode]}:</b> {searching&&mode==='studios'?'At least two games in this search page with verified matching creator IDs/types and +10% 24h growth.':searching&&mode==='all'?'Public Roblox search page.':discoveryRules[mode]}</p><p>{searching?'This evaluates only the current search page. Missing historical data is not treated as zero.':<>Roblox leaderboard: {stamp(data?.updatedAt)}{stale?' (stale)':''}. DevStack 24h trend response: {stamp(trends.data?.retrievedAt)}. Rising-chart response: {stamp(rising.data?.retrievedAt)}. These are response timestamps, not necessarily the underlying measurement time. Player counts and ratings use Roblox when present in the leaderboard, otherwise DevStack. Missing attributes are not treated as zero. No global coverage or future performance is implied.</>}</p></details>
 {loading&&<p className="lab-loading" role="status">Loading provider charts…</p>}
 {partial&&<div className="warn lab-warning">Some historical sources are unavailable. Results may be incomplete. <button onClick={retry}>Retry charts</button></div>}
 {!filtered.length&&!loading&&<section className="card lab-empty"><h3>{emptyTitle}</h3><p>{searching&&!search.query?'Enter a game name or ID to evaluate games outside the charts.':qualifying.length&&hasFilters?'Try clearing the search, genre or player-count filters.':!rows.length?'The current data sources returned no usable games. Try again shortly.':mode==='studios'?'At least two games from the same creator must grow 10% or more. None qualify in this result pool.':'No games in this result pool meet the criteria. Try a different category.'}</p><div className="lab-empty-actions">{hasFilters&&<button onClick={clearFilters}>Clear filters</button>}{!rows.length&&!searching&&<button onClick={retry}>Retry charts</button>}{(mode!=='all'||hasFilters)&&<button className="lab-primary" onClick={browseAll}>{searching?'Show all results':'Browse all games'}</button>}{mode==='studios'&&<a className="lab-alt" href="#trending">View trending games</a>}</div></section>}
 {filtered.length>0&&<div className="lab-grid">{filtered.map(g=><LabGameCard key={g.id} g={g} cmp={cmp} toggle={toggle}/>)}</div>}
 {related.length>0&&<section className="lab-related"><h2>Individual rising games</h2><p>One rising game per creator. These are suggestions, not qualifying studios.</p><div className="lab-grid">{related.map(g=><LabGameCard key={g.id} g={g} cmp={cmp} toggle={toggle}/>)}</div></section>}
 {searching&&<SearchIntelPager s={search}/>}</div>
}
