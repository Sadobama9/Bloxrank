import { useEffect, useState } from 'react';
import { baseline, changes } from './history.js';
import { List } from './pages.jsx';
import { met } from './alerts.js';

const num = n => n.toLocaleString();
const read = () => { try { return JSON.parse(localStorage.getItem('br-names')) || {}; } catch { return {}; } };

function Bars({ title, items }) {
  const max = Math.max(1, ...items.map(i => i[1]));
  return <section className="card"><h3>{title}</h3>{items.map(([label, v, note]) => <div className="bar" key={label}>
    <span>{label}</span><b>{note}</b><i style={{ width: `${(100 * v) / max}%` }} /></div>)}</section>;
}

export default function More({ page, param, data, snaps, favs, star, alerts, setAlerts, log, clearLog, notify, setNotify }) {
  const games = data?.games || [];
  const [f, setF] = useState({ genre: '', players: '', rating: '' });
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState({ game: param || '', type: 'players', target: '' });
  const [msg, setMsg] = useState('');
  const names = { ...read(), ...Object.fromEntries(games.map(g => [g.id, g.name])) };
  useEffect(() => { try { localStorage.setItem('br-names', JSON.stringify(Object.fromEntries([...favs, ...alerts.map(a => a.game)].map(id => [id, names[id]])))); } catch {} });
  if (!data) return <p>No data yet. This page fills in after the first successful update.</p>;
  const genres = [...new Set(games.map(g => g.genre).filter(Boolean))].sort();
  const total = games.reduce((s, g) => s + g.playing, 0);

  if (page === 'discover') {
    const pool = games.filter(g => (!f.genre || g.genre === f.genre) && g.playing >= Number(f.players) && (!f.rating || (g.rating != null && g.rating >= Number(f.rating))));
    const moved = changes(games, baseline(snaps, 36e5, Date.parse(data.updatedAt)));
    const choose = () => { const others = pool.filter(g => g.id !== pick?.id); const from = others.length ? others : pool; setPick(from[Math.floor(Math.random() * from.length)]); };
    const playing = g => num(g.playing);
    return <><h1>Discover</h1>
      <div className="actions">
        <select aria-label="Genre" value={f.genre} onChange={e => { setF({ ...f, genre: e.target.value }); setPick(null); }}><option value="">All genres</option>{genres.map(x => <option key={x}>{x}</option>)}</select>
        {[['players', 'Min players'], ['rating', 'Min liked %']].map(([k, label]) => <input key={k} type="number" min="0" aria-label={label} placeholder={label} value={f[k]} onChange={e => { setF({ ...f, [k]: e.target.value }); setPick(null); }} />)}
        <button className="surprise" onClick={choose} disabled={!pool.length}>Surprise Me</button>
      </div>
      {!pool.length && <p>No tracked games match these filters.</p>}
      {pick && <div className="card hero">{pick.icon && <img src={pick.icon} alt="" />}<div><h3><a href={`#game-${pick.id}`}>{pick.name}</a></h3><small>{num(pick.playing)} playing</small><br /><a className="play" href={`https://www.roblox.com/games/${pick.placeId}`} target="_blank" rel="noreferrer">Play on Roblox</a></div></div>}
      <div className="cards">
        {moved ? <List title="Trending in the last hour" items={moved.filter(g => g.diff > 0).sort((a, b) => b.diff - a.diff)} show={g => `+${num(g.diff)}`} />
          : <section className="card"><h3>Trending</h3><p>Collecting data. Needs about an hour of history.</p></section>}
        <List title={`Popular: ${f.genre || 'all genres'}`} items={games.filter(g => !f.genre || g.genre === f.genre)} show={playing} />
        <List title="Highest rated" items={games.filter(g => g.rating != null).sort((a, b) => b.rating - a.rating)} show={g => `${Math.round(g.rating)}%`} />
        <List title="Recently updated" items={games.filter(g => g.updated).sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated))} show={g => new Date(g.updated).toLocaleDateString()} />
      </div></>;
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
  const add = () => {
    const a = { id: Date.now(), game: Number(form.game), type: form.type, target: Math.floor(Number(form.target)) };
    if (!a.game || !(a.target > 0)) return setMsg('Choose a game and enter a number above zero.');
    const g = games.find(x => x.id === a.game);
    setAlerts(x => [...x, { ...a, met: !!g && met(a, g) }]); setForm({ ...form, target: '' }); setMsg('');
  };
  const enable = async () => {
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setMsg('Notifications are blocked in your browser settings.');
      await navigator.serviceWorker.register('/sw.js'); setNotify(true); setMsg('');
    } catch { setMsg('This browser doesn’t support notifications.'); }
  };
  return <><h1>Watchlist</h1>
    {!favs.length && <p>Tap the star on any game to watch it.</p>}
    <div className="cards">{favs.map(id => { const g = games.find(x => x.id === id); return <div className="card" key={id}>
      {g ? <a href={`#game-${id}`}>{g.name}</a> : <a href={`#game-${id}`}>{names[id] || `Game ${id}`}</a>}
      <b>{g ? `${num(g.playing)} playing, #${g.rank}` : 'Outside the current top 100'}</b><button onClick={() => star(id)}>Remove</button></div>; })}</div>

    <h2>Alerts</h2>
    <div className="actions">
      <select aria-label="Game" value={form.game} onChange={e => setForm({ ...form, game: e.target.value })}><option value="">Choose a game</option>{games.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <select aria-label="Alert type" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="players">Players at least</option><option value="rank">Rank reaches</option></select>
      <input type="number" min="1" aria-label="Target" placeholder="Number" value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} />
      <button onClick={add}>Add alert</button>
      <button onClick={notify ? () => setNotify(false) : enable}>{notify ? 'Turn off notifications' : 'Enable notifications'}</button>
    </div>
    {msg && <p role="alert">{msg}</p>}
    <p>Alerts are checked only while BloxRank is open. Phones may pause background tabs. Nothing is sent after you close it.</p>
    {alerts.map(a => <div className="actions" key={a.id}><span>{names[a.game] || `Game ${a.game}`}: {a.type === 'rank' ? 'rank' : 'players'} {a.met ? '(reached)' : ''}</span>
      <input type="number" min="1" aria-label="Edit target" defaultValue={a.target} onBlur={e => { const target = Math.floor(Number(e.target.value)); const g = games.find(x => x.id === a.game);
        if (target > 0 && target !== a.target) setAlerts(x => x.map(y => y.id === a.id ? { ...a, target, met: !!g && met({ ...a, target }, g) } : y)); }} />
      <button onClick={() => setAlerts(x => x.filter(y => y.id !== a.id))}>Remove</button></div>)}

    <h2>Notification history</h2>
    {log.length ? <><ul>{log.map((n, i) => <li key={i}>{new Date(n.t).toLocaleString()}: {n.text}</li>)}</ul><button onClick={clearLog}>Clear history</button></> : <p>No alerts have fired yet.</p>}
  </>;
}
