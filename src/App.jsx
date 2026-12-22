import { useCallback, useEffect, useRef, useState } from 'react';
import Pages from './pages.jsx';
import { record } from './history.js';
import More from './more.jsx';
import { check } from './alerts.js';
import { view, merge } from './logic.js';

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const short = n => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function Move({ prev, g }) {
  if (!prev) return <small title="Needs two snapshots">–</small>;
  const d = prev[g.id] - g.rank;
  if (Number.isNaN(d)) return <small className="new">New</small>;
  if (!d) return <small>=</small>;
  return <small className={d > 0 ? 'up' : 'down'} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</small>;
}

export default function App() {
  const [snap, setSnap] = useState(() => load('br-snap', null));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [favs, setFavs] = useState(() => load('br-favs', []));
  const [f, setF] = useState({ q: '', genre: '', sort: 'playing', only: false });

  const [snaps, setSnaps] = useState([]);
  const [cmp, setCmp] = useState(() => load('br-cmp', []));
  const [hash, setHash] = useState(location.hash.slice(1));
  const page = hash.split('=')[0] || 'leaderboard';
  const running = useRef(false);
  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1); setHash(h); scrollTo(0, 0);
      if (h.startsWith('compare=')) setCmp(h.slice(8).split(',').map(Number).filter(Boolean).slice(0, 4));
    };
    read(); addEventListener('hashchange', read);
    record(null).then(setSnaps).catch(() => {});
    return () => removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    save('br-cmp', cmp);
    if (page === 'compare') history.replaceState(null, '', cmp.length ? `#compare=${cmp}` : '#compare');
  }, [cmp, page]);
  const toggle = id => setCmp(x => x.includes(id) ? x.filter(i => i !== id) : x.length < 4 ? [...x, id] : x);

  const [alerts, setAlerts] = useState(() => load('br-alerts', []));
  const [log, setLog] = useState(() => load('br-log', []));
  const [notify, setNotify] = useState(() => load('br-notify', false));
  const [fresh, setFresh] = useState(null);
  const [notice, setNotice] = useState('');
  const monitor = useRef(false);
  monitor.current = notify && alerts.length > 0;
  useEffect(() => save('br-alerts', alerts), [alerts]);
  useEffect(() => save('br-log', log), [log]);
  useEffect(() => save('br-notify', notify), [notify]);
  useEffect(() => { // only newly fetched, non-stale data can fire alerts
    if (!fresh || fresh.stale || Date.now() - Date.parse(fresh.updatedAt) > 180000) return;
    const { next, fired } = check(alerts, fresh.games);
    setAlerts(next);
    if (!fired.length) return;
    setLog(x => [...fired.map(text => ({ t: Date.now(), text })), ...x].slice(0, 50));
    setNotice(fired.join('. '));
    if (notify && window.Notification?.permission === 'granted')
      navigator.serviceWorker.ready.then(r => fired.forEach(body => r.showNotification('BloxRank', { body }))).catch(() => {});
  }, [fresh]);

  const refresh = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const r = await fetch('/api/games', { signal: AbortSignal.timeout(30000) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setSnap(old => { const next = merge(old, data); save('br-snap', next); return next; });
      setError('');
      setFresh(data);
      record(data).then(setSnaps).catch(() => {});
    } catch (e) { setError(e.message || 'Request failed'); }
    setBusy(false);
    running.current = false;
  }, []);
  useEffect(() => {
    const tick = () => { if (!document.hidden || monitor.current) refresh(); };
    refresh(); const t = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [refresh]);

  const data = snap?.data, games = data?.games || [];
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const star = id => setFavs(x => { const n = x.includes(id) ? x.filter(i => i !== id) : [...x, id]; save('br-favs', n); return n; });
  const stale = data && (error || data.stale || Date.now() - Date.parse(data.updatedAt) > 180000);
  const rows = view(games, f, favs);
  const max = Math.max(1, ...games.map(g => g.playing));
  const link = g => `https://www.roblox.com/games/${g.placeId}`;

  return (<>
    <nav><b>BloxRank</b>
      <span>{data ? `Updated ${new Date(data.updatedAt).toLocaleTimeString()}` : 'Connecting'}</span>
      <button onClick={refresh} disabled={busy}>{busy ? 'Refreshing' : 'Refresh'}</button>
      <div className="tabs">{['overview', 'leaderboard', 'games', 'trending', 'discover', 'compare', 'stats', 'watchlist'].map(t => <a key={t} href={`#${t}`} aria-current={page === t ? 'page' : undefined}>{t[0].toUpperCase() + t.slice(1)}{t === 'compare' && cmp.length ? ` (${cmp.length})` : ''}</a>)}</div></nav>
    <main>
      {page === 'leaderboard' && <header>
        <h1>Roblox games people are playing now</h1>
        {data && <p><strong>{games.reduce((s, g) => s + g.playing, 0).toLocaleString()}</strong> players across {games.length} ranked games</p>}
      </header>}
      {(error || stale) && <div className="warn" role="alert">
        {data ? 'This data is out of date. Showing the last successful snapshot.' : `Couldn’t load Roblox data: ${error}`}
        <button onClick={refresh}>Retry</button></div>}

      {notice && <div className="warn" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
      {['discover', 'stats', 'watchlist'].includes(page) ? <More key={hash} page={page} param={hash.split('=')[1]} data={data} snaps={snaps} favs={favs} star={star}
        alerts={alerts} setAlerts={setAlerts} log={log} clearLog={() => setLog([])} notify={notify} setNotify={setNotify} /> : page !== 'leaderboard' ? <Pages page={page} data={data} snaps={snaps} favs={favs} star={star} cmp={cmp} toggle={toggle}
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
        <span className="rank">{g.rank}<Move prev={snap.prev} g={g} /></span>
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
        {data && page === 'leaderboard' && <p>Coverage: the {games.length} busiest of {data.candidates} games found across {data.charts} Roblox charts (all countries, computer). Games missing from every chart are not counted, so this is not a guaranteed worldwide top 100. Rank arrows compare with your previous snapshot.</p>}
        <p>BloxRank is an unofficial fan project, not affiliated with or endorsed by Roblox Corporation.</p>
      </footer>
    </main>
  </>);
}
