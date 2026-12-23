export const navigation = [
  { title: 'Explore', items: [
    { id: 'overview', label: 'Overview', short: 'Home', icon: 'home' },
    { id: 'leaderboard', label: 'Leaderboard', short: 'Ranks', icon: 'trophy' },
    { id: 'games', label: 'Games', short: 'Games', icon: 'gamepad' },
    { id: 'trending', label: 'Trending', icon: 'trend' },
    { id: 'discover', label: 'Discover', icon: 'compass' },
  ] },
  { title: 'Analyze', items: [
    { id: 'analytics', label: 'Analytics', short: 'Analytics', icon: 'chart' },
    { id: 'compare', label: 'Compare', icon: 'compare' },
    { id: 'stats', label: 'Stats', icon: 'pie' },
  ] },
  { title: 'Community', items: [
    { id: 'players', label: 'Players', icon: 'user' },
    { id: 'groups', label: 'Groups', icon: 'users' },
  ] },
  { title: 'Your space', items: [{ id: 'watchlist', label: 'Watchlist', icon: 'star' }] },
];
export const navItems = navigation.flatMap(g => g.items);
export const quickNav = ['overview','leaderboard','games','analytics'].map(id => navItems.find(item=>item.id===id));
export function activeNav(page) { return /^(game|place)-/.test(page) ? 'games' : navItems.some(item=>item.id===page) ? page : 'overview'; }
