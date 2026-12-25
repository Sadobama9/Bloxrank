export const navigation = [
  {title:'Home',items:[{id:'overview',label:'Overview',short:'Home',icon:'home'}]},
  {title:'Explore',items:[{id:'games',label:'Games',short:'Explore',icon:'gamepad'},{id:'leaderboard',label:'Leaderboard',icon:'trophy'},{id:'trending',label:'Trending',icon:'trend'},{id:'discover',label:'Discover',icon:'compass'}]},
  {title:'Intelligence',items:[{id:'v5',label:'BloxRank V5',short:'Insights',icon:'chart'},{id:'suite',label:'Intelligence suite',icon:'chart'},{id:'analytics',label:'Analytics',icon:'chart'},{id:'lab',label:'Discovery Lab',icon:'compass'},{id:'studios',label:'Studios & developers',icon:'users'},{id:'market',label:'Market snapshot',icon:'pie'},{id:'compare',label:'Compare',icon:'compare'},{id:'stats',label:'Stats',icon:'pie'}]},
  {title:'Community',items:[{id:'players',label:'Players',short:'People',icon:'user'},{id:'groups',label:'Groups',icon:'users'}]},
  {title:'My Space',items:[{id:'watchlist',label:'My Space',short:'My space',icon:'star'},{id:'connection',label:'Roblox API Connection',icon:'user'}]},
];
export const navItems=navigation.flatMap(g=>g.items);
export const quickNav=['overview','games','v5','players','watchlist'].map(id=>navItems.find(i=>i.id===id));
export function activeNav(page){return /^(game|place)-/.test(page)?'games':navItems.some(i=>i.id===page)?page:page==='search'?'search':'overview';}
export function activeGroup(page){return navigation.find(g=>g.items.some(i=>i.id===activeNav(page)));}
