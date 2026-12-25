import {useState} from 'react';
import {useRemote} from './remote.js';
import {Chart} from './pages.jsx';
const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
const stamp=v=>v&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleString():'Not yet';
export function ArchiveDashboard({compact=false}){
 const s=useRemote('/api/archive?mode=status'),d=s.data,j=d?.job||{};
 return <section className="card archive-dashboard"><div className="intel-heading"><h3>Game archive</h3>{!compact&&<a className="section-link" href="#games=archive">Browse archive →</a>}</div>
 {s.busy&&<small role="status">Checking archive…</small>}
 {s.error&&<div className="compact-notice">{s.error} <button onClick={s.retry}>Retry</button></div>}
 {d&&!d.configured&&<p>Archive not connected yet. Live search and existing analytics still work.</p>}
 {d?.configured&&<><div className="archive-stat-grid">
  {[[d.games,'Indexed games'],[d.pending,'Places awaiting lookup'],[d.sampled7d,'Sampled in 7 days'],[d.samples,'Stored observations']].map(([v,k])=><div key={k}><b>{fmt(v)}</b><small>{k}</small></div>)}
 </div><div className="archive-status"><span className={'momentum-pill '+(d.indexingEnabled?'positive':'')}>{d.indexingEnabled?'Collector enabled':'Collector disabled'}</span><small>{fmt(d.historyGames)} games with retained history · {fmt(d.sampled24h)} sampled in 24h</small></div>
 <details><summary>Collection status &amp; coverage</summary><div className="archive-status-list"><div><span>Last successful run</span><b>{stamp(j.lastSuccess)}</b></div><div><span>Last run result</span><b>{j.lastResult||'Not run'}</b></div><div><span>Last stored observation</span><b>{stamp(d.lastSample)}</b></div><div><span>Last run observations</span><b>{fmt(j.lastSaved)}</b></div>{j.pausedUntil&&new Date(j.pausedUntil)>new Date()&&<div><span>Paused until</span><b>{stamp(j.pausedUntil)}</b></div>}<div><span>Records returned by provider</span><b>{fmt(d.available)}</b></div></div><small>Archive coverage is not Roblox-wide. The collector rotates through provider games, records actual retrievals, and stops on rate limits.</small></details></>}
 </section>;
}
export function ArchiveHistory({id}){
 const [open,setOpen]=useState(false),[days,setDays]=useState(30);
 const s=useRemote(open&&id?'/api/archive?mode=history&id='+id+'&days='+days:null),d=s.data,pts=d?.points||[];
 return <section className="card archive-history"><div className="intel-heading"><h3>BloxRank collected history</h3><button onClick={()=>setOpen(x=>!x)}>{open?'Hide':'View archive'}</button></div><small>Persistent snapshots from scheduled public game-stat lookups.</small>
 {open&&<><div className="picker">{[7,30,90].map(n=><button key={n} onClick={()=>setDays(n)} aria-pressed={days===n}>{n}d</button>)}</div>
 {s.busy&&<p role="status">Loading archived observations…</p>}{s.error&&<div className="compact-notice">{s.error} <button onClick={s.retry}>Retry</button></div>}
 {d&&!d.configured&&<p>Persistent archive not connected. Provider history above is unaffected.</p>}
 {d?.configured&&!pts.length&&<p>No archived observations in this period. Collection coverage increases as the scheduler runs.</p>}
 {!!pts.length&&<><div className="archive-stat-grid"><div><b>{fmt(pts.length)}</b><small>Observations</small></div><div><b>{fmt(pts.at(-1).players)}</b><small>Last sampled players</small></div></div><small>Last retrieval: {stamp(pts.at(-1).t)}</small><Chart title="Archived player counts" lines={[{name:'BloxRank archive',pts}]} field="players" maxGap={36*3600000}/></>}
 <small>These are stored DevStack API retrievals, not continuous live measurements. At most one per game per UTC hour; gaps and stale values are possible. They are not mixed into the existing health score or momentum calculations.</small></>}
 </section>;
}
