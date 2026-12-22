import { useEffect, useState } from 'react';
import { share } from './pages.jsx';
import Past from './past.jsx';

const num = n => (n == null ? 'Unavailable' : Math.round(n).toLocaleString());
const date = d => (d ? new Date(d).toLocaleDateString() : 'Unavailable');
const get = async url => {
  const r = await fetch(url);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};
const credit = <p><small>Data by <a href="https://rowatcher.com" target="_blank" rel="noreferrer">RoWatcher</a>.</small></p>;
let saved = { search: '', sort: 'playing' }; // keeps your search when you come back

export default function Browse() {
  const [text, setText] = useState(saved.search);
  const [query, setQuery] = useState({ ...saved, page: 1 });
  const [s, setS] = useState({ games: [], busy: true });
  useEffect(() => {
    let live = true;
    saved = { search: query.search, sort: query.sort };
    setS(x => ({ games: query.page === 1 ? [] : x.games, busy: true }));
    get(`/api/catalog?${new URLSearchParams(query)}`).then(d => live && setS(x => {
      const have = new Set(x.games.map(g => g.id)), more = d.games.filter(g => !have.has(g.id));
      return { games: [...x.games, ...more], done: !more.length };
    })).catch(e => live && setS(x => ({ games: x.games, error: e.message || 'Request failed' })));
    return () => { live = false; };
  }, [query]);
  const find = () => setQuery({ ...query, search: text.trim(), page: 1 });
  return <><h1>All games</h1>
    <div className="tools">
      <input type="search" aria-label="Search all games" placeholder="Search all tracked games" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && find()} />
      <button onClick={find}>Search</button>
      <select aria-label="Sort by" value={query.sort} onChange={e => setQuery({ ...query, sort: e.target.value, page: 1 })}>
        <option value="playing">Players</option><option value="visits">Visits</option><option value="favorites">Favorites</option><option value="likeRatio">Like rating</option></select>
    </div>
    {s.games.map(g => <div className="card hero" key={g.id}>{g.icon && <img src={g.icon} alt="" loading="lazy" />}
      <div><a href={`#game-${g.id}`}><b>{g.name}</b></a><br /><small>by {g.creator}{g.genre && `, ${g.genre}`}</small><br /><em>{num(g.playing)} playing</em></div></div>)}
    {s.busy && <p>Loading games.</p>}
    {s.error && <p className="warn">Couldn’t load games: {s.error}<button onClick={() => setQuery({ ...query })}>Retry</button></p>}
    {!s.busy && !s.error && !s.games.length && <p>No tracked games match that search.</p>}
    {!s.busy && !s.error && !s.done && !!s.games.length && <button onClick={() => setQuery({ ...query, page: query.page + 1 })}>Load more</button>}
    {credit}</>;
}

export function AnyGame({ id, favs, star }) {
  const [s, setS] = useState({});
  useEffect(() => { let live = true; get(`/api/catalog?id=${id}`).then(d => live && setS(d)).catch(e => live && setS({ error: e.message })); return () => { live = false; }; }, [id]);
  const g = s.game;
  if (!g) return <p>{s.error ? `Couldn’t load this game: ${s.error}` : 'Loading game.'}</p>;
  const watch = () => {
    try { localStorage.setItem('br-names', JSON.stringify({ ...JSON.parse(localStorage.getItem('br-names') || '{}'), [g.id]: g.name })); } catch {}
    star(g.id);
  };
  const facts = [['Playing', num(g.playing)], ['Visits', num(g.visits)], ['Favorites', num(g.favorites)],
    ['Liked', g.rating == null ? 'Unavailable' : `${Math.round(g.rating)}%`], ['Genre', g.genre || 'Unavailable'], ['Subgenre', g.subgenre || 'Unavailable'],
    ['Created', date(g.created)], ['Tracked since', date(g.seen)], ['Last checked', date(g.checked)],
    ['Estimated monthly earnings', g.revenue == null ? 'Unavailable' : `$${g.revenue.toLocaleString()}${g.confidence ? ` (${g.confidence} confidence)` : ''}`]];
  return <><div className="hero">{g.icon && <img src={g.icon} alt="" />}<div><h1>{g.name}</h1><small>by {g.creator}</small></div></div>
    <div className="actions">
      <a className="play" href={`https://www.roblox.com/games/${g.placeId}`} target="_blank" rel="noreferrer">Play on Roblox</a>
      <button aria-pressed={favs.includes(g.id)} onClick={watch}>★ Favorite</button>
      <button onClick={() => share(location.href)}>Share</button>
    </div>
    <div className="cards">{facts.map(([k, v]) => <div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    <Past id={g.id} />
    {g.description && <p className="desc">{g.description}</p>}
    {credit}</>;
}
