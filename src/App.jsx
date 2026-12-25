import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import Pages from './pages.jsx';
import More from './more.jsx';
import Directory from './directory.jsx';
import Analytics from './analytics.jsx';
const Connection=lazy(()=>import('./connection.jsx'));
const Suite=lazy(()=>import('./suite.jsx'));
const V5=lazy(()=>import('./v5.jsx'));
import DiscoveryLab from './game-intelligence.jsx';
import {validId} from './intelligence.js';
import { view } from './logic.js';
import Navigation from './navigation.jsx';
import {PersonalProvider,useStored,MySpace} from './personal.jsx';
import Search from './search.jsx';
import {Studio,Market,ExportGames} from './studio.jsx';
import {navItems} from './navigation.js';

const short = n => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export default function App() {
  const [snap, setSnap] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [favs, setFavs] = useStored('games',[]);
  const [f, setF] = useState({ q: '', genre: '', sort: 'playing', only: false });

  
  const parseCompare = h => h.startsWith('compare=') ? [...new Set(h.slice(8).split(',').filter(validId).map(Number))].slice(0,4) : [];
  const [cmp, setCmp] = useState(()=>parseCompare(location.hash.slice(1)));
  const [hash, setHash] = useState(location.hash.slice(1));
  const requested = hash.split('=')[0] || 'overview';
  const page = navItems.some(i=>i.id===requested)||requested==='search'||/^(game|place)-\d+$/.test(requested)?requested:'overview';
  const directory = ['players','groups'].includes(page);
  const independent = directory || page==='search' || page==='games' || page==='connection' || page==='v5' || /^(game|place)-/.test(page);
  const running = useRef(false);
  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1); setHash(h); scrollTo(0, 0);
      if (h.startsWith('compare=')) setCmp(parseCompare(h));
    };
    read(); addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (page === 'compare') history.replaceState(null, '', cmp.length ? `#compare=${cmp}` : '#compare');
  }, [cmp, page]);
  const toggle = id => validId(id) && setCmp(x => x.includes(id) ? x.filter(i => i !== id) : x.length < 4 ? [...x, id] : x);

  const refresh = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const r = await fetch('/api/games', { signal: AbortSignal.timeout(30000) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setSnap({data});
      setError('');
    } catch (e) { setError(e.message || 'Request failed'); }
    setBusy(false);
    running.current = false;
  }, []);
  useEffect(() => {
    if(independent) return;
    const tick = () => { if (!document.hidden) refresh(); };
    refresh(); const t = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [refresh,independent]);

  const data = snap?.data, games = data?.games || [];
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const star = id => setFavs(x => { const n = x.includes(id) ? x.filter(i => i !== id) : [...x, id]; return n; });
  const stale = data && (error || data.stale || Date.now() - Date.parse(data.updatedAt) > 180000);
  const rows = view(games, f, favs);
  const max = Math.max(1, ...games.map(g => g.playing));
  const link = g => `https://www.roblox.com/games/${g.placeId}`;

  return (<PersonalProvider favs={favs} star={star}>
    <Navigation page={page} cmp={cmp.length} favs={favs.length} data={data} busy={busy} stale={!!stale} directory={independent} refresh={refresh}/>
    <main id="main-content" tabIndex={-1}>
      {page === 'leaderboard' && <header>
        <div className="eyebrow">Live rankings</div><h1>Leaderboard</h1>
        {data && <p><b>{games.reduce((s, g) => s + g.playing, 0).toLocaleString()}</b> players across {games.length} ranked games</p>}
      <ExportGames games={games} updatedAt={data?.updatedAt}/></header>}
      {!independent && (error || stale) && <div className="warn" role="alert">
        {data ? 'This data is out of date. Showing the last successful snapshot.' : `Couldn’t load Roblox data: ${error}`}
        <button onClick={refresh}>Retry</button></div>}

      {page==='v5'?<Suspense fallback={<p role="status">Loading V5 intelligence…</p>}><V5 param={hash.includes('=')?hash.slice(hash.indexOf('=')+1):undefined}/></Suspense>:page==='connection'?<Suspense fallback={<p role="status">Loading Roblox API Connection…</p>}><Connection key={hash} param={hash.split('=')[1]} cmp={cmp} toggle={toggle}/></Suspense>:page==='suite'?<Suspense fallback={<p role="status">Loading intelligence suite…</p>}><Suite param={hash.includes('=')?hash.slice(hash.indexOf('=')+1):undefined} live={data}/></Suspense>:page==='search'?<Search key={hash} param={hash.slice(7)}/>:page==='watchlist'?<MySpace games={games}/>:page==='studios'?<Studio data={data}/>:page==='market'?<Market data={data}/>:directory ? <Directory key={page} kind={page==='players'?'player':'group'} param={hash.split('=')[1]} /> : page === 'lab' ? <DiscoveryLab data={data} stale={!!stale} cmp={cmp} toggle={toggle}/> : page === 'analytics' ? <Analytics data={data} stale={!!stale}/> : ['discover', 'stats', 'watchlist'].includes(page) ? <More key={hash} page={page} param={hash.split('=')[1]} data={data} favs={favs} star={star} /> : page !== 'leaderboard' ? <Pages page={page} param={hash.includes('=')?hash.slice(hash.indexOf('=')+1):undefined} data={data} favs={favs} star={star} cmp={cmp} toggle={toggle}
        status={!data ? 'Unavailable' : stale ? 'Stale' : 'Live'} /> : <>
      <section className="podium" aria-label="Top three">
        {games.slice(0, 3).map(g => <a key={g.id} href={link(g)} target="_blank" rel="noreferrer">
          <i>{g.rank}</i>{g.icon && <img src={g.icon} alt="" />}<b>{g.name}</b><em>{g.playing.toLocaleString()} playing</em></a>)}
      </section>

      <div className="tools">
        <input type="search" aria-label="Search games" placeholder="Search games" value={f.q} onChange={e => set('q', e.target.value)} />
        <select aria-label="Sort by" value={f.sort} onChange={e => set('sort', e.target.value)}>
          <option value="playing">Active players</option><option value="visits">Total visits</option><option value="rating">Like rating</option></select>
        <select aria-label="Genre" value={f.genre} onChange={e => set('genre', e.target.value)}>
          <option value="">All genres</option>
          {[...new Set(games.map(g => g.genre).filter(Boolean))].sort().map(x => <option key={x}>{x}</option>)}</select>
        <button aria-pressed={f.only} onClick={() => set('only', !f.only)}>★ Watchlist ({favs.length})</button>
      </div>

      {!data && !error && Array.from({ length: 10 }, (_, i) => <div key={i} className="row skel" />)}
      {data && !rows.length && <p>No games match. Clear the search or filters, or star a game to watch it.</p>}
      <ol>{rows.map(g => <li key={g.id} className="row" style={{ '--share': `${(100 * g.playing) / max}%` }}>
        <span className="rank">{g.rank}</span>
        {g.icon ? <img src={g.icon} alt="" loading="lazy" /> : <span className="img" />}
        <div className="name"><b><a href={`#game-${g.id}`}>{g.name}</a></b><small>by {g.creator}{g.genre && `, ${g.genre}`}</small>
          <button className="mini" aria-pressed={cmp.includes(g.id)} onClick={() => toggle(g.id)}>{cmp.includes(g.id) ? 'Comparing' : '+ Compare'}</button></div>
        <span className="ccu">{g.playing.toLocaleString()}<small>playing</small></span>
        <span className="stat">{short(g.visits)}<small>visits</small></span>
        <span className="stat">{g.rating == null ? 'n/a' : `${Math.round(g.rating)}%`}<small>liked</small></span>
        <button aria-label={`Watch ${g.name}`} aria-pressed={favs.includes(g.id)} onClick={() => star(g.id)}>★</button>
        <a className="play" href={link(g)} target="_blank" rel="noreferrer" aria-label={`Play ${g.name} on Roblox`}>Play</a>
      </li>)}</ol>

      </>}

      <footer>
        {data && page === 'leaderboard' && <p>Coverage: the {games.length} busiest among up to 150 checked candidates from {data.candidates} games found across {data.charts} Roblox charts (all countries, computer). Games missing from every chart are not counted, so this is not a guaranteed worldwide top 100. Historical rank changes are not available from the current provider.</p>}
        <p>BloxRank is an unofficial fan project, not affiliated with or endorsed by Roblox Corporation.</p>
      </footer>
    </main>
  </PersonalProvider>);
}
