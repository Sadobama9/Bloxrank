// Server-side daily averages (RoWatcher via /api/past) for trends that don't depend on this browser.
import { useEffect, useState } from 'react';
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);
export const BACK = { '24h': 1, '7d': 7, '30d': 30 };
let cache;
const load = () => {
  const today = iso(Date.now());
  if (cache?.today !== today) {
    try { cache = JSON.parse(localStorage.getItem('br-daily')); } catch {}
    if (cache?.today !== today) cache = { today, rows: {} };
  }
  return cache;
};
export function useDaily(ids) {
  const [, tick] = useState(0);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const key = [...ids].sort().join(); // rank changes alone don’t restart loading
  useEffect(() => {
    let live = true, failed = 0;
    const c = load(), queue = ids.filter(id => !c.rows[id]);
    setError('');
    const worker = async () => {
      while (live && queue.length && failed < 5) {
        const id = queue.shift();
        try {
          const r = await fetch(`/api/past?id=${id}&days=35`);
          const d = await r.json();
          if (!r.ok) throw new Error(d.error);
          c.rows[id] = d.days.map(x => ({ date: x.date, avg: x.avg }));
          try { localStorage.setItem('br-daily', JSON.stringify(c)); } catch {}
        } catch (e) { failed++; if (live) setError(e.message || 'Request failed'); }
        if (live) tick(n => n + 1);
      }
    };
    for (let i = 0; i < 4; i++) worker();
    return () => { live = false; };
  }, [key, attempt]);
  const { rows, today } = load();
  return { rows, today, error, loaded: ids.filter(id => rows[id]).length, retry: () => setAttempt(a => a + 1) };
}
// Compares the last complete day with the day "back" days before it.
export function dailyChanges(games, rows, back, today) {
  const last = games.flatMap(g => (rows[g.id] || []).map(r => r.date)).filter(d => d < today).sort().at(-1);
  if (!last) return null;
  const from = iso(Date.parse(last) - back * DAY);
  const at = (g, d) => rows[g.id]?.find(r => r.date === d)?.avg;
  const both = games.filter(g => at(g, last) != null && at(g, from) != null);
  const ranks = d => new Map([...both].sort((a, b) => at(b, d) - at(a, d)).map((g, i) => [g.id, i + 1]));
  const now = ranks(last), then = ranks(from);
  const list = games.filter(g => at(g, last) != null).flatMap(g => {
    const a = at(g, last), b = at(g, from);
    if (b != null) return [{ ...g, diff: a - b, pct: b >= 1000 ? (100 * (a - b)) / b : null, climb: then.get(g.id) - now.get(g.id) }];
    return rows[g.id].some(r => r.date < from) ? [] : [{ ...g, isNew: true }];
  });
  return { list, from, last, compared: both.length };
}
