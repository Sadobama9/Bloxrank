import {useState} from 'react';
import {useRemote} from './remote.js';
import Compare from './compare.jsx';
import Past from './past.jsx';
import Browse,{AnyGame} from './browse.jsx';
const num = n => (n == null ? 'n/a' : Math.round(n).toLocaleString());
const signed = n => (n > 0 ? '+' : '') + num(n);
const percent = n => (n == null ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = d => (d ? new Date(d).toLocaleDateString() : 'Unavailable');
const COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#facc15'];
export const share = url => (navigator.share ? navigator.share({ url }) : navigator.clipboard.writeText(url).then(() => alert('Link copied'))).catch(() => {});

function Picker({ value, set }) {
  return <div className="picker">{['1h','24h','7d'].map(k => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{k}</button>)}</div>;
}
// Lines break across gaps, so missing periods are never filled in.
export function Chart({ title, lines, field, span, invert, maxGap, format = when }) {
  const [at, setAt] = useState(null);
  const all = lines.flatMap(l => l.pts);
  if (all.length < 2) return <section><h3>{title}</h3><p>Not enough recorded data in this range ({all.length} points).</p></section>;
  const ts = all.map(p => p.t), vs = all.map(p => p[field]);
  const t0 = Math.min(...ts), t1 = Math.max(...ts), lo = Math.min(...vs), hi = Math.max(...vs);
  const x = t => 5 + (590 * (t - t0)) / (t1 - t0 || 1);
  const y = v => { const f = (v - lo) / (hi - lo || 1); return hi===lo?80:5 + 150 * (invert ? f : 1 - f); };
  const gap = maxGap ?? 6e5;
  const near = at == null ? null : ts.reduce((a, b) => (Math.abs(x(b) - at) < Math.abs(x(a) - at) ? b : a));
  return <section><h3>{title}</h3><small>{invert ? `Top #${lo}, bottom #${hi}` : `High ${num(hi)}, low ${num(lo)}`}</small>
    <div className="chart-legend">{lines.map((l,i)=><span key={l.name}><i style={{background:COLORS[i%COLORS.length]}}/>{l.name} ({l.pts.length} samples)</span>)}</div>
    <svg tabIndex={0} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();setAt(a=>e.key==='Home'?5:e.key==='End'?595:Math.max(5,Math.min(595,(a??300)+(e.key==='ArrowLeft'?-20:20))));}}} viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={title}
      onPointerDown={e => { const r = e.currentTarget.getBoundingClientRect(); setAt((600 * (e.clientX - r.left)) / r.width); }}>
      {lines.map((l, i) => <path key={l.name} stroke={COLORS[i]} d={l.pts.map((p, j) => `${j && p.t - l.pts[j - 1].t <= gap ? 'L' : 'M'}${x(p.t)} ${y(p[field])}h0`).join('')} />)}
      {lines.map((l,i)=>l.pts.map((p,j)=> (j===0||p.t-l.pts[j-1].t>gap)&&(!l.pts[j+1]||l.pts[j+1].t-p.t>gap)?<circle key={l.name+p.t} cx={x(p.t)} cy={y(p[field])} r={2.5} fill={COLORS[i]}/>:null))}
      {near != null && <path stroke="#777" d={`M${x(near)} 0V160`} />}
    </svg>
    <small>{format(t0)} to {format(t1)}</small>
    <small>{near == null ? 'Tap the chart or use arrow keys for values.' : `${format(near)}: ${lines.map(l => `${l.name} ${num(l.pts.find(p => p.t === near)?.[field])}`).join(', ')}`}</small>
  </section>;
}

export const List = ({ title, items, show }) => <section className="card"><h3>{title}</h3>
  {items.length ? <ol>{items.slice(0, 5).map(g => <li key={g.id}><a href={`#game-${g.id}`}>{g.name}</a><b>{show(g)}</b></li>)}</ol> : <p>None in this period.</p>}</section>;

export const credit=<p><small>Historical statistics by <a href="https://devstack.works" target="_blank" rel="noreferrer">DevStack</a> (updates approximately every 15 minutes). Live leaderboard statistics from Roblox.</small></p>;
export function TrendStatus({state,range}){return <div className="info">{state.busy&&<p>Loading shared historical trends…</p>}{state.error&&<p>Historical trends are temporarily unavailable. Live statistics are unaffected. <button onClick={state.retry}>Retry</button></p>}{state.data?.historyUnavailable&&<p>Historical comparison unavailable. Showing the official Roblox Top Trending chart instead. <button onClick={state.retry}>Retry</button></p>}{state.data&&!state.data.historyUnavailable&&<p>{state.data.covered} of {state.data.total} games in the provider’s current top chart have comparable data. {range==='7d'?"Today’s average versus the same day last week.":`Player-count change over ${range}, as reported by DevStack.`} Retrieved {when(Date.parse(state.data.retrievedAt))}.</p>}{credit}</div>;}
export default function Pages({page,param,data,status,favs,star,cmp,toggle}){
 const [range,setRange]=useState('24h');
 const trends=useRemote(['overview','trending'].includes(page)?`/api/trends?range=${range}`:null);
 const games=data?.games||[];
 if(page==='compare')return <Compare games={games} cmp={cmp} toggle={toggle} updatedAt={data?.updatedAt} stale={status==='Stale'}/>;
 if(page==='games')return <Browse key={param||'catalog'} param={param}/>;
 if(page.startsWith('place-'))return <AnyGame key={page} place={page.slice(6)} initialTab={param} favs={favs} star={star} cmp={cmp} toggle={toggle}/>;
 if(page.startsWith('game-')){const id=page.slice(5),g=games.find(x=>String(x.id)===id);return <AnyGame key={page} id={id} initialTab={param} initial={g} favs={favs} star={star} cmp={cmp} toggle={toggle}/>;}
 const moved=trends.data?.rows||[],top=(key,dir=1)=>moved.filter(g=>g[key]!=null&&g[key]*dir>0).sort((a,b)=>(b[key]-a[key])*dir);
 const total=games.reduce((s,g)=>s+g.playing,0),updated=games.filter(g=>g.updated).sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated));
 if(page==='overview'){
 const rated=games.filter(g=>g.rating!=null).sort((a,b)=>b.rating-a.rating)[0],fast=top('pct')[0],fall=top('pct',-1)[0];
 const cards=[['Tracked games',games.length||'Unavailable'],['Average players',games.length?num(total/games.length):'Unavailable'],['Top 10 share',total?`${(100*games.slice(0,10).reduce((s,g)=>s+g.playing,0)/total).toFixed(1)}%`:'Unavailable']];
 return <div className="overview-page"><header className="page-heading"><div className="eyebrow">Your Roblox dashboard</div><h1>Overview</h1><p>A quick look at what Roblox players are enjoying right now.</p></header>
 <section className="overview-hero"><div className="hero-top"><span className="eyebrow">Live player activity</span><span className="status-pill"><i className={status==='Live'?'online':''}/>{status}</span></div><div className="hero-number">{games.length?num(total):'Unavailable'}</div><p>Players across {games.length||'the'} tracked games{!games.length?' in our leaderboard':''}</p><a className="hero-link" href="#leaderboard">Explore leaderboard <span aria-hidden="true">→</span></a></section>
 <a className="card suite-home-link v5-home-link" href="#v5"><div><b>BloxRank V5</b><small>Forecasts, economy, creator workspace and AI research.</small></div><span aria-hidden="true">→</span></a><a className="card suite-home-link" href="#suite"><div><b>Intelligence suite</b><small>Discover breakout games, research competitors and follow market signals.</small></div><span aria-hidden="true">→</span></a><div className="overview-metrics">{cards.map(([k,v])=><div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
 <section className="overview-trends"><div className="section-heading"><div><div className="eyebrow">Game trends</div><h2>What's moving</h2></div><Picker value={range} set={setRange}/></div>
 <div className="movement-grid">{[['Fastest growing',fast,'positive'],['Biggest decline',fall,'negative']].map(([label,g,tone])=><article className="card movement" key={label}><small>{label}</small><b className={`movement-value ${tone}`}>{g?percent(g.pct):'—'}</b>{g?<a href={`#game-${g.id}`}>{g.name}</a>:<small>{trends.busy?'Loading trend…':'No comparable data'}</small>}</article>)}</div>
 {rated&&<div className="card highest-rated"><div><small>Highest rated · tracked games</small><a href={`#game-${rated.id}`}>{rated.name}</a></div><b>{Math.round(rated.rating)}%</b></div>}
 <a className="section-link" href="#trending">View all trends →</a>
 {(trends.busy||trends.error||trends.data?.historyUnavailable)&&<TrendStatus state={trends} range={range}/>}
 </section>
 {trends.data?.chart&&<List title="Roblox Top Trending" items={trends.data.chart} show={g=>g.playing==null?"Trending":`${num(g.playing)} playing`}/>}
 <details className="source-details"><summary>Data sources &amp; coverage</summary><p>Live totals cover tracked games, not all of Roblox. Trend rankings use the provider’s chart pool. Last live update: {data?when(Date.parse(data.updatedAt)):'Unavailable'}.</p>{trends.data&&!trends.data.historyUnavailable&&<p>{trends.data.covered} of {trends.data.total} games in the provider’s current top chart have comparable data. {range==='7d'?"Today’s average versus the same day last week.":`Player-count change over ${range}, as reported by DevStack.`} Retrieved {when(Date.parse(trends.data.retrievedAt))}.</p>}{credit}</details></div>;
 }
 if(page==='trending')return <><h1>Trending</h1><Picker value={range} set={setRange}/><TrendStatus state={trends} range={range}/><details><summary>How this works</summary><p>All history is supplied by the external provider, not collected by visitors. Absolute changes are approximate, derived from rounded percentage changes. Historical ranks and exact new chart entries are unavailable; weekly average changes cannot be converted into live player gains.</p></details><div className="cards wide">{trends.data?.chart&&<List title="Roblox Top Trending (current chart)" items={trends.data.chart} show={g=>g.playing==null?"Trending":`${num(g.playing)} playing`}/>}{trends.data&&!trends.data.historyUnavailable&&<><List title="Fastest growing (%)" items={top('pct')} show={g=>percent(g.pct)}/><List title="Biggest percentage declines" items={top('pct',-1)} show={g=>percent(g.pct)}/>{range!=='7d'&&<><List title="Estimated player gains" items={top('diff')} show={g=>`≈ ${signed(g.diff)}`}/><List title="Estimated player losses" items={top('diff',-1)} show={g=>`≈ ${signed(g.diff)}`}/></>}</>}<List title="Recently updated (live leaderboard)" items={updated} show={g=>date(g.updated)}/></div></>;
 return null;
}
