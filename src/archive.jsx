import {useRef,useState} from 'react';
import {useRemote} from './remote.js';
import {Chart} from './pages.jsx';
const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
const stamp=v=>v&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleString():'Not yet';
// Site-owner control: the secret is never put in URLs, React state, storage or logs.
function CollectorControl({enabled,onComplete}){
 const input=useRef(null),running=useRef(false),[busy,setBusy]=useState(false),[result,setResult]=useState(null);
 async function run(e){
  e.preventDefault();const research=e.nativeEvent?.submitter?.value==='research';if(running.current||!input.current||!enabled)return;
  const secret=input.current.value;input.current.value='';
  if(secret.length<16){setResult({kind:'error',message:'Enter your existing CRON_SECRET (at least 16 characters).'});return;}
  if(location.protocol!=='https:'&&location.hostname!=='localhost'&&location.hostname!=='127.0.0.1'){setResult({kind:'error',message:'Use the secure HTTPS BloxRank site.'});return;}
  running.current=true;setBusy(true);setResult(null);
  try{
   const r=await fetch('/api/indexer'+(research?'?research=1':''),{method:'GET',headers:{Authorization:'Bearer '+secret,Accept:'application/json'},cache:'no-store',redirect:'error',credentials:'same-origin',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(75000)});
   const d=await r.json();
   if(r.status===401)setResult({kind:'error',message:'Incorrect CRON_SECRET. Check the value in Vercel and try again.'});
   else if(r.ok&&d.mode==='research')setResult({kind:'ok',message:'Research snapshot check: briefing '+(d.research?.brief||'unknown')+' · avatar '+(d.research?.avatar||'unknown')+'.'});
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
 <button type="submit" value="research" disabled={busy}>Collect daily research only</button>
 </form>}
 {busy&&<p role="status">Collecting public game stats. Keep this page open (up to one minute).</p>}
 {result&&<div className="compact-notice" role="status"><b>{result.message}</b>{result.details&&<div className="collector-results"><span>{fmt(result.details.saved)} observations saved</span><span>{fmt(result.details.updated)} game records processed</span><span>{fmt(result.details.seeded)} places queued</span><span>{fmt(result.details.requests)} upstream requests</span>{result.details.research&&<span>Research: briefing {result.details.research.brief} · avatar {result.details.research.avatar}</span>}{result.details.webDiscovered!=null&&<><span>{fmt(result.details.webDiscovered)} public links read</span><span>{fmt(result.details.webSeeded)} web links queued</span><span>{fmt(result.details.webVerified)} verified from web</span><span>Web: {result.details.webResult}</span></>}</div>}<small>Archive totals may take a few minutes to refresh. Do not repeatedly run the job.</small><button type="button" onClick={onComplete}>Refresh archive status</button></div>}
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
 {d.web?.enabled?<section className="web-index-status"><div className="intel-heading"><h3>Roblox website index</h3><a className="section-link" href="#games=web">Browse discoveries →</a></div><div className="archive-stat-grid"><div><b>{fmt(d.web.pending)}</b><small>Scraped links awaiting verification</small></div><div><b>{fmt(d.web.verified)}</b><small>Web-verified games</small></div></div><p><small>{d.web.result||'Awaiting first crawl'} · Last crawl: {stamp(d.web.lastSeed)}</small></p><details><summary>Web crawler progress</summary><div className="archive-status-list"><div><span>Last links queued</span><b>{fmt(d.web.lastAdded)}</b></div><div><span>Sitemap position</span><b>{d.web.shards?fmt(d.web.shard+1)+' / '+fmt(d.web.shards):'Not yet'}</b></div><div><span>Entry offset</span><b>{fmt(d.web.offset)}</b></div><div><span>Next eligible sitemap crawl</span><b>{stamp(d.web.nextDue)}</b></div>{d.web.pausedUntil&&new Date(d.web.pausedUntil)>new Date()&&<div><span>Web paused until</span><b>{stamp(d.web.pausedUntil)}</b></div>}</div><small>Public sitemap links are queue entries, not confirmed experiences. Actual game-page HTML and official public universe metadata verify identity and provide stats.</small></details></section>:<p className="compact-notice"><b>Roblox website index not enabled</b><small>Run the V4.6 SQL migration in your existing Supabase project. Current archive and OAuth connection still work.</small></p>}
 <details><summary>Collection status &amp; coverage</summary><div className="archive-status-list"><div><span>Last successful run</span><b>{stamp(j.lastSuccess)}</b></div><div><span>Last run result</span><b>{j.lastResult||'Not run'}</b></div><div><span>Last stored observation</span><b>{stamp(d.lastSample)}</b></div><div><span>Last run observations</span><b>{fmt(j.lastSaved)}</b></div>{j.pausedUntil&&new Date(j.pausedUntil)>new Date()&&<div><span>Paused until</span><b>{stamp(j.pausedUntil)}</b></div>}<div><span>Available verified records</span><b>{fmt(d.available)}</b></div></div><small>Queued IDs are public sitemap discoveries, not yet verified games. Some may be unavailable. The daily collector rotates public charts, scrapes Roblox’s advertised game sitemap and public game HTML when enabled, and refreshes verified games in batches. It stops on rate limits; only actual observations are stored.</small></details>{!compact&&<CollectorControl enabled={d.indexingEnabled} onComplete={s.retry}/>}</>}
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
 {!!pts.length&&<><div className="archive-stat-grid"><div><b>{fmt(pts.length)}</b><small>Observations</small></div><div><b>{fmt(pts.at(-1).players)}</b><small>Last sampled players</small></div></div><small>Last retrieval: {stamp(pts.at(-1).t)}</small><Chart title="Archived player counts" lines={[...new Set(pts.map(p=>p.source||'DevStack'))].map(source=>({name:source,pts:pts.filter(p=>(p.source||'DevStack')===source)}))} field="players" maxGap={36*3600000}/></>}
 <small>These are stored public Roblox or DevStack API retrievals, not continuous live measurements. Growth comparisons use observations from the same source. At most one per game per UTC hour; gaps and stale values are possible. Complete historical coverage remains required for Game Health. Near-24-hour archive observation pairs may now supply measured growth when provider growth is missing.</small></>}
 </section>;
}
