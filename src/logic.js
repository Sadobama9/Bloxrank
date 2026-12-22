export function view(games, { q, genre, sort, only }, favs) {
  const t = q.trim().toLowerCase();
  return games
    .filter(g => g.name.toLowerCase().includes(t) && (!genre || g.genre === genre) && (!only || favs.includes(g.id)))
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
}
// Keeps the previous ranks only when a genuinely newer snapshot arrives.
export function merge(old, data) {
  if (old && data.updatedAt < old.data.updatedAt) return old;
  if (!old || data.updatedAt === old.data.updatedAt) return { data, prev: old?.prev || null };
  return { data, prev: Object.fromEntries(old.data.games.map(g => [g.id, g.rank])) };
}
