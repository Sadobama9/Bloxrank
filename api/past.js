// Past daily player counts recorded by RoWatcher (CC BY 4.0, attribution shown on the page).
export function parse(text) {
  const csv = text.trim().startsWith('{') ? JSON.parse(text).csv : text;
  const [head = '', ...lines] = String(csv || '').trim().split(/\r?\n/);
  const cols = head.replace(/"/g, '').split(',');
  const [d, avg, min, max] = ['date', 'playing_avg', 'playing_min', 'playing_max'].map(c => cols.indexOf(c));
  if (d < 0 || avg < 0) throw new Error('Unexpected history format');
  return lines.map(l => l.replace(/"/g, '').split(',')).filter(c => c[avg])
    .map(c => ({ date: c[d].slice(0, 10), avg: Number(c[avg]), min: Number(c[min]), max: Number(c[max]) }));
}
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const id = q.get('id') || '';
  const days = Math.min(730, Math.max(1, Math.floor(Number(q.get('days'))) || 90));
  res.setHeader('Cache-Control', 'no-store');
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Invalid game ID' });
  try {
    const r = await fetch(`https://rowatcher.com/api/v1/games/${id}/history.csv?days=${days}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok && r.status !== 404) throw new Error(`RoWatcher returned ${r.status}`);
    const rows = r.ok ? parse(await r.text()) : [];
    // Daily figures, so cached for 12 hours to stay well inside RoWatcher's daily request limit.
    res.setHeader('Cache-Control', 's-maxage=43200, stale-while-revalidate=86400');
    res.status(200).json({ days: rows });
  } catch (e) { res.status(502).json({ error: e.message }); }
}
