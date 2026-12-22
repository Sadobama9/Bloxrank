import assert from 'node:assert/strict';
import { view, merge } from './src/logic.js';
// Mock Roblox responses (test data only, never shipped to the site).
let down = false, limited = true;
globalThis.fetch = async url => {
  if (down) return new Response('', { status: 500 });
  const u = new URL(url), ids = (u.searchParams.get('universeIds') || '').split(',').map(Number);
  if (limited) { limited = false; return new Response('', { status: 429 }); }
  let body;
  if (u.pathname.endsWith('get-sorts')) body = { sorts: [{ sortId: 'top-trending', games: [{ universeId: 1 }, { universeId: 2 }] }] };
  else if (u.pathname.endsWith('get-sort-content')) body = { games: Array.from({ length: 120 }, (_, i) => ({ universeId: i + 1 })) };
  else if (u.pathname.endsWith('votes')) body = { data: ids.map(id => ({ id, upVotes: 3, downVotes: 1 })) };
  else if (u.pathname.endsWith('icons')) body = { data: [] };
  else body = { data: ids.map(id => ({ id, rootPlaceId: id + 1000, name: `G${id}`, playing: id, visits: 1000 - id })) };
  return Response.json(body);
};
const { default: handler } = await import('./api/games.js');
const call = async () => { const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; } }; await handler({}, r); return r; };

down = true; assert.equal((await call()).code, 502); down = false;
const later = Date.now() + 40000, real = Date.now; Date.now = () => later;
const { body } = await call();
assert.equal(body.games.length, 100);
assert.equal(new Set(body.games.map(g => g.id)).size, 100);
assert.deepEqual([body.games[0].playing, body.games[99].playing], [120, 21]);
assert.equal(body.games[0].placeId, 1120);
assert.equal(body.games[0].rating, 75);
down = true; Date.now = () => later + 400000;
assert.equal((await call()).body.stale, true); Date.now = real;

const f = { q: 'g12', genre: '', sort: 'visits', only: false };
assert.deepEqual(view(body.games, f, []).map(g => g.id), [120]);
assert.equal(view(body.games, { ...f, q: '' }, [])[0].id, 21);
const first = merge(null, body);
assert.equal(first.prev, null);
assert.equal(merge(first, { ...body, updatedAt: '9999' }).prev[120], 1);
console.log('All tests passed');
