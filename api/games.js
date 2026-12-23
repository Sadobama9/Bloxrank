const CHARTS = 'https://apis.roblox.com/explore-api/v1';
const GAMES = 'https://games.roblox.com/v1/games';
const ICONS = 'https://thumbnails.roblox.com/v1/games/icons';
let cache = null, pool = null, pending = null, retryAt = 0, lastError = '';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const chunk = (a, n = 50) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function get(url, tries = 3) {
  for (let i = 0; ; i++) {
    let wait = 1500 * 2 ** i, retry = true;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' } });
      if (r.ok) return await r.json();
      retry = r.status === 429 || r.status >= 500;
      const after = Number(r.headers.get('retry-after')) * 1000;
      if (after > 10000) retry = false; else if (after) wait = after;
      throw new Error(`Roblox returned ${r.status} (${new URL(url).pathname})`);
    } catch (e) {
      if (!retry || i >= tries - 1) throw e;
      await sleep(wait);
    }
  }
}

// Candidates come from two chart requests, so Roblox is not hit with a burst. Kept 10 minutes.
export async function discover() {
  if (pool && Date.now() - pool.at < 600000) return pool;
  const q = 'sessionId=bloxrank&device=computer&country=all';
  const rows = new Map();
  const add = (list = []) => list.forEach(g => g.universeId && !rows.has(g.universeId) && rows.set(g.universeId, g.playerCount || 0));
  add((await get(`${CHARTS}/get-sort-content?${q}&sortId=top-playing-now`)).games);
  let charts = 1;
  try {
    for (const s of (await get(`${CHARTS}/get-sorts?${q}`)).sorts || [])
      if (s.games?.length && s.sortId !== 'top-playing-now') { charts++; add(s.games); }
  } catch (e) { console.warn('get-sorts failed', e.message); }
  const ids = [...rows.keys()].sort((x, y) => rows.get(y) - rows.get(x));
  return (pool = { at: Date.now(), ids, charts });
}

async function refresh() {
  const { ids, charts } = await discover();
  const found = new Map();
  for (const c of chunk(ids.slice(0, 150))) { // at most 3 requests, spaced out
    for (const g of (await get(`${GAMES}?universeIds=${c}`)).data) found.set(g.id, g);
    await sleep(500);
  }
  const top = [...found.values()].filter(g => Number.isFinite(g.playing) && g.rootPlaceId)
    .sort((a, b) => b.playing - a.playing).slice(0, 100);
  if (!top.length) throw new Error('Roblox returned no games');

  const votes = new Map(), icons = new Map();
  for (const c of chunk(top.map(g => g.id))) {
    try { (await get(`${GAMES}/votes?universeIds=${c}`, 2)).data.forEach(v => votes.set(v.id, v)); } catch {}
    try {
      (await get(`${ICONS}?universeIds=${c}&size=150x150&format=Png&isCircular=false`, 2))
        .data.forEach(t => t.state === 'Completed' && icons.set(t.targetId, t.imageUrl));
    } catch {}
  }
  return {
    updatedAt: new Date().toISOString(), candidates: ids.length, charts,
    games: top.map((g, i) => {
      const v = votes.get(g.id), n = v ? v.upVotes + v.downVotes : 0;
      const genre = g.genre_l1 || g.genre;
      return {
        rank: i + 1, id: g.id, placeId: g.rootPlaceId, name: g.name, playing: g.playing, visits: g.visits, favorites: g.favoritedCount,
        creator: g.creator?.name || 'Unknown', creatorId: g.creator?.id ?? null, creatorType: g.creator?.type ?? null, genre: genre && genre !== 'All' ? genre : null,
        description: (g.description || '').slice(0, 600), maxPlayers: g.maxPlayers, created: g.created, updated: g.updated,
        rating: n ? (100 * v.upVotes) / n : null, icon: icons.get(g.id) || null,
      };
    }),
  };
}

export default async function handler(req, res) {
  try {
    if (!cache || Date.now() - Date.parse(cache.updatedAt) >= 120000) {
      if (Date.now() < retryAt) throw new Error(lastError);
      pending ||= refresh().finally(() => { pending = null; });
      cache = await pending;
    }
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=60');
    res.status(200).json(cache);
  } catch (e) {
    if (Date.now() >= retryAt) { retryAt = Date.now() + 60000; lastError = e.message; }
    res.setHeader('Cache-Control', 'no-store');
    if (cache) res.status(200).json({ ...cache, stale: true });
    else res.status(502).json({ error: e.message });
  }
}
