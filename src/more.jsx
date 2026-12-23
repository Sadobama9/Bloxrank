import { useState } from 'react';
import {useRemote} from './remote.js';
import { List } from './pages.jsx';

const num = n => n.toLocaleString();

function Bars({ title, items }) {
  const max = Math.max(1, ...items.map(i => i[1]));
  return <section className="card"><h3>{title}</h3>{items.map(([label, v, note]) => <div className="bar" key={label}>
    <span>{label}</span><b>{note}</b><i style={{ width: `${(100 * v) / max}%` }} /></div>)}</section>;
}

export default function More({ page, data, favs, star }) {
  const games = data?.games || [];
  const [f, setF] = useState({ genre: '', players: '', rating: '' });
  const [pick, setPick] = useState(null);
  const trends=useRemote(page==='discover'?'/api/trends?range=1h':null);
  if (!data) return <p>No data yet. This page fills in after the first successful update.</p>;
  const genres = [...new Set(games.map(g => g.genre).filter(Boolean))].sort();
  const total = games.reduce((s, g) => s + g.playing, 0);

  if (page === 'discover') {
    const pool = games.filter(g => (!f.genre || g.genre === f.genre) && g.playing >= Number(f.players) && (!f.rating || (g.rating != null && g.rating >= Number(f.rating))));
    const moved = trends.data?.historyUnavailable?null:trends.data?.rows;
    const choose = () => { const others = pool.filter(g => g.id !== pick?.id); const from = others.length ? others : pool; setPick(from[Math.floor(Math.random() * from.length)]); };
    const playing = g => num(g.playing);
    return <div className="discover-page"><header className="page-heading"><h1>Discover</h1><p>Find something new to play.</p><a className="section-link" href="#lab">Explore Discovery Lab →</a></header>
      <div className="card discover-controls">
        <label className="discover-genre"><span>Genre</span><select aria-label="Genre" value={f.genre} onChange={e => { setF({ ...f, genre: e.target.value }); setPick(null); }}><option value="">All genres</option>{genres.map(x => <option key={x}>{x}</option>)}</select></label>
        {[['players', 'Min players'], ['rating', 'Min liked %']].map(([k, label]) => <label key={k}><span>{label}</span><input type="number" min="0" max={k==='rating'?100:undefined} aria-label={label} placeholder="Any" value={f[k]} onChange={e => { setF({ ...f, [k]: e.target.value }); setPick(null); }} /></label>)}
        <button className="surprise" onClick={choose} disabled={!pool.length}>Surprise me</button>
      </div>
      {!pool.length && <p>No tracked games match these filters.</p>}
      {pick && <div className="card hero">{pick.icon && <img src={pick.icon} alt="" />}<div><h3><a href={`#game-${pick.id}`}>{pick.name}</a></h3><small>{num(pick.playing)} playing</small><br /><a className="play" href={`https://www.roblox.com/games/${pick.placeId}`} target="_blank" rel="noreferrer">Play on Roblox</a></div></div>}
      <div className="cards discover-lists">
        {moved ? <List title="Trending · last hour" items={moved.filter(g => g.pct > 0&&(!(f.genre||f.players||f.rating)||pool.some(x=>x.id===g.id))).sort((a, b) => b.pct - a.pct)} show={g => `+${g.pct.toFixed(1)}%`} />
          : <section className="card"><h3>Trending</h3><p>{(trends.error||trends.data?.historyUnavailable) ? "Historical trends unavailable." : "Loading shared trends…"}</p></section>}
        <List title={`Popular: ${f.genre || 'all genres'}`} items={pool.slice().sort((a,b)=>b.playing-a.playing)} show={playing} />
        <List title="Highest rated" items={pool.filter(g => g.rating != null).sort((a, b) => b.rating - a.rating)} show={g => `${Math.round(g.rating)}%`} />
        <List title="Recently updated" items={pool.filter(g => g.updated).sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated))} show={g => new Date(g.updated).toLocaleDateString()} />
      </div></div>;
  }
  if (page === 'stats') {
    const share = v => `${((100 * v) / total).toFixed(1)}%`;
    const group = key => Object.entries(games.reduce((m, g) => { const k = g[key] || 'Unavailable'; m[k] = (m[k] || 0) + g.playing; return m; }, {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v, `${num(v)} (${share(v)})`]);
    return <><h1>Stats</h1><p>Shares are of players in tracked games only, not all of Roblox.</p><div className="cards wide">
      <Bars title="Player concentration" items={[1, 10, 25, 50, 100].map(n => { const v = games.slice(0, n).reduce((s, g) => s + g.playing, 0); return [n === 1 ? 'Top game' : `Top ${n}`, v, share(v)]; })} />
      <Bars title="Genres" items={group('genre')} /><Bars title="Most popular creators" items={group('creator')} />
    </div></>;
  }
  return <><h1>Watchlist</h1><p>Saved locally in this browser. No account or background monitoring.</p>{!favs.length&&<p>Tap a star to watch a game in this browser.</p>}<div className="cards">{favs.map(id=>{const g=games.find(x=>x.id===id);return <div className="card" key={id}><a href={`#game-${id}`}>{g?.name||`Game ${id}`}</a><b>{g?`${num(g.playing)} playing, #${g.rank}`:'Outside the current leaderboard'}</b><button onClick={()=>star(id)}>Remove</button></div>;})}</div></>;
}
