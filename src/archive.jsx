import {useRef,useState} from 'react';
import {useRemote} from './remote.js';
import {Chart} from './pages.jsx';
const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
const stamp=v=>v&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleString():'Not yet';
// Site-owner control: the secret is never put in URLs, React state, storage or logs.
function CollectorControl({enabled,onComplete}){
 const input=useRef(null),running=useRef(false),[busy,setBusy]=useState(false),[result,setResult]=useState(null);
 async function run(e){
  e.preventDefault();if(running.current||!input.current||!enabled)return;
  const secret=input.current.value;input.current.value='';
  if(secret.length<16){setResult({kind:'error',message:'Enter your existing CRON_SECRET (at least 16 characters).'});return;}
  if(location.protocol!=='https:'&&location.hostname!=='localhost'&&location.hostname!=='127.0.0.1'){setResult({kind:'error',message:'Use the secure HTTPS BloxRank site.'});return;}
  running.current=true;setBusy(true);setResult(null);
  try{
   const r=await fetch('/api/indexer',{method:'GET',headers:{Authorization:'Bearer '+secret,Accept:'application/json'},cache:'no-store',redirect:'error',credentials:'same-origin',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(75000)});
   const d=await r.json();
   if(r.status===401)setResult({kind:'error',message:'Incorrect CRON_SECRET. Check the value in Vercel and try again.'});
   else if(r.ok&&d.status==='ok')setResult({kind:'ok',message:'Collection finished.',details:d});
   else if(r.ok&&d.status==='skipped')setResult({kind:'notice',message:'Collection skipped: it is already running, ran recently, or is paused. Check the archive status.'});
   else if(r.ok&&d.status==='disabled')setResult({kind:'notice',message:'Collector is disabled on this deployment.'});
   else if(d.status==='partial')setResult({kind:'notice',message:'Collection finished partially: '+(d.result||'source unavailable')+'.',details:d});
   else setResult({kind:'error',message:'Collection could not be completed. Check the Vercel function logs.'});
  }catch{setResult({kind:'error',message:'Could not confirm the result. Check archive status before trying again.'});}
  finally{running.current=false;setBusy(false);}
 }
 return <details className="collector-control"><summary>Owner tools · run collector now</summary>
 <p><small>Use your existing Vercel CRON_SECRET. This runs the same bounded, protected collection job; the automatic schedule stays unchanged.</small></p>
 {!enabled?<p>Enable the collector in Vercel first.</p>:<form className="collector-form" onSubmit={run} autoComplete="off">
 <label htmlFor="collector-secret">CRON_SECRET</label><input ref={input} id="collector-secret" type="password" autoComplete="off" placeholder="Enter your cron secret" required minLength={16} disabled={busy}/>
 <button className="play" type="submit" disabled={busy}>{busy?'Collecting…':'Run collector now'}</button>
 </form>}
 {busy&&<p role="status">Collecting public game stats. Keep this page open (up to one minute).</p>}
 {result&&<div className="compact-notice" role="status"><b>{result.message}</b>{result.details&&<div className="collector-results"><span>{fmt(result.details.saved)} observations saved</span><span>{fmt(result.details.updated)} game records processed</span><span>{fmt(result.details.seeded)} places queued</span><span>{fmt(result.details.requests)} provider requests</span></div>}<small>Archive totals may take a few minutes to refresh. Do not repeatedly run the job.</small><button type="button" onClick={onComplete}>Refresh archive status</button></div>}
 </details>;
}
export function ArchiveDashboard({compact=false}){
 const s=useRemote('/api/archive?mode=status'),d=s.data,j=d?.job||{};
 return <section className="card archive-dashboard"><div className="intel-heading"><h3>Game archive</h3>{!compact&&<a className="section-link" href="#games=archive">Browse archive →</a>}</div>
 {s.busy&&<small role="status">Checking archive…</small>}
 {s.error&&<div className="compact-notice">{s.error} <button onClick={s.retry}>Retry</button></div>}
 {d&&!d.configured&&<p>Archive not connected yet. Live search and existing analytics still work.</p>}
 {d?.configured&&<><div className="archive-stat-grid">
  {[[d.games,'Indexed games'],[d.pending,'Queued place IDs'],[d.sampled7d,'Sampled in 7 days'],[d.samples,'Stored observations']].map(([v,k])=><div key={k}><b>{fmt(v)}</b><small>{k}</small></div>)}
 </div><div className="archive-status"><span className={'momentum-pill '+(d.indexingEnabled?'positive':'')}>{d.indexingEnabled?'Collector enabled':'Collector disabled'}</span><small>{fmt(d.historyGames)} games with retained history · {fmt(d.sampled24h)} sampled in 24h</small></div>
 <details><summary>Collection status &amp; coverage</summary><div className="archive-status-list"><div><span>Last successful run</span><b>{stamp(j.lastSuccess)}</b></div><div><span>Last run result</span><b>{j.lastResult||'Not run'}</b></div><div><span>Last stored observation</span><b>{stamp(d.lastSample)}</b></div><div><span>Last run observations</span><b>{fmt(j.lastSaved)}</b></div>{j.pausedUntil&&new Date(j.pausedUntil)>new Date()&&<div><span>Paused until</span><b>{stamp(j.pausedUntil)}</b></div>}<div><span>Records returned by provider</span><b>{fmt(d.available)}</b></div></div><small>Queued IDs are public sitemap discoveries, not yet verified games. Some may be unavailable. The daily collector rotates up to three public charts, verifies a bounded number of queued IDs and refreshes existing games in batches. It stops on rate limits; only actual observations are stored.</small></details>{!compact&&<CollectorControl enabled={d.indexingEnabled} onComplete={s.retry}/>}</>}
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
 <small>These are stored DevStack API retrievals, not continuous live measurements. At most one per game per UTC hour; gaps and stale values are possible. Complete historical coverage remains required for Game Health. Near-24-hour archive observation pairs may now supply measured growth when provider growth is missing.</small></>}
 </section>;
}
