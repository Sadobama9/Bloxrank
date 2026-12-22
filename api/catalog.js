// All games tracked by RoWatcher: list, search, sort and single-game lookup.
const BASE = 'https://rowatcher.com/api/v1/games';
const num = v => (v == null ? null : Number(v));
export const norm = g => ({
  id: Number(g.universeId), placeId: g.rootPlaceId, name: g.name, creator: g.creatorName || 'Unknown',
  playing: num(g.playing), visits: num(g.visits), favorites: num(g.favorites),
  rating: g.likeRatio == null ? null : Number(g.likeRatio) * 100,
  genre: g.genre && g.genre !== 'All' ? g.genre : null, subgenre: g.subgenre || null,
  icon: String(g.iconUrl || '').startsWith('https://') ? g.iconUrl : null,
  description: (g.description || '').slice(0, 1500), created: g.robloxCreatedAt, seen: g.firstSeen, checked: g.lastScraped,
  revenue: num(g.estimatedMonthlyRevenueUsd), confidence: g.revenueEstimate?.confidence || null,
});
export default async function handler(req, res) {
  const p = new URL(req.url, 'http://x').searchParams;
  const id = p.get('id');
  res.setHeader('Cache-Control', 'no-store');
  if (id && !/^\d+$/.test(id)) return res.status(400).json({ error: 'Invalid game ID' });
  const sort = ['playing', 'visits', 'favorites', 'likeRatio'].includes(p.get('sort')) ? p.get('sort') : 'playing';
  const q = new URLSearchParams({ page: String(Math.max(1, Math.floor(Number(p.get('page'))) || 1)), sort });
  const search = (p.get('search') || '').trim().slice(0, 80);
  if (search) q.set('search', search);
  try {
    const r = await fetch(id ? `${BASE}/${id}` : `${BASE}?${q}`, { signal: AbortSignal.timeout(8000) });
    if (id && r.status === 404) return res.status(404).json({ error: 'RoWatcher doesn’t track this game' });
    if (!r.ok) throw new Error(`RoWatcher returned ${r.status}`);
    const body = await r.json();
    const data = body.data ?? body;
    if (id ? !data?.universeId : !Array.isArray(data)) throw new Error('Unexpected response format');
    // Cached 10 minutes to stay inside RoWatcher's daily request limit.
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
    res.status(200).json(id ? { game: norm(data) } : { games: data.filter(g => !g.optedOut).map(norm) });
  } catch (e) { res.status(502).json({ error: e.message }); }
}
