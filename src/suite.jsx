import {useEffect,useMemo,useState} from 'react';
import {useRemote} from './remote.js';
import {useStored} from './personal.jsx';
import {directRoute} from './intelligence.js';
import {Chart} from './pages.jsx';
import {suiteGame,mergeSuiteRows,radarRows,genreMetrics,launchRows,discoverMatches,discoveryPresets,launchMilestones,lifecycle,eventImpact,evaluateAlerts,alertTypes,isNum,validGameId,ageDays} from '../lib/intelligence-suite.js';
const fmt=n=>isNum(n)?Math.round(n).toLocaleString():'—';
const pc=n=>isNum(n)?(n>0?'+':'')+n.toFixed(1)+'%':'—';
const stamp=n=>isNum(n)?new Date(n).toLocaleString():'Unavailable';
const date=n=>isNum(n)?new Date(n).toLocaleDateString():'Unavailable';
const groups=[
 ['Find opportunities',[['radar','Breakout radar','Spot recent growth signals'],['opportunity','Opportunity finder','Compare genre demand & competition signals'],['discover','Personalized discovery','Find games that match your preferences'],['launch','Launch tracker','Track recently created experiences']]],
 ['Developer research',[['impact','Update impact','Compare measured before/after activity'],['competitors','Competitor intelligence','Build a private game watchlist'],['lifecycle','Lifecycle intelligence','Study three weeks of measured history'],['market','Market intelligence','Explore sampled market concentration']]],
 ['Stay informed',[['alerts','Smart alerts','Monitor your game rules'],['weekly','Weekly intelligence report','Read or share a weekly snapshot']]]
];
const tools=groups.flatMap(g=>g[1]);
const label=id=>tools.find(g=>g[0]===id)?.[1]||'Intelligence suite';
const href=(id,g)=>'#suite='+id+(g&&validGameId(g.id)?':'+g.id:'');
function State({s,text='Loading data…'}){
 return <>{s.busy&&<p role="status" className="suite-note">{text}</p>}{s.error&&<div className="compact-notice" role="alert">{s.error} <button onClick={s.retry}>Retry</button></div>}</>;
}
function Metric({label,value,sub}){return <div className="suite-metric"><small>{label}</small><b>{value}</b>{sub&&<small>{sub}</small>}</div>}
function Metrics({items}){return <div className="suite-metrics">{items.map(([label,value,sub])=><Metric key={label} label={label} value={value} sub={sub}/>)}</div>}
function Empty({children}){return <div className="card suite-empty">{children}</div>}
function Change({n}){return <b className={isNum(n)?n>0?'positive':n<0?'negative':'':''}>{pc(n)}</b>}
function GameLine({g,watch,watched,detail,extra,onPick}){
 const active=watched?.some(x=>x.id===g.id);
 return <article className="suite-game"><div className="suite-game-head">{g.icon?<img alt="" loading="lazy" src={g.icon}/>:<span className="suite-game-icon" aria-hidden="true">◇</span>}<div><a className="suite-game-name" href={'#game-'+g.id}>{g.name||'Game '+g.id}</a><small>{g.genre||'Genre unavailable'}{g.creator?' · '+g.creator:''}</small></div>{detail&&<strong>{detail}</strong>}</div>
 <div className="suite-game-stats"><span>{fmt(g.playing)} players</span><span>{isNum(g.rating)?g.rating.toFixed(0)+'% liked':'Likes —'}</span>{isNum(g.change24h)&&<span>24h <Change n={g.change24h}/></span>}</div>
 {extra&&<div className="suite-game-extra">{extra}</div>}
 <div className="suite-row-actions">{onPick&&<button onClick={()=>onPick(g)}>Select</button>}<a href={'#game-'+g.id+'=analytics'}>Analytics</a>{watch&&<button aria-pressed={!!active} onClick={()=>watch(g)}>{active?'Watching':'Watch'}</button>}{validGameId(g.placeId)&&<a href={'https://www.roblox.com/games/'+g.placeId} target="_blank" rel="noreferrer">Play</a>}</div></article>;
}
function Pager({rows,render,size=12,empty='No games match these filters.'}){
 const [limit,setLimit]=useState(size);
 useEffect(()=>setLimit(size),[rows,size]);
 return <>{rows.length?<div className="suite-list">{rows.slice(0,limit).map(render)}</div>:<Empty>{empty}</Empty>}{rows.length>limit&&<button className="suite-more" onClick={()=>setLimit(x=>x+size)}>Show more ({Math.min(size,rows.length-limit)})</button>}</>;
}
function PoolNotice({pool,rows,live}){
 return <section className="suite-source"><div><b>{fmt(rows.length)} games in this sample</b><small>{fmt(rows.filter(g=>isNum(g.change24h)).length)} with 24h growth · {fmt(rows.filter(g=>isNum(g.playing)).length)} with player counts</small></div><button onClick={pool.retry} disabled={pool.busy}>Refresh signals</button>
 <details><summary>Data coverage</summary><p>Public DevStack popular, rising and recently created lists plus the current Roblox leaderboard when available. Records are joined by universe ID and validated place ID. This is a selected sample, not all Roblox games.</p>{pool.data&&<small>Provider response retrieved {stamp(Date.parse(pool.data.retrievedAt))}. {Object.entries(pool.data.coverage||{}).map(([k,v])=>k+' '+v).join(' · ')}</small>}{live?.updatedAt&&<small>Roblox snapshot {stamp(Date.parse(live.updatedAt))}</small>}{pool.data?.unavailable?.length>0&&<small>Unavailable: {pool.data.unavailable.join(', ')}.</small>}<small>Provider observations can be cached. Unknown fields stay unavailable.</small></details>
 {pool.busy&&<small role="status">Loading provider signals… live data is shown when available.</small>}{pool.error&&<small role="alert">{pool.error} Showing available live records.</small>}</section>;
}
function GameFinder({rows,chosen,onPick,caption='Find an experience',withSuggestions=true}){
 const [q,setQ]=useState(''),[url,setUrl]=useState(null),[issue,setIssue]=useState('');
 const res=useRemote(url);
 function search(e){e.preventDefault();const v=q.trim();setIssue('');let next;const uni=v.match(/^universe:\s*(\d+)$/i),route=directRoute(v);
  if(uni&&validGameId(uni[1]))next='/api/catalog?id='+uni[1];
  else if(route?.startsWith('place-'))next='/api/catalog?place='+route.slice(6);
  else if(validGameId(v))next='/api/catalog?place='+v;
  else if(v&&v.length<=80&&!/^https?:/i.test(v)&&!uni)next='/api/catalog?mode=expanded&search='+encodeURIComponent(v);
  else{setIssue('Enter a name, Roblox game URL, place ID or universe:ID.');return;}
  if(next===url)res.retry();else setUrl(next);
 }
 const results=(res.data?.game?[res.data.game]:res.data?.games||[]).map(x=>suiteGame(x,'roblox')).filter(g=>g?.name);
 return <section className="card suite-finder"><h3>{caption}</h3>{chosen&&<div className="suite-selected"><b>{chosen.name||'Game '+chosen.id}</b><a href={'#game-'+chosen.id}>Profile →</a></div>}
 <form className="suite-search" onSubmit={search}><label><span>Game name, place ID or URL</span><input aria-label={caption} type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Name, ID or Roblox URL" maxLength={300}/></label><button type="submit" className="surprise">Find game</button></form>
 {issue&&<small role="alert">{issue}</small>}<State s={res} text="Searching public games…"/>{res.data&&<div className="suite-choices">{results.length?results.slice(0,10).map(g=><button key={g.id} onClick={()=>{onPick(g);setUrl(null);setQ('');}}>{g.name}<small>{fmt(g.playing)} players</small></button>):<p>No matches returned.</p>}</div>}
 {!url&&withSuggestions&&rows?.length>0&&<details><summary>Pick from current sample</summary><div className="suite-choices">{rows.slice(0,12).map(g=><button key={g.id} onClick={()=>onPick(g)}>{g.name}<small>{fmt(g.playing)} players</small></button>)}</div></details>}
 </section>;
}
function Radar({rows,watch,watched}){
 const [min,setMin]=useState('100'),[max,setMax]=useState('50000'),[growth,setGrowth]=useState('10'),[multi,setMulti]=useState(false),[genre,setGenre]=useState('');
 const filtered=useMemo(()=>radarRows(rows.filter(g=>!genre||g.genre===genre),{min:Number(min),max:Number(max),growth:Number(growth),multi}),[rows,min,max,growth,multi,genre]);
 const genres=[...new Set(rows.map(g=>g.genre).filter(Boolean))].sort();
 return <><section className="card suite-filter"><h2>Growth signals</h2><div className="suite-filter-grid"><label>Minimum players<select value={min} onChange={e=>setMin(e.target.value)}>{[0,100,1000,10000].map(x=><option key={x} value={x}>{fmt(x)}</option>)}</select></label><label>Maximum players<select value={max} onChange={e=>setMax(e.target.value)}>{[2000,10000,50000,1000000,100000000].map(x=><option key={x} value={x}>{x===100000000?'Any':fmt(x)}</option>)}</select></label><label>24h growth<select value={growth} onChange={e=>setGrowth(e.target.value)}>{[10,25,50,100].map(x=><option key={x} value={x}>+{x}% or more</option>)}</select></label><label>Genre<select value={genre} onChange={e=>setGenre(e.target.value)}><option value="">All genres</option>{genres.map(g=><option key={g}>{g}</option>)}</select></label></div><label className="suite-check"><input type="checkbox" checked={multi} onChange={e=>setMulti(e.target.checked)}/> Also rising at least 5% in the last hour</label><small>Two-window rises are stronger signals than a single rise, not proof of sustained growth or a prediction.</small></section>
 <Metrics items={[[ 'Matching games',fmt(filtered.length)],['24h surges',fmt(filtered.filter(g=>g.change24h>=50).length)],['Multi-window rises',fmt(filtered.filter(g=>g.signal==='Multi-window rise').length)]]}/>
 <Pager rows={filtered} empty="No qualifying measured growth signals. Broaden the filters or check again when more data is available." render={g=><GameLine key={g.id} g={g} watch={watch} watched={watched} extra={<><span className="momentum-pill">{g.signal}</span>{isNum(g.change1h)&&<small>1h change {pc(g.change1h)}</small>}<a href={href('lifecycle',g)}>Study lifecycle →</a></>}/>}/>
 </>;
}
function GenreResearch({rows,opportunity=false,onDiscover}){
 const metrics=useMemo(()=>genreMetrics(rows),[rows]),total=metrics.reduce((a,g)=>a+(g.players??0),0);
 const [selected,setSelected]=useState(''),[sort,setSort]=useState(opportunity?'score':'players');
 const result=[...metrics].sort((a,b)=>(b[sort]??-1)-(a[sort]??-1));const focus=result.find(g=>g.name===selected);
 const visible=result.filter(g=>!opportunity||g.name!=='Unknown');
 return <><Metrics items={[[ 'Sampled players',rows.some(g=>isNum(g.playing))?fmt(total):'—',rows.some(g=>isNum(g.playing))?'Sum of known counts':'No player coverage'],['Represented genres',fmt(metrics.filter(g=>g.name!=='Unknown').length)],['Compared games',fmt(rows.length)],['Qualified genre signals',fmt(metrics.filter(g=>g.score!==null).length)]]}/>
 <section className="card suite-filter"><label>Rank genres by<select value={sort} aria-label="Rank genres by" onChange={e=>setSort(e.target.value)}><option value="players">Sampled players</option><option value="score">Opportunity signal</option><option value="avg">Players per listed game</option><option value="breadth">Growth breadth</option></select></label>
 <details><summary>How to interpret this data</summary><p>Opportunity signal = 40% logarithmic demand per listed game (full score at 100,000), 35% share of measured games rising at least 10%, and 25% player diversification (100 minus top-game share). Requires three measured games, at least 75% player-count coverage and at least half with growth. This reflects a selected, biased sample, not actual genre supply, total demand, profitability or guaranteed opportunities.</p></details>
 </section>
 {focus&&<section className="card suite-genre-detail"><div className="intel-heading"><h2>{focus.name}</h2><button onClick={()=>setSelected('')}>Close</button></div><h3>Largest represented games</h3>{focus.leaders.map(g=><div className="suite-brief-row" key={g.id}><a href={'#game-'+g.id}>{g.name}</a><b>{fmt(g.playing)}</b></div>)}{focus.name!=='Unknown'&&<button onClick={()=>onDiscover(focus.name)}>Explore this genre</button>}</section>}
 <div className="suite-list">{visible.map(g=><article className="card suite-genre" key={g.name}><div className="intel-heading"><h3>{g.name}</h3>{opportunity&&<b>{g.score!==null?g.score+'/100':'Unscored'}</b>}</div><small>{g.activity}/{g.games} with players · {g.growthCovered} with growth</small>
 <div className="suite-track" aria-label="Share of sampled players"><i style={{width:(g.share??0)+'%'}}/></div><small>{g.share==null?'Share unavailable':g.share.toFixed(1)+'% of sampled players'}</small>
 <Metrics items={[[ 'Players',fmt(g.players)],['Players / listed game',fmt(g.avg)],['Top game share',g.top==null?'—':g.top.toFixed(1)+'%'],['Rising breadth',g.breadth==null?'—':g.breadth.toFixed(0)+'%']]}/>
 <button onClick={()=>setSelected(g.name)}>View genre leaders</button></article>)}</div>{!visible.length&&<Empty>No genre data returned.</Empty>}</>;
}
function Discovery({rows,prefs,setPrefs,watch,watched}){
 const genres=[...new Set([...rows.map(g=>g.genre),prefs.genre].filter(Boolean))].sort();
 const filtered=useMemo(()=>discoverMatches(rows,prefs),[rows,prefs]);
 const set=(k,v)=>setPrefs(x=>({...x,[k]:v,preset:'any'}));
 return <><section className="card suite-filter"><h2>Find your next game</h2><label>Discovery preference<select value={prefs.preset} onChange={e=>setPrefs(x=>({...x,...discoveryPresets[e.target.value],preset:e.target.value}))}>{Object.entries(discoveryPresets).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label><div className="suite-filter-grid">
 <label>Genre<select value={prefs.genre} onChange={e=>set('genre',e.target.value)}><option value="">Any genre</option>{genres.map(g=><option key={g}>{g}</option>)}</select></label>
 <label>Maximum players<select value={prefs.max} onChange={e=>set('max',Number(e.target.value))}>{[2000,10000,50000,1000000,100000000].map(n=><option value={n} key={n}>{n===100000000?'Any':fmt(n)}</option>)}</select></label>
 <label>Minimum players<select value={prefs.min} onChange={e=>set('min',Number(e.target.value))}>{[0,1,100,1000,10000].map(n=><option value={n} key={n}>{fmt(n)}</option>)}</select></label>
 <label>Minimum liked<select value={prefs.rating} onChange={e=>set('rating',Number(e.target.value))}>{[0,70,85,90,95].map(n=><option value={n} key={n}>{n?n+'%':'Any'}</option>)}</select></label>
 <label>Created within<select value={prefs.age} onChange={e=>set('age',Number(e.target.value))}>{[0,7,14,30,90].map(n=><option value={n} key={n}>{n?n+' days':'Any time'}</option>)}</select></label>
 <label>Max server size<select value={prefs.server} onChange={e=>set('server',Number(e.target.value))}>{[0,6,12,24,50].map(n=><option value={n} key={n}>{n||'Any'}</option>)}</select></label>
 <label>Sort by<select value={prefs.sort} onChange={e=>set('sort',e.target.value)}><option value="rating">Highest liked</option><option value="smaller">Smaller communities</option><option value="growth">24h growth</option><option value="recent">Newest created</option><option value="players">Most players</option></select></label></div>
 <label className="suite-check"><input type="checkbox" checked={prefs.growth} onChange={e=>set('growth',e.target.checked)}/> Only games rising at least 10%</label><small>Preferences are saved only in this browser. Small server size or low concurrent players does not establish play style or solo support.</small><button onClick={()=>setPrefs({...discoveryPresets.gems,preset:'gems',genre:'',server:0,sort:'rating'})}>Reset preferences</button></section>
 <div className="intel-heading"><h2>{fmt(filtered.length)} matches</h2><a href="#games">Search wider Roblox →</a></div>
 <Pager rows={filtered} render={g=><GameLine key={g.id} g={g} watch={watch} watched={watched}/>}/>
 </>;
}
function Launch({rows,chosen,choose,watch,watched}){
 const [days,setDays]=useState(30);const launches=useMemo(()=>launchRows(rows,days),[rows,days]);
 return <><div className="suite-filter card"><label>Creation window<select value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,14,30].map(n=><option value={n} key={n}>Last {n} days</option>)}</select></label><small>Roblox creation date is not necessarily the public launch date. Compare experiences using the same age window.</small></div>
 {chosen&&<GameStudy mode="launch" rows={rows} selected={chosen} choose={choose}/>}
 <div className="intel-heading"><h2>{fmt(launches.length)} recently created games</h2><button onClick={()=>choose(null)}>Browse list</button></div><Pager rows={launches} empty="No verified creation dates in this window. Try a wider window or locate a game directly." render={g=><GameLine key={g.id} g={g} watch={watch} watched={watched} detail={Math.floor(g.age)+'d old'} extra={<button onClick={()=>choose(g)}>Study creation milestones</button>}/>}/>
 {!chosen&&<GameFinder rows={rows} onPick={choose} caption="Find a game to study"/>}
 </>;
}
function UpdateImpact({id}){
 const s=useRemote(id?'/api/analytics?mode=changes&id='+id:null),events=(s.data?.changes||[]).filter(c=>c.kind==='update'),[key,setKey]=useState('');
 const chosen=events.find(e=>String(e.t)===key)||events[0],impact=eventImpact(chosen);
 return <section className="card suite-study"><h2>Observed update performance</h2><State s={s} text="Loading recorded updates…"/>{s.data&&!events.length&&<Empty>No update events returned by the provider in its available history.</Empty>}
 {events.length>0&&<><label className="suite-label">Choose recorded update<select value={chosen?String(chosen.t):''} onChange={e=>setKey(e.target.value)}>{events.map((e,i)=><option key={e.t+'-'+i} value={String(e.t)}>{stamp(e.t)} {e.impact?.full?'· full window':'· partial / missing'}</option>)}</select></label>{impact?<><span className="momentum-pill">{impact.full?'Full 24h before / after':'Partial provider window'}</span><Metrics items={[[ 'Before average',fmt(impact.before)],['After average',fmt(impact.after)],['Observed difference',(impact.delta>0?'+':'')+fmt(impact.delta)],['Observed % change',pc(impact.pct)]]}/><div className="suite-impact-bars">{[['Before',impact.before],['After',impact.after]].map(([name,val])=><div key={name}><span>{name}</span><div className="suite-track"><i style={{width:100*val/Math.max(1,impact.before,impact.after)+'%'}}/></div><b>{fmt(val)}</b></div>)}</div></>:<Empty>No comparable before/after player averages for this event.</Empty>}</>}
 <small>Provider-recorded observations. Partial windows are not full-day comparisons. Other events, time-of-day and weekly patterns can explain changes; correlation does not establish the update caused them.</small></section>;
}
function HistoricalStudy({id,g,mode}){
 const state=useRemote(id?'/api/past?id='+id+'&range=30d':null),points=state.data?.points||[];
 const archive=useRemote(id?'/api/archive?mode=history&id='+id+'&days=30':null);
 const life=useMemo(()=>lifecycle(points,g),[points,g]),milestones=useMemo(()=>launchMilestones(points,g?.createdAt),[points,g?.createdAt]);
 const archivePoints=archive.data?.points||[];
 return <section className="card suite-study"><h2>{mode==='launch'?'Creation milestones':'Lifecycle stage'}</h2><State s={state} text="Loading 30-day provider history…"/>
 {mode==='launch'?<><small>Milestone days relative to creation, not confirmed release. At least 75% of 4-hour buckets and near-window endpoints required.</small>{milestones.length?<div className="suite-list">{milestones.map(m=><article className="suite-milestone" key={m.day}><b>Day {m.day}</b><span>{m.pending?'Not reached':m.complete?fmt(m.mean)+' average players':'Insufficient samples'}</span><small>{m.coverage.toFixed(0)}% coverage · {m.samples} samples{m.peak!==null?' · sampled peak '+fmt(m.peak):''}</small></article>)}</div>:<Empty>Creation date unavailable for this game.</Empty>}</>:<><div className="suite-stage"><h3>{life.stage}</h3><small>Stage uses three consecutive seven-day averages from measured 30-day history. Missing coverage or zero comparison base prevents classification.</small></div><Metrics items={[[ 'Earlier weekly change',pc(life.previous)],['Latest weekly change',pc(life.recent)]]}/><div className="suite-list">{life.weeks.map((w,i)=><div className="suite-milestone" key={i}><b>{i===2?'Latest 7 days':i===1?'Previous 7 days':'Earlier 7 days'}</b><span>{w.mean===null?'Insufficient samples':fmt(w.mean)+' average players'}</span><small>{w.coverage.toFixed(0)}% sample coverage</small></div>)}</div><details><summary>Classification rules</summary><p>Reviving: previous ≤−20%, recent ≥+25%; Exploding: previous ≥+10%, recent ≥+50%; Declining: previous ≤−10%, recent ≤−20%; Emerging: recent ≥+25% and creation within 90 days; Established: both changes within ±15%; otherwise mixed. These are descriptive stages, not predictions.</p></details></>}
 {points.length>0&&<Chart title="Provider player history" lines={[{name:'DevStack',pts:points}]} field="players" maxGap={28800000}/>}
 <details><summary>BloxRank archive · {fmt(archivePoints.length)} observations</summary><State s={archive}/>{archive.data&&!archive.data.configured&&<p>Archive not connected.</p>}{archive.data?.configured&&!archivePoints.length&&<p>No stored snapshots in this period.</p>}{archivePoints.length>0&&<Chart title="Archived observations" lines={[{name:'BloxRank archive',pts:archivePoints}]} field="players" maxGap={36*3600000}/>}<small>Irregular archive retrievals are displayed separately and not used to manufacture complete lifecycle or creation-day averages.</small></details></section>;
}
function GameStudy({mode,rows,selected,choose}){
 const metadata=useRemote(selected?.id?'/api/catalog?id='+selected.id:null);
 const g=useMemo(()=>{const official=metadata.data?.game?suiteGame(metadata.data.game,'roblox'):null;return {...selected,...Object.fromEntries(Object.entries(official||{}).filter(([k,v])=>v!=null))};},[selected,metadata.data]);
 return <><GameFinder rows={rows} chosen={selected&&g} onPick={choose} caption={mode==='impact'?'Find game for update impact':'Find game for history study'}/>{selected&&<><State s={metadata} text="Checking game metadata…"/>{mode==='impact'?<UpdateImpact key={g.id} id={g.id}/>:<HistoricalStudy key={g.id} id={g.id} g={g} mode={mode}/>}</>}</>;
}
function Competitors({rows,watchlist,watch,onRemove,state,selected}){
 const metadata=useRemote(selected?.id?'/api/catalog?id='+selected.id:null);
 const candidate=metadata.data?.game?suiteGame(metadata.data.game,'roblox'):selected;
 const [comparison,setComparison]=useState([]),map=new Map((state.data?.games||[]).map(g=>[g.id,g]));
 const games=watchlist.map(g=>({...g,...Object.fromEntries(Object.entries(map.get(g.id)||{}).filter(([k,v])=>v!=null)),playing:map.get(g.id)?.playing??null}));
 const tracked=games.filter(g=>map.has(g.id));
 const chosen=comparison.filter(id=>watchlist.some(g=>g.id===id));
 return <><GameFinder rows={rows} chosen={candidate} onPick={g=>watch(g,true)} caption="Add competitor"/>{candidate&&<button onClick={()=>watch(candidate,true)}>Watch {candidate.name||'this game'}</button>}<section className="card suite-study"><div className="intel-heading"><h2>Your watchlist · {watchlist.length}/12</h2><button onClick={state.retry} disabled={state.busy||!watchlist.length}>Refresh watchlist</button></div>
 <small>Saved only in this browser. Public Roblox metadata is requested in one batch, with historical signals from DevStack where available. Select up to four games to use the existing advanced comparison.</small><State s={state} text="Checking competitor metrics…"/>{state.data?.unavailable?.length>0&&<small>Missing source: {state.data.unavailable.join(', ')}.</small>}
 <Metrics items={[[ 'Matched games',fmt(tracked.length)],['Players in matched games',games.some(g=>isNum(g.playing))?fmt(games.reduce((s,g)=>s+(g.playing??0),0)):'—'],['With weekly growth',fmt(tracked.filter(g=>isNum(g.changeWeek)).length)]]}/>
 {chosen.length>0&&<a className="play" href={'#compare='+chosen.join(',')}>Compare {chosen.length} games →</a>}
 {!games.length&&<Empty>Search for a competitor or watch a game from the suite.</Empty>}
 <div className="suite-list">{games.map(g=><article key={g.id} className="suite-watch-item"><div className="intel-heading"><a href={'#game-'+g.id}>{g.name}</a><button onClick={()=>onRemove(g.id)}>Remove</button></div><Metrics items={[[ 'Current players',fmt(g.playing)],['24h change',pc(g.change24h)],['Vs same day last week',pc(g.changeWeek)],['24h sampled peak',fmt(g.peak24)],['24h avg',fmt(g.avg24)],['Updated',date(g.updatedAt)]]}/><label className="suite-check"><input type="checkbox" checked={chosen.includes(g.id)} disabled={chosen.length>=4&&!chosen.includes(g.id)} onChange={()=>setComparison(a=>a.includes(g.id)?a.filter(i=>i!==g.id):[...a,g.id])}/> Add to comparison</label><div className="suite-row-actions"><a href={href('impact',g)}>Update impact</a><a href={href('lifecycle',g)}>Lifecycle</a><a href={'#game-'+g.id+'=analytics'}>Analytics</a></div></article>)}</div></section></>;
}
function Alerts({watchlist,rules,setRules,store,setStore,state}){
 const [id,setId]=useState(''),[type,setType]=useState('players'),[threshold,setThreshold]=useState('10000'),[message,setMessage]=useState('');
 function add(e){e.preventDefault();const g=watchlist.find(x=>x.id===Number(id));const th=Number(threshold);if(!g||type!=='update'&&(!threshold.trim()||!Number.isFinite(th)||th<0||th>100000000)){setMessage('Choose a watched game and a valid non-negative threshold.');return;}
  if(rules.length>=20){setMessage('Maximum 20 rules. Remove a rule to add more.');return;}
  if(rules.some(r=>r.id===g.id&&r.type===type&&r.threshold===(type==='update'?null:th))){setMessage('That rule already exists.');return;}
  setRules(x=>[...x,{key:Date.now()+'-'+Math.random().toString(36).slice(2,8),id:g.id,name:g.name,type,threshold:type==='update'?null:th}]);setMessage('Rule added.');}
 return <><section className="card suite-study"><h2>Set an alert rule</h2><p>Alerts are evaluated on the Competitor intelligence and Smart alerts pages, or when you press Check now, not when your browser is closed. No push notifications or account tracking.</p>
 {!watchlist.length?<Empty>Add a game in <a href={href('competitors')}>Competitor intelligence</a> first.</Empty>:<form className="suite-filter" onSubmit={add}><label>Watched game<select required value={id} onChange={e=>setId(e.target.value)}><option value="">Select game</option>{watchlist.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>Alert condition<select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(alertTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>{type!=='update'&&<label>Threshold {type==='players'?'(players)':'(%)'}<input type="number" required min="0" max="100000000" value={threshold} onChange={e=>setThreshold(e.target.value)}/></label>}<button type="submit" className="surprise">Add alert</button>{message&&<small role="status">{message}</small>}</form>}
 </section><section className="card suite-study"><div className="intel-heading"><h2>Rules · {rules.length}/20</h2><button disabled={!watchlist.length||state.busy} onClick={state.retry}>Check now</button></div><State s={state} text="Evaluating watched games…"/>{state.data&&<small>Last source check: {stamp(Date.parse(state.data.retrievedAt))} · {state.data.games?.length||0}/{watchlist.length} games returned.</small>}
 {rules.map(r=><div className="suite-rule" key={r.key}><div><b>{r.name}</b><small>{alertTypes[r.type]} {r.type==='update'?'':fmt(r.threshold)+(r.type==='players'?'':'%')}</small><small>{store.baselines?.[r.key]?'Baseline recorded':'Waiting for measured data'}</small></div><button onClick={()=>setRules(x=>x.filter(v=>v.key!==r.key))}>Remove</button></div>)}{!rules.length&&<p>No alert rules yet.</p>}</section>
 <section className="card suite-study"><div className="intel-heading"><h2>Alert inbox</h2><button onClick={()=>setStore(x=>({...x,events:(x.events||[]).map(e=>({...e,read:true}))}))}>Mark all read</button></div>{(store.events||[]).slice(0,30).map(e=><article key={e.key} className="suite-alert"><div><a href={'#game-'+e.id}>{e.name}</a>{!e.read&&<span className="momentum-pill positive">New</span>}</div><b>{e.kind}</b><small>{alertTypes[e.type]} {e.type==='update'?date(e.value):fmt(e.value)+(e.type==='players'?' players':'%')} · {stamp(e.t)}</small></article>)}{!store.events?.length&&<p>No alerts triggered. The first check can show an already-met threshold; later events require a crossing or a newer update.</p>}<button disabled={!store.events?.length} onClick={()=>setStore(x=>({...x,events:[]}))}>Clear inbox</button></section></>;
}
function Weekly({rows}){
 const s=useRemote('/api/trends?range=7d'),weekly=s.data?.historyUnavailable?[]:(s.data?.rows||[]).filter(g=>isNum(g.pct)&&g.pct>=-100);
 const rises=[...weekly].filter(g=>g.pct>0).sort((a,b)=>b.pct-a.pct).slice(0,5),drops=[...weekly].filter(g=>g.pct<0).sort((a,b)=>a.pct-b.pct).slice(0,5);
 const launches=useMemo(()=>launchRows(rows,7).slice(0,5),[rows]),updates=useMemo(()=>rows.filter(g=>isNum(g.updatedAt)&&g.updatedAt<=Date.now()&&g.updatedAt>=Date.now()-604800000).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5),[rows]);
 const [copied,setCopied]=useState('');
 const breakouts=radarRows(rows,{min:100,max:100000000,growth:50}).slice(0,5);
 const report=['BloxRank weekly intelligence snapshot',new Date().toISOString(),'Weekly change compares provider average today with the same weekday last week. Selected tracked top chart; not Roblox-wide.',`Coverage: ${weekly.length}/${s.data?.total??'unknown'}`,'Growth leaders:',...rises.map(g=>g.name+' '+pc(g.pct)),'Decliners:',...drops.map(g=>g.name+' '+pc(g.pct)),'Current 24h breakout signals (not weekly changes):',...breakouts.map(g=>g.name+' '+pc(g.change24h)),'Recently created:',...launches.map(g=>g.name+' · '+date(g.createdAt)+' · '+fmt(g.playing)+' players'),'Recently updated (date only; impact requires separate measurement):',...updates.map(g=>g.name+' · '+date(g.updatedAt)),'Public DevStack and Roblox game data; not a prediction.'].join('\n');
 const sections=[['Weekly growth leaders',rises,g=>pc(g.pct)],['Weekly decliners',drops,g=>pc(g.pct)],['Current 24h breakout signals',breakouts,g=>pc(g.change24h)],['Recently created games',launches,g=>fmt(g.playing)+' players'],['Recent update dates',updates,g=>date(g.updatedAt)]];
 return <><section className="card suite-study"><h2>Weekly briefing</h2><small>Rolling snapshot assembled now, not a previously saved report. Weekly change means today's average versus the same day last week in DevStack's sampled top-playing chart.</small><State s={s}/>{s.data?.historyUnavailable&&<p>Measured weekly data unavailable; recent creation and update records may still be shown.</p>}<Metrics items={[[ 'Comparable weekly games',fmt(weekly.length),s.data?.total?'/ '+fmt(s.data.total)+' tracked':''],['Recently created',fmt(launchRows(rows,7).length)],['Recently updated',fmt(rows.filter(g=>isNum(g.updatedAt)&&g.updatedAt<=Date.now()&&g.updatedAt>=Date.now()-604800000).length)]]}/></section>
 <div className="suite-weekly-grid">{sections.map(([title,list,format])=><section className="card suite-brief" key={title}><h3>{title}</h3>{list.length?list.map(g=><div key={g.id} className="suite-brief-row"><a href={title==='Recent update dates'?href('impact',g):'#game-'+g.id}>{g.name}</a><b>{format(g)}</b></div>):<small>No qualifying records available.</small>}</section>)}</div><section className="card suite-study"><h3>Share report</h3><div className="suite-row-actions"><button onClick={async()=>{try{await navigator.clipboard.writeText(report);setCopied('Report copied.');}catch{setCopied('Copy the text from the report below.');}}}>Copy report</button><button onClick={()=>{const blob=new Blob([report],{type:'text/plain;charset=utf-8'}),a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='bloxrank-weekly.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Download text</button></div>{copied&&<small role="status">{copied}</small>}<details><summary>Full shareable report</summary><textarea readOnly aria-label="Weekly report text" rows={12} value={report}/></details></section></>;
}
export default function Suite({param,live}){
 const parts=(param||'').split(':'),mode=tools.some(g=>g[0]===parts[0])?parts[0]:'overview',directId=validGameId(parts[1])?Number(parts[1]):null;
 const pool=useRemote('/api/suite?mode=pool'),rows=useMemo(()=>mergeSuiteRows([['provider',pool.data?.games||[]],['roblox',(live?.games||[]).map(g=>suiteGame(g,'roblox')).filter(Boolean)]]),[pool.data,live]);
 const [watchlist,setWatchlist]=useStored('suite-watch',[]),[rules,setRules]=useStored('suite-alert-rules',[]),[store,setStore]=useStored('suite-alert-state',{baselines:{},events:[]});
 const [prefs,setPrefs]=useStored('suite-discover',{...discoveryPresets.gems,preset:'gems',genre:'',server:0,sort:'rating'});
 const [notice,setNotice]=useState(''),[picked,setPicked]=useState(null);
 useEffect(()=>{setPicked(g=>g?.id===directId?g:null);},[mode,directId]);
 const chosen=useMemo(()=>picked||(directId?(rows.find(g=>g.id===directId)||{id:directId,name:'Game '+directId}):null),[picked,directId,rows]);
 const ids=watchlist.filter(g=>validGameId(g.id)).map(g=>g.id).sort((a,b)=>a-b).slice(0,12);
 const state=useRemote(['competitors','alerts'].includes(mode)&&ids.length?'/api/suite?mode=watch&ids='+ids.join(','):null);
 useEffect(()=>{if(!state.data?.games||!rules.length)return;const at=Date.parse(state.data.retrievedAt);if(!Number.isFinite(at))return;setStore(prev=>evaluateAlerts(rules,state.data.games.map(g=>({...g,name:g.name||watchlist.find(x=>x.id===g.id)?.name})),prev,at));},[state.data,rules,watchlist]);
 function remove(id){setWatchlist(x=>x.filter(g=>g.id!==id));setRules(x=>x.filter(r=>r.id!==id));setNotice('Removed from competitor watchlist.');}
 function watch(g,addOnly=false){if(!validGameId(g.id))return;const exists=watchlist.some(x=>x.id===g.id);if(exists){if(!addOnly)remove(g.id);else setNotice('Already in your watchlist.');return;}
  if(watchlist.length>=12){setNotice('Watchlist full — remove a game first.');return;}
  setWatchlist(x=>x.some(v=>v.id===g.id)?x:[...x,{id:g.id,placeId:g.placeId,name:g.name||'Game '+g.id}].slice(0,12));setNotice('Added to your competitor watchlist.');}
 function choose(g){setPicked(g);if(g)location.hash='suite='+mode+':'+g.id;else location.hash='suite='+mode;}
 function onDiscover(genre){setPrefs(x=>({...x,genre}));location.hash='suite=discover';}
 const props={rows,watch,watched:watchlist};
 return <div className="suite-page"><header className="suite-heading"><h1>{mode==='overview'?'Intelligence suite':label(mode)}</h1><p>{mode==='overview'?'Find opportunities, evaluate games and monitor the Roblox market.':tools.find(t=>t[0]===mode)?.[2]}</p></header>
 {mode!=='overview'&&<section className="suite-switch"><a className="section-link" href="#suite">← All tools</a><label><span>Switch intelligence tool</span><select aria-label="Switch intelligence tool" value={mode} onChange={e=>{location.hash=e.target.value==='overview'?'suite':'suite='+e.target.value;}}><option value="overview">All tools</option>{groups.map(([title,items])=><optgroup label={title} key={title}>{items.map(([id,name])=><option value={id} key={id}>{name}</option>)}</optgroup>)}</select></label></section>}
 {pool.busy&&<p className="suite-note" role="status">Loading growth signals. Available live games are shown first.</p>}{pool.error&&<div className="compact-notice">Growth provider unavailable. Some tools may have limited results. <button onClick={pool.retry}>Retry</button></div>}{notice&&<div className="compact-notice suite-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss message">Dismiss</button></div>}
 {mode==='overview'&&<><a className="card suite-home-link" href="#v5"><div><b>BloxRank V5 intelligence</b><small>Forecasts, economy, cloud workspace and AI research.</small></div><span>→</span></a><Metrics items={[[ 'Games in sample',fmt(rows.length)],['Rising 50%+',fmt(radarRows(rows,{min:100,max:100000000,growth:50}).length)],['Watched competitors',fmt(watchlist.length)],['Unread alerts',fmt((store.events||[]).filter(e=>!e.read).length)]]}/><div className="suite-tool-groups">{groups.map(([name,items])=><section key={name}><h2>{name}</h2><div className="suite-tool-grid">{items.map(([id,title,desc])=><a className="card suite-tool-card" href={href(id)} key={id}><b>{title}</b><small>{desc}</small><span aria-hidden="true">→</span></a>)}</div></section>)}</div></>}
 {mode==='radar'&&<Radar {...props}/>}
 {mode==='opportunity'&&<GenreResearch rows={rows} opportunity onDiscover={onDiscover}/>}
 {mode==='market'&&<GenreResearch rows={rows} onDiscover={onDiscover}/>}
 {mode==='discover'&&<Discovery {...props} prefs={prefs} setPrefs={setPrefs}/>}
 {mode==='launch'&&<Launch {...props} chosen={chosen} choose={choose}/>}
 {['impact','lifecycle'].includes(mode)&&<GameStudy key={mode} rows={rows} mode={mode} selected={chosen} choose={choose}/>}
 {mode==='competitors'&&<Competitors rows={rows} selected={chosen} watchlist={watchlist} watch={watch} onRemove={remove} state={state}/>}
 {mode==='alerts'&&<Alerts watchlist={watchlist} rules={rules} setRules={setRules} store={store} setStore={setStore} state={state}/>}
 {mode==='weekly'&&<Weekly rows={rows}/>}
 <PoolNotice pool={pool} rows={rows} live={live}/><small><a href="https://devstack.works/api-docs" target="_blank" rel="noreferrer">DevStack public game-stat sources</a> · BloxRank archive and live Roblox tools remain available.</small>
 </div>;
}
