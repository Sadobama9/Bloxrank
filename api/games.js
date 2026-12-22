const CHARTS = 'https://apis.roblox.com/explore-api/v1';
const GAMES = 'https://games.roblox.com/v1/games';
const ICONS = 'https://thumbnails.roblox.com/v1/games/icons';
const KNOWN = ['top-playing-now', 'top-trending', 'up-and-coming', 'top-revisited', 'fun-with-friends'];
let cache = null, pool = null, pending = null, retryAt = 0;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const chunk = (a, n = 50) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function get(url, tries = 3) {
  for (let i = 0; ; i++) {
    let wait = 500 * 2 ** i, retry = true;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' } });
      if (r.ok) return await r.json();
      retry = r.status === 429 || r.status >= 500;
      const after = Number(r.headers.get('retry-after')) * 1000;
      if (after > 5000) retry = false; else if (after) wait = after;
      throw new Error(`Roblox returned ${r.status}`);
    } catch (e) {
      if (!retry || i >= tries - 1) throw e;
      await sleep(wait);
    }
  }
}

// Candidate universe IDs from every game chart Roblox currently lists. Kept 5 minutes.
async function discover() {
  if (pool && Date.now() - pool.at < 300000) return pool;
  const q = 'sessionId=bloxrank&device=computer&country=all';
  const ids = new Set(), charts = new Set(KNOWN), done = new Set();
  const add = (list = []) => list.forEach(g => g.universeId && ids.add(g.universeId));
  let token = '';
  try {
    for (let page = 0; page < 4; page++) {
      const d = await get(`${CHARTS}/get-sorts?${q}${token ? `&sortsPageToken=${encodeURIComponent(token)}` : ''}`);
      for (const s of d.sorts || []) if (s.games?.length) { charts.add(s.sortId); add(s.games); }
      if (!(token = d.nextSortsPageToken)) break;
    }
  } catch (e) { console.warn('get-sorts failed', e.message); }
  for (const id of charts) {
    try {
      add((await get(`${CHARTS}/get-sort-content?${q}&sortId=${encodeURIComponent(id)}`)).games);
      done.add(id);
    } catch (e) {
      if (id === 'top-playing-now') throw e; // without this chart the ranking would be wrong
    }
  }
  return (pool = { at: Date.now(), ids: [...ids], charts: done.size });
}

async function refresh() {
  const { ids, charts } = await discover();
  const found = new Map();
  for (const c of chunk(ids)) // sequential, to stay gentle on rate limits
    for (const g of (await get(`${GAMES}?universeIds=${c}`)).data) found.set(g.id, g);
  const top = [...found.values()].filter(g => Number.isFinite(g.playing) && g.rootPlaceId)
    .sort((a, b) => b.playing - a.playing).slice(0, 100);
  if (!top.length) throw new Error('Roblox returned no games');

  const votes = new Map(), icons = new Map();
  for (const c of chunk(top.map(g => g.id))) {
    await Promise.all([
      get(`${GAMES}/votes?universeIds=${c}`).then(d => d.data.forEach(v => votes.set(v.id, v))).catch(() => {}),
      get(`${ICONS}?universeIds=${c}&size=150x150&format=Png&isCircular=false`)
        .then(d => d.data.forEach(t => t.state === 'Completed' && icons.set(t.targetId, t.imageUrl))).catch(() => {}),
    ]);
  }
  return {
    updatedAt: new Date().toISOString(), candidates: found.size, charts,
    games: top.map((g, i) => {
      const v = votes.get(g.id), n = v ? v.upVotes + v.downVotes : 0;
      const genre = g.genre_l1 || g.genre;
      return {
        rank: i + 1, id: g.id, placeId: g.rootPlaceId, name: g.name, playing: g.playing, visits: g.visits,
        creator: g.creator?.name || 'Unknown', genre: genre && genre !== 'All' ? genre : null,
        rating: n ? (100 * v.upVotes) / n : null, icon: icons.get(g.id) || null,
      };
    }),
  };
}

export default async function handler(req, res) {
  try {
    if (!cache || Date.now() - Date.parse(cache.updatedAt) >= 60000) {
      if (Date.now() < retryAt) throw new Error('Waiting before retrying Roblox');
      pending ||= refresh().finally(() => { pending = null; });
      cache = await pending;
    }
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=60');
    res.status(200).json(cache);
  } catch (e) {
    if (Date.now() >= retryAt) retryAt = Date.now() + 30000;
    res.setHeader('Cache-Control', 'no-store');
    if (cache) res.status(200).json({ ...cache, stale: true });
    else res.status(502).json({ error: e.message });
  }
}
