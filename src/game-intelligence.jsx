import {useState} from 'react';
import {useRemote} from './remote.js';
import {momentum,healthScore,healthWeights,discoveryRows,filterDiscovery,discoveryModes,discoveryRules} from '../lib/game-intelligence.js';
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
export default function DiscoveryLab({data,stale,cmp,toggle}){
 const [mode,setMode]=useState('all'),[q,setQ]=useState(''),[genre,setGenre]=useState(''),[min,setMin]=useState('0');
 const trends=useRemote('/api/trends?range=24h'),rising=useRemote('/api/analytics?mode=list&list=rising&range=24h');
 const rows=discoveryRows(data?.games,trends.data?.historyUnavailable?[]:trends.data?.rows,rising.data?.rows);
 const filtered=filterDiscovery(rows,mode).filter(g=>g.name.toLowerCase().includes(q.trim().toLowerCase())&&(!genre||g.genre===genre)&&(!Number(min)||(typeof g.playing==='number'&&g.playing>=Number(min))));
 return <><header className="page-heading"><h1>Discovery Lab</h1><p>Find new opportunities in the tracked Roblox game pool with transparent, data-driven filters.</p></header>
 <div className="lab-presets">{Object.entries(discoveryModes).map(([k,label])=><button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}>{label}</button>)}</div>
 <section className="card"><h3>{discoveryModes[mode]}</h3><p>{discoveryRules[mode]}</p><small>{filtered.length} matches · {rows.length} candidates · {rows.filter(g=>g.momentum!=='Unavailable').length} with 24h momentum</small></section>
 <div className="tools"><input type="search" aria-label="Search discovery results" placeholder="Filter games" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Genre" value={genre} onChange={e=>setGenre(e.target.value)}><option value="">All genres</option>{[...new Set(rows.map(g=>g.genre).filter(Boolean))].sort().map(g=><option key={g}>{g}</option>)}</select><select aria-label="Minimum active players" value={min} onChange={e=>setMin(e.target.value)}>{[0,100,1000,10000].map(v=><option key={v} value={v}>{v?`${n(v)}+ playing`:'Any player count'}</option>)}</select></div>
 {(trends.busy||rising.busy)&&<p role="status">Loading provider charts…</p>}
 {(trends.error||trends.data?.historyUnavailable||rising.error)&&<p className="warn">Some historical sources are unavailable. Results may be incomplete. <button onClick={()=>{trends.retry();rising.retry();}}>Retry charts</button></p>}
 <details><summary>Sources and confidence</summary><p>Roblox leaderboard: {stamp(data?.updatedAt)}{stale?' (stale)':''}. DevStack 24h trend response: {stamp(trends.data?.retrievedAt)}. Rising-chart response: {stamp(rising.data?.retrievedAt)}. These are response timestamps, not necessarily the underlying measurement time. Player counts and ratings use Roblox when present in the leaderboard, otherwise DevStack. Missing attributes are not treated as zero. No global coverage or future performance is implied.</p></details>
 {!filtered.length&&!trends.busy&&!rising.busy&&<p>No qualifying games with the available data.</p>}
 <div className="lab-grid">{filtered.map(g=><article className="card lab-card" key={g.id}><div className="lab-game">{g.icon?<img src={g.icon} alt="" loading="lazy"/>:<span className="img"/>}<div><a href={`#game-${g.id}`}><b>{g.name}</b></a><small>{g.creator||'Unknown creator'}</small></div></div><div className="intel-heading"><Momentum change={g.change24h}/><strong>{percent(g.change24h)}</strong></div><div className="lab-facts"><span>{n(g.playing)} playing</span><span>{g.rating==null?'Rating unavailable':`${n(g.rating)}% liked`}</span></div><small>{g.live?(g.momentum==='Unavailable'?'Roblox snapshot · no measured 24h change':'Roblox + DevStack · 24h change'):'DevStack chart · 24h change'}</small><button disabled={cmp.length>=4&&!cmp.includes(g.id)} aria-pressed={cmp.includes(g.id)} onClick={()=>toggle(g.id)}>{cmp.includes(g.id)?'Remove from comparison':'+ Compare'}</button></article>)}</div>
 <p><a className="section-link" href="#compare">Open comparison ({cmp.length}/4) →</a></p></>
}
