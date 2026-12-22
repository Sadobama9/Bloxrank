export const met = (a, g) => (a.type === 'rank' ? g.rank <= a.target : g.playing >= a.target);
// Fires once when a milestone is crossed, and again only after it has been un-met.
export function check(alerts, games) {
  const fired = [];
  const next = alerts.map(a => {
    const g = games.find(x => x.id === a.game);
    if (!g) return a.type === 'rank' ? { ...a, met: false } : a;
    const is = met(a, g);
    if (is && !a.met) fired.push(`${g.name} reached ${a.type === 'rank' ? `rank #${g.rank}` : `${g.playing.toLocaleString()} players`}`);
    return { ...a, met: is };
  });
  return { next, fired };
}
