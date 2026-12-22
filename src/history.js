// Browser-local history. One compact record per successful snapshot.
const DAY = 864e5, MIN = 1000;
export const RANGES = { '15m': 9e5, '1h': 36e5, '6h': 216e5, '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY };

// Cleanup: nothing older than 30 days, one snapshot per hour after 24 hours.
export function expired(times, now) {
  const hours = new Set();
  return times.filter(t => {
    if (now - t <= DAY) return false;
    const h = Math.floor(t / 36e5);
    if (now - t > 30 * DAY || hours.has(h)) return true;
    hours.add(h); return false;
  });
}
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('bloxrank', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('snaps', { keyPath: 't' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
export async function record(data) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction('snaps', 'readwrite'), s = tx.objectStore('snaps');
    let all = [];
    if (data && !data.stale) s.put({ t: Date.parse(data.updatedAt), g: data.games.map(g => [g.id, g.playing, g.rank, g.visits, g.rating]) });
    s.getAll().onsuccess = e => {
      const drop = new Set(expired(e.target.result.map(x => x.t), Date.now()));
      drop.forEach(t => s.delete(t));
      all = e.target.result.filter(x => !drop.has(x.t));
    };
    tx.oncomplete = () => { db.close(); ok(all); };
    tx.onabort = () => { db.close(); no(tx.error); };
  });
}
export const series = (snaps, id, span, now) => snaps.filter(s => now - s.t <= span).flatMap(s => {
  const r = s.g.find(x => x[0] === id);
  return r ? [{ t: s.t, players: r[1], rank: r[2] }] : [];
});
// The snapshot closest to "span ago", or null if none is close enough.
export function baseline(snaps, span, now) {
  const off = s => Math.abs(s.t - (now - span));
  const best = snaps.filter(s => s.t < now).sort((a, b) => off(a) - off(b))[0];
  return best && off(best) <= span / 4 ? best : null;
}
export function changes(games, base) {
  if (!base) return null;
  const old = new Map(base.g.map(r => [r[0], r]));
  return games.map(g => {
    const r = old.get(g.id);
    return r ? { ...g, diff: g.playing - r[1], pct: r[1] >= MIN ? (100 * (g.playing - r[1])) / r[1] : null, climb: r[2] - g.rank } : { ...g, isNew: true };
  });
}
