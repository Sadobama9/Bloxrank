import { useEffect, useState } from 'react';
import { Chart } from './pages.jsx';

const num = n => Math.round(n).toLocaleString();
const day = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

export default function Past({ id }) {
  const [span, setSpan] = useState(90);
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({});
    fetch(`/api/past?id=${id}&days=${span}`).then(async r => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (live) setState({ rows: d.days });
    }).catch(e => live && setState({ error: e.message || 'Request failed' }));
    return () => { live = false; };
  }, [id, span, attempt]);
  const { rows, error } = state;
  const pts = (rows || []).map(r => ({ t: Date.parse(`${r.date}T12:00:00`), ...r }));
  return <>
    <h2>Past players</h2>
    <div className="picker">{[30, 90, 365, 730].map(n => <button key={n} aria-pressed={n === span} onClick={() => setSpan(n)}>{n} days</button>)}</div>
    {!rows && !error && <p>Loading past data.</p>}
    {error && <p className="warn">Couldn’t load past data: {error}<button onClick={() => setAttempt(attempt + 1)}>Retry</button></p>}
    {rows && !rows.length && <p>No past data has been recorded for this game.</p>}
    {!!pts.length && <>
      <div className="cards">{[
        ['Recorded since', day(pts[0].t)], ['Days with data', pts.length],
        ['Highest', num(Math.max(...pts.map(p => p.max)))], ['Lowest', num(Math.min(...pts.map(p => p.min)))],
        ['Average of daily averages', num(pts.reduce((s, p) => s + p.avg, 0) / pts.length)],
      ].map(([k, v]) => <div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      <Chart title="Daily average players" field="avg" lines={[{ name: 'Average', pts }]} maxGap={1.5 * 864e5} format={day} />
    </>}
    <p><small>Past data by <a href="https://rowatcher.com" target="_blank" rel="noreferrer">RoWatcher</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</small></p>
  </>;
}
