import { useState } from 'react';
import { RANGES, series, baseline, changes } from './history.js';
import Past from './past.jsx';
import { BACK, useDaily, dailyChanges } from './daily.js';
import Browse, { AnyGame } from './browse.jsx';

const num = n => (n == null ? 'n/a' : Math.round(n).toLocaleString());
const signed = n => (n > 0 ? '+' : '') + num(n);
const percent = n => (n == null ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = d => (d ? new Date(d).toLocaleDateString() : 'Unavailable');
const COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#facc15'];
export const share = url => (navigator.share ? navigator.share({ url }) : navigator.clipboard.writeText(url).then(() => alert('Link copied'))).catch(() => {});

function Picker({ value, set }) {
  return <div className="picker">{Object.keys(RANGES).map(k => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{k}</button>)}</div>;
}
// Lines break across gaps, so missing periods are never filled in.
export function Chart({ title, lines, field, span, invert, maxGap, format = when }) {
  const [at, setAt] = useState(null);
  const all = lines.flatMap(l => l.pts);
  if (all.length < 2) return <section><h3>{title}</h3><p>Collecting data. {all.length} snapshot in this range so far.</p></section>;
  const ts = all.map(p => p.t), vs = all.map(p => p[field]);
  const t0 = Math.min(...ts), t1 = Math.max(...ts), lo = Math.min(...vs), hi = Math.max(...vs);
  const x = t => 5 + (590 * (t - t0)) / (t1 - t0 || 1);
  const y = v => { const f = (v - lo) / (hi - lo || 1); return 5 + 150 * (invert ? f : 1 - f); };
  const gap = maxGap ?? (span > RANGES['24h'] ? 108e5 : 6e5);
  const near = at == null ? null : ts.reduce((a, b) => (Math.abs(x(b) - at) < Math.abs(x(a) - at) ? b : a));
  return <section><h3>{title}</h3><small>{invert ? `Top #${lo}, bottom #${hi}` : `High ${num(hi)}, low ${num(lo)}`}</small>
    <svg viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={title}
      onPointerDown={e => { const r = e.currentTarget.getBoundingClientRect(); setAt((600 * (e.clientX - r.left)) / r.width); }}>
      {lines.map((l, i) => <path key={l.name} stroke={COLORS[i]} d={l.pts.map((p, j) => `${j && p.t - l.pts[j - 1].t <= gap ? 'L' : 'M'}${x(p.t)} ${y(p[field])}h0`).join('')} />)}
      {near != null && <path stroke="#777" d={`M${x(near)} 0V160`} />}
    </svg>
    <small>{format(t0)} to {format(t1)}</small>
    <small>{near == null ? 'Tap the chart for values.' : `${format(near)}: ${lines.map(l => `${l.name} ${num(l.pts.find(p => p.t === near)?.[field])}`).join(', ')}`}</small>
  </section>;
}

export const List = ({ title, items, show }) => <section className="card"><h3>{title}</h3>
  {items.length ? <ol>{items.slice(0, 5).map(g => <li key={g.id}><a href={`#game-${g.id}`}>{g.name}</a><b>{show(g)}</b></li>)}</ol> : <p>None in this period.</p>}</section>;

export default function Pages({ page, data, snaps, status, favs, star, cmp, toggle }) {
  const [range, setRange] = useState('7d');
  const picks = (data?.games || []).filter(g => page === 'compare' ? cmp.includes(g.id) : page === 'overview' || page === 'trending');
  const long = !!BACK[range];
  const daily = useDaily(long ? picks.map(g => g.id) : []);
  if (page === 'games') return <Browse />;
  if (!data) return page.startsWith('game-') ? <AnyGame key={page} id={page.slice(5)} favs={favs} star={star} /> : <p>No data yet. This page fills in after the first successful update.</p>;
  const games = data.games, now = Date.parse(data.updatedAt), span = RANGES[range];
  const server = long && ['overview', 'trending', 'compare'].includes(page);
  const past = server ? dailyChanges(picks, daily.rows, BACK[range], daily.today) : null;
  const moved = server ? past?.list : changes(games, baseline(snaps, span, now));
  const top = (key, dir = 1) => (moved || []).filter(g => g[key] != null && g[key] * dir > 0).sort((a, b) => (b[key] - a[key]) * dir);
  const collecting = server ? <div className="info">
      {past && <p>Daily average players on {past.last} compared with {past.from}, for {past.compared} of {picks.length} games.</p>}
      {daily.loaded < picks.length && !daily.error && <p>Loading past data: {daily.loaded} of {picks.length} games.</p>}
      {daily.error && <p>Some past data didn’t load: {daily.error} <button onClick={daily.retry}>Retry</button></p>}
      {!past && daily.loaded === picks.length && !!picks.length && <p>No past data has been recorded for these games.</p>}
      <small>Past data by <a href="https://rowatcher.com" target="_blank" rel="noreferrer">RoWatcher</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</small>
    </div> : !moved && <p className="info">Still collecting for {range}. {snaps.length ? `History in this browser starts ${when(snaps[0].t)}.` : ''} Choose 24h, 7d or 30d for past data now.</p>;
  const total = games.reduce((s, g) => s + g.playing, 0);

  if (page === 'overview') {
    const rated = games.filter(g => g.rating != null).sort((a, b) => b.rating - a.rating)[0];
    const fast = top('pct')[0], fall = top('diff', -1)[0];
    const cards = [
      ['Players in tracked games', num(total)], ['Tracked games', games.length], ['Average players', num(total / games.length)],
      ['Highest rated', rated ? `${rated.name} (${Math.round(rated.rating)}%)` : 'n/a'],
      ['Fastest growing', fast ? `${fast.name} ${percent(fast.pct)}` : 'n/a'],
      ['Biggest decline', fall ? `${fall.name} ${signed(fall.diff)}` : 'n/a'],
      [server ? 'No data that far back' : 'New to the top 100', moved ? moved.filter(g => g.isNew).length : 'n/a'],
      ['Top 10 share of tracked players', `${((100 * games.slice(0, 10).reduce((s, g) => s + g.playing, 0)) / total).toFixed(1)}%`],
      ['Last update', when(now)], ['Data status', status],
    ];
    return <><h1>Overview</h1><Picker value={range} set={setRange} />{collecting}
      <div className="cards">{cards.map(([k, v]) => <div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      <p>These figures cover tracked games only, not all of Roblox.</p></>;
  }
  if (page === 'trending') {
    const updated = games.filter(g => g.updated).sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
    return <><h1>Trending</h1><Picker value={range} set={setRange} />{collecting}
      <details><summary>How this works</summary><p>24h, 7d and 30d compare daily average players from RoWatcher, with ranks among today’s top 100. 15m, 1h and 6h compare snapshots saved in this browser. Percentage growth needs at least 1,000 starting players.</p></details>
      {moved && <div className="cards wide">
        <List title="Fastest growing" items={top('pct')} show={g => percent(g.pct)} />
        <List title="Biggest gains" items={top('diff')} show={g => signed(g.diff)} />
        <List title="Biggest losses" items={top('diff', -1)} show={g => signed(g.diff)} />
        <List title="Rank climbers" items={top('climb')} show={g => `▲${g.climb}`} />
        <List title="Rank drops" items={top('climb', -1)} show={g => `▼${-g.climb}`} />
        <List title={server ? 'No data that far back' : 'New entries'} items={(moved || []).filter(g => g.isNew)} show={g => `#${g.rank}`} />
        <List title="Recently updated" items={updated} show={g => date(g.updated)} />
      </div>}
      {!moved && <div className="cards wide"><List title="Recently updated" items={updated} show={g => date(g.updated)} /></div>}</>;
  }
  if (page.startsWith('game-')) {
    const g = games.find(x => String(x.id) === page.slice(5));
    if (!g) return <AnyGame key={page} id={page.slice(5)} favs={favs} star={star} />;
    const pts = series(snaps, g.id, span, now), ps = pts.map(p => p.players);
    const all = series(snaps, g.id, RANGES['30d'], now);
    const growth = pts.length > 1 ? (100 * (ps.at(-1) - ps[0])) / ps[0] : null;
    const facts = [['Rank', `#${g.rank}`], ['Playing now', num(g.playing)], ['Visits', num(g.visits)], ['Liked', g.rating == null ? 'n/a' : `${Math.round(g.rating)}%`],
      ['Genre', g.genre || 'Unavailable'], ['Server size', g.maxPlayers || 'Unavailable'], ['Created', date(g.created)], ['Updated', date(g.updated)],
      ['Recorded peak', all.length ? num(Math.max(...all.map(p => p.players))) : 'n/a'], [`Lowest (${range})`, ps.length ? num(Math.min(...ps)) : 'n/a'],
      [`Average (${range})`, ps.length ? num(ps.reduce((a, b) => a + b, 0) / ps.length) : 'n/a'], ['Change in recorded range', percent(growth)]];
    return <><div className="hero">{g.icon && <img src={g.icon} alt="" />}<div><h1>{g.name}</h1><small>by {g.creator}</small></div></div>
      <div className="actions">
        <a className="play" href={`https://www.roblox.com/games/${g.placeId}`} target="_blank" rel="noreferrer">Play on Roblox</a>
        <button aria-pressed={favs.includes(g.id)} onClick={() => star(g.id)}>★ Favorite</button>
        <button aria-pressed={cmp.includes(g.id)} onClick={() => toggle(g.id)}>Compare</button>
        <button onClick={() => share(location.href)}>Share</button>
        <button onClick={() => { location.hash = `watchlist=${g.id}`; }}>Set alert</button>
      </div>
      <div className="cards">{facts.map(([k, v]) => <div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      <Past key={g.id} id={g.id} />
      <h2>Recorded in this browser</h2>
      <Picker value={range} set={setRange} />
      <Chart title="Players" field="players" span={span} lines={[{ name: 'Players', pts }]} />
      <Chart title="Rank" field="rank" span={span} invert lines={[{ name: 'Rank', pts }]} />
      {g.description && <p className="desc">{g.description}</p>}</>;
  }
  const picked = cmp.map(id => games.find(g => g.id === id)).filter(Boolean);
  const lines = picked.map(g => ({ name: g.name, pts: server ? (daily.rows[g.id] || []).filter(r => r.date < daily.today && r.date >= (past?.from || '')).map(r => ({ t: Date.parse(`${r.date}T12:00:00`), avg: r.avg })) : series(snaps, g.id, span, now) }));
  const rows = [['Players', g => g.playing, num], ['Rank', g => g.rank, v => `#${v}`, -1], ['Visits', g => g.visits, num],
    ['Liked', g => g.rating, v => (v == null ? 'n/a' : `${Math.round(v)}%`)],
    ['Recorded peak', g => { const p = series(snaps, g.id, RANGES['30d'], now); return p.length ? Math.max(...p.map(x => x.players)) : null; }, num],
    [`Growth (${range})`, g => moved?.find(m => m.id === g.id)?.pct, percent],
    [`Rank change (${range})`, g => moved?.find(m => m.id === g.id)?.climb, v => (v == null ? 'n/a' : signed(v))]].filter(r => !server || !r[0].startsWith('Rank change'));
  return <><h1>Compare</h1>
    <select aria-label="Add a game" value="" disabled={cmp.length >= 4} onChange={e => toggle(Number(e.target.value))}>
      <option value="">{cmp.length >= 4 ? 'Four games selected' : 'Add a game'}</option>
      {games.filter(g => !cmp.includes(g.id)).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
    {!picked.length ? <p>Pick up to four games here or from the leaderboard.</p> : <>
      <div className="scroll"><table><thead><tr><th />{picked.map((g, i) => <th key={g.id} style={{ color: COLORS[i] }}>{g.name}<button onClick={() => toggle(g.id)}>Remove</button></th>)}</tr></thead>
        <tbody>{rows.map(([label, get, fmt, dir = 1]) => {
          const vals = picked.map(get), known = vals.filter(v => v != null).map(v => v * dir);
          return <tr key={label}><th>{label}</th>{vals.map((v, i) => <td key={i} className={known.length > 1 && v != null && v * dir === Math.max(...known) ? 'best' : ''}>{fmt(v)}</td>)}</tr>;
        })}</tbody></table></div>
      <button onClick={() => share(location.href)}>Share comparison</button>
      <Picker value={range} set={setRange} />{collecting}
      <Chart title={server ? 'Daily average players' : 'Player trends'} field={server ? 'avg' : 'players'} span={span} lines={lines} maxGap={server ? 1.5 * 864e5 : undefined} /></>}
  </>;
}
