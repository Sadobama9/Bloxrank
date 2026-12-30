import assert from 'node:assert/strict';
import {view} from './src/logic.js';
import {historyPoints,roliRows} from './lib/providers.js';
import games from './api/games.js';
import catalog from './api/catalog.js';
import past from './api/past.js';
import trends from './api/trends.js';
// Fixtures only. No fixture is included in the deployed frontend or API response.
const realNow=Date.now;let now=realNow();Date.now=()=>now;
const realTimeout=globalThis.setTimeout;globalThis.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args);
let robloxDown=false,devDown=false,roliDown=false,limited=true;
const idRows=ids=>ids.map(id=>({id,rootPlaceId:id+1000,name:`G${id}`,playing:id,visits:1000-id,creator:{name:'Test',id:314,type:'Group'},favoritedCount:4}));
const sample=Array.from({length:100},(_,i)=>({universeId:i+1,placeId:i+1001,name:`G${i+1}`,playing:1000+i,change1h:10,change24h:-20,changeWeek:5}));
globalThis.fetch=async raw=>{const u=new URL(raw),p=u.pathname,ids=(u.searchParams.get('universeIds')||'').split(',').map(Number);
 if(u.hostname==='devstack.works'){if(devDown)return new Response('',{status:401});if(p.endsWith('/history'))return Response.json({points:[[Math.floor(now/1000)-3600,100,110],[Math.floor(now/1000)-900,150,170]]});if(p.includes('/lists/'))return Response.json({games:sample});if(p.endsWith('/games')||p.endsWith('/dashboard'))return Response.json({games:sample.filter(g=>u.searchParams.get('ids').split(',').includes(String(g.universeId)))});}
 if(u.hostname==='api.rolimons.com'){if(roliDown)return new Response('',{status:503});return Response.json({success:true,games:Object.fromEntries(Array.from({length:85},(_,i)=>[i+1001,[`Catalog ${i+1}`,i,'https://example.org/icon.png']]))});}
 if(robloxDown)return new Response('',{status:500});if(limited){limited=false;return new Response('',{status:429});}
 if(p.endsWith('/get-sorts'))return Response.json({sorts:[{sortId:'top-trending',games:[{universeId:1},{universeId:2}]}]});
 if(p.endsWith('/get-sort-content'))return Response.json({games:Array.from({length:120},(_,i)=>({universeId:i+1,name:`G${i+1}`,playerCount:i+1}))});
 if(p.endsWith('/universe'))return Response.json({universeId:Number(p.split('/').at(-2))-1000});
 if(p.endsWith('/votes'))return Response.json({data:ids.map(id=>({id,upVotes:3,downVotes:1}))});
 if(p.endsWith('/icons'))return Response.json({data:[]});return Response.json({data:idRows(ids)});
};
const call=async(handler,url)=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await handler({url},res);return res;};
const live=await call(games,'/api/games');assert.equal(live.code,200);assert.equal(live.body.games.length,100);assert.equal(new Set(live.body.games.map(g=>g.id)).size,100);assert.deepEqual([live.body.games[0].playing,live.body.games.at(-1).playing],[120,21]);assert.equal(live.body.games[0].placeId,1120);assert.equal(live.body.games[0].rating,75);assert.equal(live.body.games[0].creatorId,314);assert.equal(live.body.games[0].creatorType,'Group');
assert.deepEqual(view(live.body.games,{q:'g12',genre:'',sort:'playing',only:false},[]).map(g=>g.id),[120]);
const list=await call(catalog,'/api/catalog?page=2');assert.equal(list.code,200);assert.equal(list.body.coverage,85);assert.equal(list.body.games.length,30);assert.equal(list.body.games[0].playing,54);assert.equal((await call(catalog,'/api/catalog?search=Catalog%2085')).body.games.length,1);
const pick=await call(catalog,'/api/catalog?random=1');assert.equal(pick.code,200);assert.ok(pick.body.game.placeId>=1001);assert.equal(pick.headers['Cache-Control'],'no-store');const again=await call(catalog,`/api/catalog?random=1&exclude=${pick.body.game.placeId}`);assert.notEqual(again.body.game.placeId,pick.body.game.placeId);
const detail=await call(catalog,'/api/catalog?place=1001');assert.equal(detail.body.game.id,1);assert.equal(detail.body.game.placeId,1001);assert.equal(detail.body.game.creatorId,314);assert.equal((await call(catalog,'/api/catalog?id=foo')).code,400);
const h=await call(past,'/api/past?id=1&range=24h');assert.equal(h.code,200);assert.equal(h.body.points.length,2);assert.equal(h.body.points[1].players,150);assert.equal((await call(past,'/api/past?id=1&range=99d')).code,400);
for(const range of ['1h','24h','7d']){const t=await call(trends,`/api/trends?range=${range}`);assert.equal(t.code,200);assert.equal(t.body.covered,100);assert.equal(t.body.rows[0].pct,range==='1h'?10:range==='24h'?-20:5);if(range==='7d')assert.equal(t.body.rows[0].diff,null);}
now+=1000000;devDown=true;const noHist=await call(past,'/api/past?id=2&range=7d');assert.equal(noHist.code,502);const fallback=await call(trends,'/api/trends?range=24h');assert.equal(fallback.code,200);assert.equal(fallback.body.historyUnavailable,true);assert.equal(fallback.body.rows.length,0);assert.ok(fallback.body.chart.length);
roliDown=true;const fallbackCatalog=await call(catalog,'/api/catalog?random=1');assert.equal(fallbackCatalog.code,200);assert.match(fallbackCatalog.body.source,/fallback/);
robloxDown=true;now+=400000;assert.equal((await call(games,'/api/games')).body.stale,true);
assert.equal(historyPoints({points:[[1,999],['invalid',4]]}).length,0);assert.throws(()=>roliRows({success:false}));
Date.now=realNow;globalThis.setTimeout=realTimeout;console.log('Mock tests passed: leaderboard, deduplication, search, pagination, random/exclusion, detail, history, three trend periods, API 401 fallback, stale data, invalid input.');

// Player and group directory: separate mocks, including blocked optional fields.
const {default:directory}=await import('./api/directory.js');
let requests=0;
globalThis.fetch=async raw=>{requests++;const u=new URL(raw),p=u.pathname;
 if(u.hostname==='users.roblox.com'&&p==='/v1/users/search')return Response.json({data:[{id:42,name:'TestPlayer',displayName:'Test'}],nextPageCursor:'player-next'});
 if(u.hostname==='groups.roblox.com'&&p==='/v1/groups/search')return Response.json({data:[{id:77,name:'Test Group',memberCount:123}],nextPageCursor:'group-next'});
 if(u.hostname==='users.roblox.com'&&p==='/v1/users/42')return Response.json({id:42,name:'TestPlayer',displayName:'Test',created:'2020-01-01T00:00:00Z',description:'Public bio',hasVerifiedBadge:true,isBanned:false});
 if(u.hostname==='users.roblox.com'&&p==='/v1/users/404')return new Response('',{status:404});
 if(u.hostname==='users.roblox.com'&&p==='/v1/users/429')return new Response('',{status:429});
 if(u.hostname==='friends.roblox.com'){if(p.includes('followers'))return new Response('',{status:403});return Response.json({count:p.includes('followings')?0:10});}
 if(p==='/v2/users/42/groups/roles')return Response.json({data:[{group:{id:77,name:'Test Group',memberCount:123},role:{name:'Member'}}]});
 if(u.hostname==='groups.roblox.com'&&p==='/v1/groups/77')return Response.json({id:77,name:'Test Group',description:'Public group',memberCount:123,publicEntryAllowed:false,owner:{userId:42,username:'TestPlayer'}});
 if(p==='/v1/groups/77/roles')return Response.json({roles:[{id:88,name:'Member',memberCount:122}]});
 if(p==='/v2/users/42/games'||p==='/v2/groups/77/gamesV2')return Response.json({data:[{id:987,name:'Test game',rootPlace:{id:654},placeVisits:12}],nextPageCursor:'games-next'});
 if(p==='/v1/games')return Response.json({data:[{id:987,rootPlaceId:654,playing:5,visits:123,favoritedCount:4}]});
 if(u.hostname==='thumbnails.roblox.com'){const ids=u.searchParams.get('userIds')||u.searchParams.get('groupIds')||u.searchParams.get('universeIds');return Response.json({data:ids.split(',').map(i=>({targetId:Number(i),state:'Completed',imageUrl:'https://tr.rbxcdn.com/example.png'}))});}
 throw new Error('Unexpected mocked request '+raw);
};
const lookup=(kind,query)=>call(directory,`/api/directory?kind=${kind}&${query}`);
let d=await lookup('player','mode=search&q=Test');assert.equal(d.code,200);assert.equal(d.body.items[0].id,42);assert.equal(d.body.nextCursor,'player-next');assert.match(d.body.items[0].icon,/rbxcdn/);
d=await lookup('group','mode=search&q=Test%20Group');assert.equal(d.body.items[0].members,123);assert.equal(d.body.nextCursor,'group-next');
d=await lookup('player','id=42');assert.equal(d.code,200);assert.equal(d.body.counts.friends,10);assert.equal(d.body.counts.followers,null);assert.equal(d.body.counts.followings,0);assert.equal(d.body.groups[0].role,'Member');assert.equal(d.body.verified,true);
const before=requests;await lookup('player','id=42');assert.equal(requests,before+1);
d=await lookup('group','id=77');assert.equal(d.body.owner.id,42);assert.equal(d.body.open,false);assert.equal(d.body.roles[0].members,122);
for(const [kind,i] of [['player',42],['group',77]]){d=await lookup(kind,`mode=games&id=${i}`);assert.equal(d.code,200);assert.equal(d.body.items[0].placeId,654);assert.equal(d.body.items[0].playing,5);assert.equal(d.body.nextCursor,'games-next');}
assert.equal((await lookup('player','id=404')).code,404);assert.equal((await lookup('player','id=429')).code,429);assert.equal((await lookup('player','id=abc')).code,400);assert.equal((await lookup('group','mode=search&q=x')).code,400);assert.equal((await lookup('other','id=42')).code,400);
console.log('Directory mock tests passed: name search, pagination token, player profile, public counts, restricted optional data, group membership, group owner and roles, created games, root place ID, caching, 404, 429, invalid input.');
const {default:details}=await import('./api/details.js');
globalThis.fetch=async raw=>{const u=new URL(raw);if(u.pathname.includes('username-history'))return Response.json({data:[{name:'OldName'}],nextPageCursor:'next'});if(u.pathname.includes('followers'))return new Response('',{status:403});return Response.json({data:[{id:123,name:'Badge'}]});};
let extra=await call(details,'/api/details?kind=player&id=42&section=history');assert.equal(extra.body.items[0].name,'OldName');assert.equal(extra.body.nextCursor,'next');extra=await call(details,'/api/details?kind=player&id=42&section=followers');assert.equal(extra.body.items,null);assert.equal(extra.body.status,'restricted');assert.equal(extra.body.retryable,false);assert.equal((await call(details,'/api/details?kind=game&id=42&section=constructor')).code,400);assert.equal((await call(details,'/api/details?kind=game&id=42&section=badges')).body.items[0].id,123);console.log('Expanded details mock tests passed.');
let detailRequests=0;
globalThis.fetch=async raw=>{detailRequests++;const u=new URL(raw),p=u.pathname;
 if(p==='/v4/avatar/users/99'){assert.equal(u.searchParams.get('selectionTypes'),'AvatarModel');return Response.json({avatarModel:{assets:[{id:7,name:'Hat'}]}});}
 if(p==='/v2/avatar/users/99/outfits'){assert.equal(u.searchParams.get('itemsPerPage'),'25');assert.equal(u.searchParams.get('paginationToken'),'outfit-next');return Response.json({data:[{id:8,name:'Outfit'}],paginationToken:'more'});}
 if(p==='/game-passes/v1/universes/99/game-passes'){assert.equal(u.hostname,'apis.roblox.com');assert.equal(u.searchParams.get('pageToken'),'pass-next');assert.equal(u.searchParams.get('pageSize'),'25');return Response.json({gamePasses:[{id:10,price:50}],nextPageToken:'more-passes'});}
 if(p==='/v1/groups/99/roles/12/users')return Response.json({data:[{userId:77,username:'Member'}]});
 if(p==='/v1/groups/99/announcements')return Response.json({announcements:[{title:'News'}]});
 if(p.includes('relationships'))return new Response('',{status:404});
 if(p.includes('collectibles'))return new Response('',{status:429});
 if(p.includes('username-history'))return Response.json({unexpected:true});
 throw Error('Unexpected '+raw);
};
const more=(kind,section,query='')=>call(details,`/api/details?kind=${kind}&id=99&section=${section}${query}`);
for(const section of ['friends','followers','following']){const d=await more('player',section);assert.equal(d.body.status,'restricted');assert.equal(d.body.retryable,false);assert.match(d.body.official,/roblox.com\/users\/99/);}
assert.equal((await more('group','wall')).body.status,'retired');assert.equal((await more('group','forums')).body.status,'restricted');assert.equal(detailRequests,0);
assert.equal((await more('player','avatar')).body.items[0].avatarModel.assets[0].id,7);
assert.equal((await more('player','outfits','&cursor=outfit-next')).body.nextCursor,'more');
assert.equal((await more('game','passes','&cursor=pass-next')).body.nextCursor,'more-passes');
assert.equal((await more('group','members','&role=12')).body.items[0].userId,77);
assert.equal((await more('group','announcements')).body.items[0].title,'News');
assert.equal((await more('group','allies')).body.retryable,false);assert.equal((await more('player','collectibles')).body.retryable,true);assert.equal((await more('player','history')).body.items,null);
assert.equal((await more('group','members','&role=abc')).code,400);console.log('API migration and availability tests passed.');

// V2 analytics: calculation boundaries, coverage, missing values, and API routes.
const {gameScore,rankGames,summarizeHistory,normalizeEngagement}=await import('./lib/analytics.js');
const {default:analytics}=await import('./api/analytics.js');
const aGame={id:555,playing:999999,visits:100000,favorites:1000,rating:100};
assert.equal(gameScore(aGame,100).score,100);
assert.equal(gameScore({...aGame,favorites:null},100).score,null);
assert.equal(gameScore(aGame,null).score,null);
assert.equal(gameScore({...aGame,visits:0},100).score,null);
assert.equal(gameScore({playing:0,visits:100,favorites:0,rating:0},-100).score,0);
assert.equal(rankGames([aGame,{...aGame,id:556}], [{id:555,pct:20}]).length,1);
const t0=Date.now(),sHist=summarizeHistory([{t:t0-900000,players:100,peak:110},{t:t0-1800000,players:50},{t:t0+5000,players:999},{t:t0-90000000,players:999}], '24h',t0);
assert.equal(sHist.peak,110);assert.equal(sHist.mean,75);assert.equal(sHist.change,50);assert.equal(sHist.pct,100);assert.equal(sHist.pts.length,2);assert.ok(sHist.coverage<3);assert.equal(summarizeHistory([],'7d'),null);
assert.equal(normalizeEngagement({games:[{universeId:555,fullDays:7,visitsPerDay:0,sessionMin:10}]},555).visitsPerDay,0);
assert.equal(normalizeEngagement({games:[{universeId:556,fullDays:7,sessionMin:10}]},555),null);
assert.equal(normalizeEngagement({games:[{universeId:555,fullDays:0,sessionMin:10}]},555),null);
globalThis.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args);
let analyticsRequests=0;
globalThis.fetch=async raw=>{analyticsRequests++;const u=new URL(raw);assert.equal(u.hostname,'devstack.works');if(u.pathname.endsWith('/rising')){assert.equal(u.searchParams.get('window'),'24h');return Response.json({games:[{universeId:555,name:'Rise',playing:100,likeRatio:90,change24h:20},{universeId:555,name:'Duplicate'},{universeId:-1,name:'Invalid'}]});}if(u.pathname.endsWith('/new')||u.pathname.endsWith('/breakout'))return Response.json({games:[{universeId:555,name:'New'}]});if(u.pathname.endsWith('/game/555')){assert.equal(u.searchParams.get('type'),'universe');return Response.json({game:{universeId:555,name:'Rise',change24h:20}});}if(u.pathname.endsWith('/compare'))return Response.json({games:[{universeId:555,fullDays:7,visitsPerDay:500,sessionMin:8}]});throw Error('Unexpected analytics URL');};
const analyticsCall=q=>call(analytics,`/api/analytics?${q}`);
assert.equal((await analyticsCall('mode=list&list=unknown')).code,400);assert.equal((await analyticsCall('mode=game&id=abc')).code,400);assert.equal(analyticsRequests,0);
assert.equal((await analyticsCall('mode=list&list=rising&range=24h')).body.rows.length,1);
const cachedRequests=analyticsRequests;await analyticsCall('mode=list&list=rising&range=24h');assert.equal(analyticsRequests,cachedRequests);
for(const list of ['new','breakout'])assert.equal((await analyticsCall(`mode=list&list=${list}`)).code,200);
assert.equal((await analyticsCall('mode=game&id=555')).body.game.change24h,20);
assert.equal((await analyticsCall('mode=engagement&id=555')).body.engagement.sessionMin,8);
globalThis.setTimeout=realTimeout;
console.log('V2 analytics tests passed: scoring, missing data, history coverage, engagement validation, list deduplication, API validation and caching.');

const {navigation,quickNav,activeNav,navItems}=await import('./src/navigation.js');
assert.equal(new Set(navItems.map(i=>i.id)).size,17);
assert.deepEqual(navItems.map(i=>i.id).sort(),['overview','leaderboard','games','analytics','trending','discover','compare','stats','watchlist','players','groups','studios','market','lab','suite','connection','v5'].sort());
assert.deepEqual(quickNav.map(i=>i.id),['overview','games','v5','players','watchlist']);
assert.equal(activeNav('game-123'),'games');assert.equal(activeNav('place-123'),'games');assert.equal(activeNav('players'),'players');
console.log('Navigation model tests passed: all 17 routes, mobile shortcuts, nested game routes.');

const {directRoute,validId,studios,market,csv}=await import('./src/intelligence.js');
assert.equal(directRoute('https://www.roblox.com/games/123/test'),'place-123');
assert.equal(directRoute('https://www.roblox.com/users/42/profile'),'players=42');
assert.equal(directRoute('https://www.roblox.com/communities/77/test'),'groups=77');
assert.equal(directRoute('https://evil.example/games/123'),null);
assert.equal(validId('9007199254740992'),false);
const studioGames=[{id:1,creator:'Same',creatorId:22,creatorType:'Group',playing:50,visits:100,genre:'Action'},{id:2,creator:'Same',creatorId:22,creatorType:'User',playing:30,visits:200,genre:'Action'},{id:3,creator:'Same',creatorId:22,creatorType:'Group',playing:20,visits:null,genre:'Other'},{id:4,creator:'Unknown',playing:10,visits:12}];
const ss=studios(studioGames);assert.equal(ss.length,2);assert.equal(ss[0].playing.value,70);assert.equal(ss[0].visits.covered,1);assert.equal(ss[0].visits.value,100);assert.equal(market(studioGames).total,110);assert.equal(market(studioGames).genres[0].players,80);assert.equal(market([]).top10,null);assert.equal(csv([['=1+1','A"B',null,12]]),`"'=1+1","A""B","","12"`);
console.log('V3 intelligence tests passed: safe URL routing, creator identity, coverage, market share, CSV escaping.');

// V3.1: intelligence classifications, data confidence, score and discovery.
const {momentum,healthScore,historyConfidence,normalizedLines,discoveryRows,filterDiscovery}=await import('./lib/game-intelligence.js');
for(const [value,label] of [[50,'Breakout'],[49.9,'Rising'],[10,'Rising'],[9.9,'Stable'],[-9.9,'Stable'],[-10,'Cooling down'],[-30,'Falling'],[-100,'Falling'],[-101,'Unavailable'],[null,'Unavailable'],[NaN,'Unavailable']])assert.equal(momentum(value),label);
const clock=Date.now(),points=Array.from({length:96},(_,i)=>({t:clock-(95-i)*900000,players:100}));
assert.equal(historyConfidence(points,'24h',clock).complete,true);
assert.equal(historyConfidence(points.slice(0,72),'24h',clock).complete,false);
assert.equal(historyConfidence(points.slice(24),'24h',clock).complete,false);
assert.equal(historyConfidence([], '24h',clock).label,'Unavailable');
assert.equal(healthScore({rating:100,visits:10000,favorites:100},points,clock).score,82.5);
assert.equal(healthScore({rating:null,visits:10000,favorites:100},points,clock).score,null);
assert.equal(healthScore({rating:100,visits:10000,favorites:100},points.slice(-2),clock).score,null);
assert.equal(healthScore({rating:100,visits:0,favorites:0},points,clock).score,null);
const lines=[{name:'A',pts:points.slice(0,4)},{name:'B',pts:points.slice(1,4).map((p,i)=>({...p,players:10*(i+1)}))}];
const aligned=normalizedLines(lines,'24h');assert.equal(aligned.length,2);assert.equal(aligned[0].pts[0].index,100);assert.equal(aligned[1].pts.at(-1).index,300);
assert.equal(normalizedLines([{name:'zero',pts:[{t:1,players:0},{t:2,players:5}]}],'24h').length,0);
const dr=discoveryRows([{id:1,name:'A',playing:1000,rating:90,creatorType:'Group',creatorId:9},{id:2,name:'B',playing:1500,rating:95,creatorType:'Group',creatorId:9},{id:3,name:'C',playing:50000,rating:80}], [{id:1,name:'A',pct:50,change1h:2},{id:2,name:'B',pct:20},{id:3,name:'C',pct:-20}], [{id:4,name:'D',playing:200,rating:92,change24h:1,change1h:-2},{id:1,name:'duplicate',change24h:50}]);
assert.equal(dr.length,4);assert.equal(dr.find(g=>g.id===1).name,'A');assert.equal(filterDiscovery(dr,'gems').length,2);assert.equal(filterDiscovery(dr,'emerging').length,1);assert.equal(filterDiscovery(dr,'steady')[0].id,4);assert.equal(filterDiscovery(dr,'cooling')[0].id,3);assert.equal(filterDiscovery(dr,'studios').length,2);assert.equal(filterDiscovery(dr,'rated').length,3);
console.log('V3.1 Game Intelligence tests passed: thresholds, coverage and freshness, health score, normalized comparisons, discovery deduplication and studio identity.');

// V3.1.5: preserve strict studio matching while offering distinct, real related suggestions.
const {individualStudioSignals}=await import('./lib/game-intelligence.js');
const studioSignals=[
 {id:1,live:true,creatorType:'Group',creatorId:12,change24h:30},
 {id:2,live:true,creatorType:'Group',creatorId:12,change24h:12},
 {id:3,live:true,creatorType:'User',creatorId:12,change24h:25},
 {id:4,live:true,creatorType:'Group',creatorId:13,change24h:10},
 {id:5,live:false,creatorType:'Group',creatorId:14,change24h:70},
 {id:6,live:true,creatorType:'Group',creatorId:15,change24h:null},
 {id:7,live:true,creatorType:'Group',creatorId:16,change24h:9.99}
];
assert.deepEqual(filterDiscovery(studioSignals,'studios').map(g=>g.id),[1,2]);
assert.deepEqual(individualStudioSignals(studioSignals).map(g=>g.id),[3,4]);
assert.deepEqual(individualStudioSignals([]),[]);
console.log('V3.1.5 tests passed: related studio signals use verified identity and growth without counting them as qualifying studios.');

// V4: official Roblox experience search, cursor continuation and explicit tracked fallback.
const {normalizeExperienceSearch}=await import('./lib/experience-search.js');
const sg=(id,more={})=>({universeId:id,rootPlaceId:id+1000,name:`Public game ${id}`,playerCount:0,totalUpVotes:9,totalDownVotes:1,...more});
const searchResponse={searchResults:[{contentGroupType:'Game',contents:[sg(1001),sg(1001),sg(1002,{isSponsored:true}),sg(1003,{playerCount:null,totalUpVotes:null}),sg(-1)]},{contentGroupType:'User',contents:[sg(1004)]}],nextPageToken:'more-token'};
let normalized=normalizeExperienceSearch(searchResponse);assert.deepEqual(normalized.games.map(x=>x.id),[1001,1003]);assert.equal(normalized.games[0].playing,0);assert.equal(normalized.games[0].rating,90);assert.equal(normalized.games[1].rating,null);assert.equal(normalized.nextToken,'more-token');assert.throws(()=>normalizeExperienceSearch({unexpected:true}));
let searchCalls=0;
globalThis.fetch=async raw=>{const u=new URL(raw);if(u.pathname.endsWith('/omni-search')){
 searchCalls++;assert.match(u.searchParams.get('sessionId'),/^[a-f0-9-]{36}$/);
 if(u.searchParams.get('searchQuery')==='Catalog')return new Response('',{status:503});
 if(u.searchParams.get('pageToken')==='more-token')return Response.json({searchResults:[{contentGroupType:'Game',contents:[sg(1005)]}],nextPageToken:null});
 return Response.json(searchResponse);
 }if(u.hostname==='thumbnails.roblox.com')return Response.json({data:[{targetId:1001,state:'Completed',imageUrl:'https://tr.rbxcdn.com/icon'},{targetId:1003,state:'Completed',imageUrl:'https://bad.example/icon'}]});
 if(u.hostname==='api.rolimons.com')return Response.json({success:true,games:{1234:['Catalog one',1,null]}});
 throw Error('Unexpected search URL '+raw);
};
let sr=await call(catalog,'/api/catalog?mode=search&search=Fixture%20New');
assert.equal(sr.body.scope,'roblox');assert.equal(sr.body.games[0].icon,'https://tr.rbxcdn.com/icon');assert.equal(sr.body.games[1].icon,null);assert.equal(sr.body.nextCursor,'r:more-token');assert.equal(sr.body.coverage,null);
sr=await call(catalog,'/api/catalog?mode=search&search=Fixture%20New&cursor=r%3Amore-token');assert.equal(sr.body.games[0].id,1005);assert.equal(sr.body.done,true);
assert.equal((await call(catalog,'/api/catalog?mode=search&search=Fixture%20New&cursor=invalid')).code,400);
sr=await call(catalog,'/api/catalog?mode=search&search=Catalog');assert.equal(sr.body.scope,'fallback');assert.match(sr.body.notice,/tracked/);assert.ok(sr.body.games.length);
assert.equal((await call(catalog,'/api/catalog?mode=search&search=Catalog&cursor=r%3Abad')).code,502);
assert.equal(searchCalls,4);
console.log('V4 experience search tests passed: normalization, ads and duplicates, optional thumbnails, provider cursors, explicit fallback and page failure.');

// Public profile sections: filter creator identity, strip unexpected/private fields,
// expose thumbnails only from Roblox CDN, and validate inventory type and relationship row cursor.
let profileRequests=0;
globalThis.fetch=async raw=>{profileRequests++;const u=new URL(raw);
 if(u.pathname.endsWith('/search/items/details')){
  assert.equal(u.searchParams.get('CreatorTargetId'),'5432');assert.equal(u.searchParams.get('CreatorType'),'Group');
  return Response.json({data:[{id:91,name:'Public shirt',itemType:'Asset',creatorTargetId:5432,creatorType:'Group',price:10,email:'not-public@example.invalid'},{id:92,name:'Other creator',creatorTargetId:5432,creatorType:'User'},{id:93,name:'Wrong ID',creatorTargetId:9999,creatorType:'Group'}],nextPageCursor:'market-next'});
 }
 if(u.pathname.includes('/relationships/')){assert.equal(u.searchParams.get('model.startRowIndex'),'0');return Response.json({relatedGroups:[{id:12,name:'Partner'}],nextRowIndex:25,totalGroupCount:60});}
 if(u.pathname.includes('/inventory/8'))return new Response('',{status:403});
 if(u.pathname==='/v1/assets')return Response.json({data:[{targetId:91,state:'Completed',imageUrl:'https://tr.rbxcdn.com/item'}]});
 throw Error('Unexpected profile URL '+raw);
};
let prof=await call(details,'/api/details?kind=group&id=5432&section=marketplace');
assert.equal(prof.body.items.length,1);assert.equal(prof.body.items[0].email,undefined);assert.equal(prof.body.items[0].price,10);assert.equal(prof.body.images['item:91'],'https://tr.rbxcdn.com/item');assert.equal(prof.body.nextCursor,'market-next');
prof=await call(details,'/api/details?kind=group&id=5432&section=allies');assert.equal(prof.body.items[0].id,12);assert.equal(prof.body.nextCursor,'25');
prof=await call(details,'/api/details?kind=player&id=5432&section=inventory&assetType=8');assert.equal(prof.body.status,'restricted');
const pre=profileRequests;
assert.equal((await call(details,'/api/details?kind=player&id=5432&section=inventory&assetType=999')).code,400);
assert.equal((await call(details,'/api/details?kind=group&id=5432&section=allies&cursor=notnumeric')).code,400);
assert.equal((await call(details,'/api/details?kind=player&id=5432&section=presence')).body.status,'restricted');
assert.equal((await call(details,'/api/details?kind=group&id=5432&section=social')).body.status,'restricted');
assert.equal(profileRequests,pre);
console.log('V4 player and community tests passed: verified creator items, safe public fields, thumbnails, relationships, inventory validation and restricted access.');

// V4.1: every valid public universe can be analyzed, regardless of leaderboard membership.
const {intelligence,resolvedGrowth}=await import('./lib/scoring.js');
const now41=Date.now(),h41=Array.from({length:96},(_,i)=>({t:now41-(95-i)*900000,players:100+i}));
assert.equal(resolvedGrowth(null,h41,now41).classification,'Breakout');
assert.equal(resolvedGrowth(null,h41.slice(-2),now41).classification,'Unavailable');
assert.equal(resolvedGrowth({change24h:0},h41,now41).classification,'Stable');
const g41={playing:1000,visits:10000,favorites:100,rating:90};
assert.equal(intelligence(g41,{change24h:55},h41,now41).score,gameScore(g41,55).score);
assert.ok(intelligence(g41,null,h41,now41).health.score!==null);
assert.equal(intelligence(g41,null,[],now41).score,null);
let scanCalls=0;
globalThis.fetch=async raw=>{
 scanCalls++;const u=new URL(raw);
 if(u.hostname==='games.roblox.com'&&u.pathname==='/v1/games')return Response.json({data:[{id:654321,rootPlaceId:654322,name:'Outside charts',playing:1000,visits:10000,favoritedCount:100,creator:{id:77,type:'Group',name:'Studio'}},{id:654323,rootPlaceId:654324,name:'Untracked history',playing:20,visits:10000,favoritedCount:0}]});
 if(u.hostname==='games.roblox.com'&&u.pathname==='/v1/games/votes')return Response.json({data:[{id:654321,upVotes:9,downVotes:1},{id:654323,upVotes:1,downVotes:1}]});
 if(u.hostname==='devstack.works'&&u.pathname==='/api/games')return Response.json({games:[{universeId:654321,change24h:55,change1h:2},{universeId:999999,change24h:999}]});
 if(u.pathname.includes('/recommendations/')){assert.equal(u.searchParams.get('MaxRows'),'15');assert.equal(u.searchParams.get('IsTruncatedResultsEnabled'),'false');return Response.json({games:[{id:654323,name:'Related'}],nextPaginationKey:'next-recommendation'});}
 throw Error('Unexpected scan URL '+raw);
};
assert.equal((await analyticsCall('mode=scan&ids=bad')).code,400);
assert.equal((await analyticsCall('mode=scan&ids='+Array.from({length:51},(_,i)=>i+1).join(','))).code,400);
assert.equal(scanCalls,0);
globalThis.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args);
let scanned=await analyticsCall('mode=scan&ids=654323,654321,654321');assert.equal(scanned.code,200);assert.equal(scanned.body.rows.length,2);
assert.equal(scanned.body.rows[0].score,gameScore(g41,55).score);assert.equal(scanned.body.rows[0].momentum,'Breakout');assert.equal(scanned.body.rows[0].game.creatorId,77);
assert.equal(scanned.body.rows[1].score,null);assert.equal(scanned.body.rows[1].momentum,'Unavailable');
assert.equal(scanCalls,3);
const related41=await call(details,'/api/details?kind=game&id=654321&section=recommendations');
assert.equal(related41.body.items[0].id,654323);assert.equal(related41.body.nextCursor,'next-recommendation');
globalThis.setTimeout=realTimeout;
console.log('V4.1 tests passed: search-only scores, breakout signals, strong-history fallback, missing history, deduplicated batch requests, recommendation pagination.');

// V4.2: scrape only the advertised public game index; never follow arbitrary links.
const {parseGameIndex,permitsIndex,indexedRows,providerGame,mergeSearch,normalizeChanges}=await import('./lib/discovery-sources.js');
const sm='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
 '<url><loc>https://devstack.works/tracker/game?id=1001</loc><lastmod>2026-12-24</lastmod></url>'+
 '<url><loc>https://devstack.works/tracker/game?id=55555555</loc></url>'+
 '<url><loc>https://devstack.works/tracker/game?id=1001</loc></url>'+
 '<url><loc>https://bad.example/tracker/game?id=9</loc></url>'+
 '<url><loc>https://devstack.works/tracker/creator?id=3</loc></url>'+
 '<url><loc>https://devstack.works/tracker/game?id=9007199254740992</loc></url></urlset>';
const robots='User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: https://devstack.works/sitemap-games.xml';
assert.equal(permitsIndex(robots),true);
assert.equal(permitsIndex(robots+'\nDisallow: /sitemap-games.xml'),false);
assert.equal(permitsIndex('User-agent: *\nAllow: /'),false);
assert.throws(()=>parseGameIndex('<!DOCTYPE malicious>'+sm));
assert.deepEqual(parseGameIndex(sm).map(x=>x.placeId),[1001,55555555]);
const mapped=indexedRows(parseGameIndex(sm),[{placeId:1001,name:'Known',playing:0}]);assert.equal(mapped[0].playing,0);assert.equal(mapped[1].playing,null);assert.equal(mapped[1].indexOnly,true);
assert.equal(providerGame({universeId:1,placeId:2,name:'X',playing:0,likeRatio:101,icon:'https://bad.example/img'}).rating,null);
assert.equal(mergeSearch([{id:1,placeId:2,name:'Roblox'}],[{id:1,placeId:2,name:'Other'},{id:4,placeId:5,name:'New'}]).length,2);
assert.equal(normalizeChanges({universeId:11,changes:[{ts:Math.floor(Date.now()/1000)-60,kind:'update',impact:{before:20,after:40,pct:100,full:false}}]},11)[0].impact.full,false);
assert.throws(()=>normalizeChanges({universeId:12,changes:[]},11));
let sitemapCalls=0,providerSearchCalls=0,providerDetailCalls=0;
const devRow=(id,place,name)=>({universeId:id,placeId:place,name,playing:10,visits:100,favorites:2,likeRatio:95,change24h:12,trackedSince:Math.floor(Date.now()/1000)-3600});
globalThis.fetch=async raw=>{
 const u=new URL(raw),path=u.pathname;
 if(u.hostname==='devstack.works'){
  if(path==='/robots.txt'){sitemapCalls++;return new Response(robots);}
  if(path==='/sitemap-games.xml'){sitemapCalls++;return new Response(sm);}
  if(path==='/api/search'){providerSearchCalls++;return Response.json({games:[devRow(601,6011,'Duplicate'),devRow(602,6022,'Supplement')]});}
  if(path==='/api/stats')return Response.json({trackedGames:234,playingInTracked:5000,lastUpdate:Math.floor(Date.now()/1000)});
  if(path==='/api/game/601/changes')return Response.json({universeId:601,changes:[{ts:Math.floor(Date.now()/1000)-60,kind:'update',impact:{before:100,after:120,pct:20,full:true}}]});
  if(path.startsWith('/api/game/')){providerDetailCalls++;const id=Number(path.split('/').at(-1));return Response.json({game:devRow(id,id+1000,'Independent snapshot')});}
 }
 if(u.hostname==='api.rolimons.com')return Response.json({success:true,games:{1001:['Known',5,null]}});
 if(path.endsWith('/omni-search'))return Response.json({searchResults:[{contentGroupType:'Game',contents:[sg(601,{rootPlaceId:6011})]}],nextPageToken:u.searchParams.get('pageToken')?null:'42-next'});
 if(u.hostname==='thumbnails.roblox.com')return Response.json({data:[]});
 if(u.hostname==='games.roblox.com'&&path==='/v1/games'){const id=u.searchParams.get('universeIds');if(id==='1000001')return new Response('',{status:503});if(id==='1000002')return new Response('',{status:403});if(id==='1000003')return new Response('',{status:429});if(id==='1000004')return Response.json({data:[]});}
 throw Error('Unexpected V4.2 request '+raw);
};
globalThis.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args);
let webIndex=await call(catalog,'/api/catalog?mode=index&sort=unlisted');assert.equal(webIndex.code,200);assert.equal(webIndex.body.coverage,2);assert.equal(webIndex.body.unlisted,1);assert.equal(webIndex.body.games[0].placeId,55555555);
await call(catalog,'/api/catalog?mode=index&page=2');assert.equal(sitemapCalls,2);
let expanded=await call(catalog,'/api/catalog?mode=expanded&search=Fixture%20Expansion');
assert.equal(expanded.code,200);assert.deepEqual(expanded.body.games.map(x=>x.id),[601,602]);assert.equal(expanded.body.supplemented,1);assert.equal(providerSearchCalls,1);
await call(catalog,'/api/catalog?mode=expanded&search=Fixture%20Expansion&cursor=r%3A42-next');assert.equal(providerSearchCalls,1);
const fallback42=await call(catalog,'/api/catalog?id=1000001');assert.equal(fallback42.code,200);assert.equal(fallback42.body.game.fallback,true);assert.match(fallback42.body.source,/DevStack/);
const before42=providerDetailCalls;
for(const [id,code] of [[1000002,403],[1000003,429],[1000004,404]])assert.equal((await call(catalog,'/api/catalog?id='+id)).code,code);
assert.equal(providerDetailCalls,before42);
assert.equal((await analyticsCall('mode=game&id=601')).body.tracking.requested,true);
assert.equal((await analyticsCall('mode=coverage')).body.trackedGames,234);
assert.equal((await analyticsCall('mode=changes&id=601')).body.changes[0].impact.pct,20);
globalThis.setTimeout=realTimeout;
console.log('V4.2 tests passed: advertised sitemap policy and fixed-host extraction, cache, expanded search deduplication, independent fallback, restricted/rate-limited requests, provider tracking and changes.');

// V4.3: isolated persistent archive collector fixtures. No external service is called.
const {archiveRow,ArchiveBudget,runIndexer}=await import('./lib/archive-indexer.js');
const {archiveConfig,archiveRPC}=await import('./lib/archive-db.js');
const {default:archiveAPI}=await import('./api/archive.js');
const {default:indexerAPI}=await import('./api/indexer.js');
const raw43={universeId:100,placeId:200,name:'Archive sample',playing:0,visits:150,favorites:3,likeRatio:95};
assert.deepEqual(archiveRow(raw43),{id:100,placeId:200,name:'Archive sample',playing:0,visits:150,favorites:3,rating:95,genre:null});
assert.equal(archiveRow({...raw43,playing:-2}).playing,null);
assert.equal(archiveRow({...raw43,placeId:201},{universe_id:100,place_id:200,name:'Known'}),null);
assert.equal(archiveRow({universeId:100,playing:12},{universe_id:100,place_id:200,name:'Known'}).placeId,200);
assert.equal(archiveConfig({BLOXRANK_SUPABASE_URL:'https://attacker.example',BLOXRANK_SUPABASE_KEY:'x'.repeat(30)}),null);
assert.equal(archiveConfig({BLOXRANK_SUPABASE_URL:'https://test-project.supabase.co',BLOXRANK_SUPABASE_KEY:'x'.repeat(30)}).url,'https://test-project.supabase.co');
const ops43=[];
let claimed43=true,limit43=false,attempts43=[];
const write43=async(op,data={})=>{ops43.push([op,data]);if(op==='claim')return {claimed:claimed43,seedDue:true,runNumber:1};if(op==='seed')return {added:data.places.length};if(op==='pick')return {places:[2001,2002],games:[{universe_id:301,place_id:3001,name:'Stored'}]};if(op==='ingest')return {games:data.rows.length,saved:data.rows.filter(g=>g.playing!=null).length};return {};};
const budget43=()=>({requests:0,canRun(){return this.requests<10;},async read(path){this.requests++;attempts43.push(path);if(limit43){const e=Error('limited');e.status=429;e.retryAfter='7200';throw e;}
 if(path.includes('/lists/'))return {games:[raw43,raw43]};
 if(path==='/robots.txt')return 'User-agent: *\nAllow: /\nSitemap: https://devstack.works/sitemap-games.xml';
 if(path==='/sitemap-games.xml')return '<urlset><url><loc>https://devstack.works/tracker/game?id=2001</loc></url></urlset>';
 if(path==='/api/game/2001')return {game:{...raw43,universeId:201,placeId:2001}};
 if(path==='/api/game/2002'){const e=Error('Missing');e.status=404;throw e;}
 if(path==='/api/games?ids=301')return {games:[{universeId:301,playing:10},{universeId:999,playing:777}]};
 throw Error('Unexpected collector URL');}});
let job43=await runIndexer({write:write43,budget:budget43()});
assert.equal(job43.status,'ok');assert.equal(job43.seeded,1);assert.equal(job43.saved,3);assert.equal(job43.requests,7);
assert.ok(ops43.some(([o,d])=>o==='defer'&&d.places?.includes(2002)));
assert.ok(!ops43.flatMap(([o,d])=>o==='ingest'?d.rows:[]).some(x=>x.id===999));
claimed43=false;attempts43=[];job43=await runIndexer({write:write43,budget:budget43()});assert.equal(job43.status,'skipped');assert.equal(attempts43.length,0);
claimed43=true;limit43=true;job43=await runIndexer({write:write43,budget:budget43()});assert.equal(job43.status,'partial');assert.equal(job43.pausedSeconds,7200);assert.equal(job43.requests,1);
const b43=new ArchiveBudget({fetcher:async()=>{throw Error('Unexpected network');}});await assert.rejects(b43.read('/api/game/1?evil=true'));assert.equal(b43.requests,0);
const envNames43=['BLOXRANK_SUPABASE_URL','BLOXRANK_SUPABASE_KEY','BLOXRANK_INDEXER_ENABLED','CRON_SECRET'];
const savedEnv43=Object.fromEntries(envNames43.map(k=>[k,process.env[k]]));for(const k of envNames43)delete process.env[k];
assert.equal((await call(archiveAPI,'/api/archive?mode=status')).body.configured,false);
assert.equal((await call(archiveAPI,'/api/archive?mode=history&id=bad')).code,400);
const call43=async(h,url,headers={},method='GET')=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await h({url,headers,method},res);return res;};
assert.equal((await call43(indexerAPI,'/api/indexer')).body.status,'disabled');
process.env.BLOXRANK_INDEXER_ENABLED='true';process.env.CRON_SECRET='fixture-very-long-cron-secret';
assert.equal((await call43(indexerAPI,'/api/indexer')).code,401);
assert.equal((await call43(indexerAPI,'/api/indexer',{authorization:'Bearer '+process.env.CRON_SECRET})).code,503);
process.env.BLOXRANK_SUPABASE_URL='https://test-project.supabase.co';process.env.BLOXRANK_SUPABASE_KEY='sb_secret_fixture_value_1234567890';
const config43=archiveConfig();assert.equal(config43.enabled,true);
let rpcCalls43=0;
globalThis.fetch=async(raw,opts)=>{rpcCalls43++;assert.equal(new URL(raw).hostname,'test-project.supabase.co');assert.equal(opts.headers.apikey,config43.key);assert.ok(!opts.headers.Authorization);assert.equal(opts.redirect,'error');const args=JSON.parse(opts.body);
 if(raw.endsWith('/br43_read')){assert.equal(args.p_mode,'status');return Response.json({games:7,samples:3});}
 if(raw.endsWith('/br43_write')&&args.p_op==='claim')return Response.json({claimed:false});throw Error('Unexpected RPC');};
const api43=await call(archiveAPI,'/api/archive?mode=status');assert.equal(api43.body.games,7);assert.equal(api43.body.indexingEnabled,true);assert.ok(!JSON.stringify(api43.body).includes(config43.key));
assert.equal((await call43(indexerAPI,'/api/indexer',{authorization:'Bearer '+process.env.CRON_SECRET})).body.status,'skipped');
assert.equal(rpcCalls43,2);
for(const k of envNames43){if(savedEnv43[k]===undefined)delete process.env[k];else process.env[k]=savedEnv43[k];}
console.log('V4.3 tests passed: archive config, disabled mode, protected cron, bounded sources, deduplication, identity matching, unknown values, 404/defer, rate-limit cooldown, lease skip and private RPC.');
const S44=await import('./lib/intelligence-suite.js');
const suiteAPI=(await import('./api/suite.js')).default;
const d44=86400000,h44=3600000,at44=now;
const make44=(id,other={})=>({id,placeId:id+1000,name:'Suite '+id,genre:'Adventure',playing:1000,rating:95,change24h:60,change1h:10,createdAt:at44-8*d44,updatedAt:at44-d44,...other});
const norm44=S44.suiteGame({universeId:3,placeId:1003,name:'Valid',playing:0,likeRatio:0,created:(at44-3*d44)/1000,updated:new Date(at44-d44).toISOString()},'provider',at44);
assert.equal(norm44.playing,0);assert.equal(norm44.rating,0);assert.equal(norm44.updatedAt,at44-d44);
assert.equal(S44.suiteGame({id:0}),null);assert.equal(S44.timestamp(at44+2*d44,at44),null);assert.equal(S44.suiteGame({id:4,lastUpdate:at44},'provider',at44).updatedAt,null);
const merged44=S44.mergeSuiteRows([['rising',[make44(1),make44(2)]],['batch',[make44(1,{name:null,playing:2000}),make44(2,{placeId:9999}),make44(3,{placeId:1001})]],['roblox',[make44(1,{playing:555,visits:1234}),make44(4)]]]);
assert.deepEqual(merged44.map(g=>g.id),[1,2,4]);assert.equal(merged44[0].playing,2000);assert.equal(merged44[0].visits,1234);assert.equal(merged44[0].name,'Suite 1');
const cohort44=[make44(1),make44(2,{change24h:15,change1h:-5}),make44(3,{change24h:null}),make44(4,{playing:null}),make44(5,{change24h:0,genre:'RPG'}),make44(6,{createdAt:at44-d44,playing:200,change24h:30})];
assert.deepEqual(S44.radarRows(cohort44,{multi:true}).map(g=>g.id),[1,6]);assert.equal(S44.radarRows(cohort44).find(g=>g.id===2).signal,'Cooling after rise');
assert.equal(S44.genreMetrics(cohort44).find(g=>g.name==='RPG').score,null);assert.ok(S44.genreMetrics(cohort44).find(g=>g.name==='Adventure').score>=0);
assert.deepEqual(S44.launchRows(cohort44,7,at44).map(g=>g.id),[6]);
assert.deepEqual(S44.discoverMatches(cohort44,{...S44.discoveryPresets.gems,genre:'Adventure',age:7,server:0},at44).map(g=>g.id),[6]);
const pts44=Array.from({length:126},(_,i)=>({t:at44-21*d44+i*4*h44+1000,players:i<42?100:i<84?60:100}));
assert.equal(S44.lifecycle(pts44,make44(1),at44).stage,'Reviving');assert.equal(S44.lifecycle(pts44.slice(0,4),make44(1),at44).stage,'Insufficient history');
assert.equal(S44.windowStats([{t:at44-h44,players:0}],at44-d44,at44,at44).mean,null);
assert.equal(S44.launchMilestones(pts44,at44-21*d44,at44)[0].mean,100);assert.equal(S44.launchMilestones(pts44,at44-d44,at44)[3].pending,true);
assert.deepEqual(S44.eventImpact({impact:{before:0,after:10,full:false}}),{before:0,after:10,delta:10,pct:null,full:false});assert.equal(S44.eventImpact({impact:{before:null,after:5}}),null);
const rr44=[{key:'p',id:1,type:'players',threshold:500},{key:'u',id:1,type:'update'}];
let aa44=S44.evaluateAlerts(rr44,[make44(1)],{},at44);assert.equal(aa44.events.length,1);assert.equal(aa44.events[0].kind,'Already meets threshold');
aa44=S44.evaluateAlerts(rr44,[make44(1)],aa44,at44+1000);assert.equal(aa44.events.length,1);
aa44=S44.evaluateAlerts(rr44,[make44(1,{playing:100,updatedAt:at44})],aa44,at44+2000);assert.equal(aa44.events.length,2);assert.equal(aa44.events[0].type,'update');
aa44=S44.evaluateAlerts(rr44,[make44(1,{playing:900,updatedAt:at44})],aa44,at44+3000);assert.equal(aa44.events.length,3);assert.equal(aa44.events[0].kind,'Threshold crossed');
now=realNow()+3600000;Date.now=()=>now;globalThis.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args);
let paths44=[];
globalThis.fetch=async raw=>{const u=new URL(raw);assert.ok(['devstack.works','games.roblox.com'].includes(u.hostname));paths44.push(u.pathname+u.search);const r=(id,other={})=>({universeId:id,placeId:1000+id,name:'Game '+id,playing:1000,likeRatio:90,created:new Date(now-d44).toISOString(),genre:'Adventure',change24h:35,change1h:6,...other});
 if(u.hostname==='games.roblox.com')return Response.json({data:[{id:701,rootPlaceId:1701,name:'Official 701',playing:1234,updated:new Date(now-d44).toISOString()},{id:999,rootPlaceId:1999,name:'Unrequested'}]});
 if(u.pathname.endsWith('/top-playing-now'))return Response.json({games:[r(701),r(702,{change24h:null})]});
 if(u.pathname.endsWith('/rising'))return Response.json({games:[r(702,{change24h:null}),r(703)]});
 if(u.pathname.endsWith('/new'))return new Response('',{status:503});
 if(u.pathname.endsWith('/dashboard'))return Response.json({games:[{universeId:701,avg24:100,peak24:300,changeWeek:25},{universeId:999,playing:999}]});
 if(u.pathname.endsWith('/games'))return Response.json({games:[r(701),r(702),r(999)]});
 throw Error('Unexpected provider request '+raw);
};
const pool44=await call(suiteAPI,'/api/suite?mode=pool');
assert.equal(pool44.code,200);assert.equal(pool44.body.partial,true);assert.equal(pool44.body.games.length,3);assert.ok(pool44.body.unavailable.includes('new'));assert.equal(pool44.body.games.find(g=>g.id===702).change24h,35);assert.ok(paths44.length<=4);
const watch44=await call(suiteAPI,'/api/suite?mode=watch&ids=701,701');
assert.equal(watch44.code,200);assert.equal(watch44.body.games.length,1);assert.equal(watch44.body.games[0].changeWeek,25);assert.equal(watch44.body.games[0].avg24,100);assert.equal(watch44.body.games[0].name,'Official 701');assert.equal(watch44.body.games[0].playing,1234);
let calls44=paths44.length;assert.equal((await call(suiteAPI,'/api/suite?mode=watch&ids=bad')).code,400);assert.equal((await call(suiteAPI,'/api/suite?mode=pool&ids=1')).code,400);assert.equal(paths44.length,calls44);
assert.equal((await call43(suiteAPI,'/api/suite',{},'POST')).code,405);
console.log('V4.4 tests passed: normalization, partial pool and bounded batch, watch identity, radar, genre opportunity, discovery, creation milestones, lifecycle coverage, impact, alert deduplication and API validation.');

Date.now=realNow;globalThis.setTimeout=realTimeout;

// V4.4.1: real archive observation windows, browse without a keyword,
// portfolio validation, and consent-based badge access.
const {archiveChanges}=await import('./lib/archive-signals.js');
const {exploreIntelligence,expandStudios}=await import('./lib/explore-intelligence.js');
const t441=Date.now(),hour441=3600000;
const obs441=(id,t,playing)=>({universe_id:id,observed_at:new Date(t).toISOString(),playing});
let archive441=archiveChanges([obs441(1,t441-24*hour441,100),obs441(1,t441-1000,160),obs441(2,t441-17*hour441,100),obs441(2,t441,300),obs441(3,t441-24*hour441,0),obs441(3,t441,8),obs441(4,t441-48*hour441,100),obs441(4,t441-24*hour441,300),obs441(99,t441-24*hour441,50),obs441(99,t441,100)],[1,2,3,4],t441);
assert.equal(archive441.size,1);assert.equal(archive441.get(1).change24h,60);
const seed441=(id,more={})=>({id,placeId:id+1000,name:'Game '+id,playing:200,visits:20000,favorites:100,rating:90,change24h:30,creatorId:55,creatorType:'Group',...more});
const scan441=async ids=>({rows:ids.map(id=>({id,game:seed441(id),verifiedMetadata:true,change24h:50,change1h:7,growthSource:'DevStack growth'})),partial:false});
const archivePage441=async()=>({games:[seed441(1,{observedAt:new Date(t441).toISOString()}),seed441(2)],coverage:60,done:false});
const readDev441=async()=>({games:[{...seed441(2),universeId:2,likeRatio:90},{...seed441(3),universeId:3,likeRatio:90}]});
const discovered441=await exploreIntelligence('score',1,{readArchive:archivePage441,readDev:readDev441,scan:scan441});
assert.equal(discovered441.games.length,3);assert.equal(discovered441.nextPage,2);assert.equal(discovered441.archiveCoverage,60);assert.ok(discovered441.games.every(g=>g.score!==null));assert.equal(discovered441.games.find(g=>g.id===1).verifiedMetadata,true);
const added441=await expandStudios([{...seed441(1),live:true}],{portfolio:async(type,id)=>{assert.equal(type,'Group');assert.equal(id,55);return [seed441(2),seed441(3)];},scan:async ids=>({rows:ids.map(id=>({id,game:seed441(id,{creatorId:id===2?55:999}),verifiedMetadata:true,change24h:30})),partial:false})});
assert.equal(added441.portfolioGames,1);assert.equal(added441.studiosChecked,1);assert.ok(!added441.rows.some(g=>g.id===3));assert.equal((await import('./lib/game-intelligence.js')).filterDiscovery(added441.rows,'studios').length,2);
assert.equal((await call(analytics,'/api/analytics?mode=explore&view=unknown')).code,400);
const {authConfig,seal,unseal,makeState,stateHeader,readSession,sessionHeader}=await import('./lib/roblox-auth.js');
const authAPI=(await import('./api/roblox-auth.js')).default;
const env441={BLOXRANK_ROBLOX_CLIENT_ID:'12345678',BLOXRANK_ROBLOX_CLIENT_SECRET:'fixture-only-secret-not-real',BLOXRANK_ROBLOX_REDIRECT_URI:'https://example.com/api/roblox-auth',BLOXRANK_ROBLOX_SESSION_KEY:'ab'.repeat(32)};
const prev441=Object.fromEntries(Object.keys(env441).map(k=>[k,process.env[k]]));Object.assign(process.env,env441);
const config441=authConfig();assert.ok(config441);assert.equal(authConfig({...env441,BLOXRANK_ROBLOX_REDIRECT_URI:'https://example.com/other'}),null);
const sealed441=seal(config441,{token:'a-fixture-token',expires:Date.now()+50000},'session');
assert.equal(unseal(config441,sealed441,'state'),null);assert.equal(unseal(config441,sealed441.slice(0,20)+'xx'+sealed441.slice(22),'session'),null);assert.equal(unseal(config441,sealed441,'session',Date.now()+60000),null);
const cookie441=sessionHeader(config441,{token:'a-fixture-token',user:{subject:'9123456',displayName:'Fixture',username:'Fixture',profileUrl:'https://www.roblox.com/users/9123456/profile'},scopes:['openid','profile','user.inventory-item:read'],expires:Date.now()+50000},50).split(';')[0];
assert.equal(readSession({headers:{cookie:cookie441}},config441).token,'a-fixture-token');
let oauthCalls441=0;
globalThis.fetch=async(raw,opts)=>{
 const url=new URL(raw);
 if(url.pathname==='/oauth/v1/token'){oauthCalls441++;assert.equal(url.hostname,'apis.roblox.com');assert.equal(opts.redirect,'error');assert.equal(opts.body.get('client_secret'),env441.BLOXRANK_ROBLOX_CLIENT_SECRET);assert.match(opts.body.get('code_verifier'),/^[A-Za-z0-9_-]{43}$/);return Response.json({access_token:'fixture-session-access-token',token_type:'Bearer',expires_in:899,scope:'openid profile user.inventory-item:read',refresh_token:'must-not-persist'});}
 if(url.pathname==='/oauth/v1/userinfo'){assert.equal(opts.headers.Authorization,'Bearer fixture-session-access-token');return Response.json({sub:'9123456',name:'Fixture',preferred_username:'Fixture',profile:'https://www.roblox.com/users/9123456/profile',email:'not-persisted'});}
 if(url.pathname==='/cloud/v2/users/9123456/inventory-items'){assert.equal(url.hostname,'apis.roblox.com');assert.equal(opts.headers.Authorization,'Bearer a-fixture-token');assert.equal(opts.redirect,'error');assert.equal(url.searchParams.get('filter'),'badges=true');assert.equal(url.searchParams.get('maxPageSize'),'8');if(url.searchParams.get('pageToken'))assert.equal(url.searchParams.get('pageToken'),'next');return Response.json({inventoryItems:[{path:'users/9123456/inventory-items/private-receipt',badgeDetails:{badgeId:'99123'},addTime:'2026-12-01T10:00:00Z',secretPrivateField:'not exposed'},{path:'users/9123456/inventory-items/duplicate',badgeDetails:{badgeId:'99123'}},{path:'users/999999/inventory-items/wrong-owner',badgeDetails:{badgeId:'99124'}},{path:'users/9123456/inventory-items/other-item',assetDetails:{assetId:'99125'}}],nextPageToken:'next'});}
 if(url.hostname==='badges.roblox.com'){assert.equal(url.pathname,'/v1/badges/99123');assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.redirect,'error');return Response.json({id:99123,name:'Authorized badge',description:'A real badge description',secretPrivateField:'not exposed'});}
 if(url.hostname==='thumbnails.roblox.com')return Response.json({data:[]});
 throw Error('Unexpected fixture request');
};
const invoke441=async(h,url,headers={},method='GET')=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},json(body){this.body=body;return this;},end(){return this;}};await h({url,headers,method},res);return res;};
const start441=await invoke441(authAPI,'/api/roblox-auth?mode=start&id=9123456');
assert.equal(start441.code,303);assert.equal(new URL(start441.headers.Location).searchParams.get('code_challenge_method'),'S256');assert.equal(new URL(start441.headers.Location).searchParams.get('scope'),'openid profile user.inventory-item:read');assert.match(start441.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);const state441=new URL(start441.headers.Location).searchParams.get('state'),stateCookie441=start441.headers['Set-Cookie'].split(';')[0];
assert.equal((await invoke441(authAPI,'/api/roblox-auth?state=wrong&code=test',{cookie:stateCookie441})).code,400);assert.equal(oauthCalls441,0);
const callback441=await invoke441(authAPI,'/api/roblox-auth?state='+encodeURIComponent(state441)+'&code=test',{cookie:stateCookie441});assert.equal(callback441.code,303);assert.equal(callback441.headers.Location,'/#players=9123456:badges');assert.equal(oauthCalls441,1);
assert.ok(!JSON.stringify(callback441.headers).includes('fixture-session-access-token'));assert.ok(!JSON.stringify(callback441.headers).includes('must-not-persist'));
const badge441=await invoke441(details,'/api/details?kind=player&id=9123456&section=badges',{cookie:cookie441});
assert.equal(badge441.body.items[0].name,'Authorized badge');assert.equal(badge441.body.items[0].secretPrivateField,undefined);assert.match(badge441.headers['Cache-Control'],/private, no-store/);assert.equal(badge441.body.authorized,true);
assert.equal(badge441.body.items.length,1);assert.equal(badge441.body.items[0].awardedAt,'2026-12-01T10:00:00.000Z');assert.equal(badge441.body.nextCursor,'next');assert.equal(badge441.headers.Vary,'Cookie');assert.ok(!JSON.stringify(badge441.body).includes('private-receipt'));
const badgePage442=await invoke441(details,'/api/details?kind=player&id=9123456&section=badges&cursor=next',{cookie:cookie441});assert.equal(badgePage442.body.nextCursor,null);assert.equal(badgePage442.body.items[0].id,99123);
globalThis.fetch=async()=>{throw Error('Unauthenticated fetch must not happen');};
assert.equal((await invoke441(details,'/api/details?kind=player&id=9123456&section=badges')).body.status,'auth_required');
globalThis.fetch=async()=>new Response('',{status:403});
const restricted442=await invoke441(details,'/api/details?kind=player&id=9123456&section=badges',{cookie:cookie441});assert.equal(restricted442.body.status,'restricted');assert.equal(restricted442.body.items,null);
globalThis.fetch=async(raw,opts)=>{const u=new URL(raw);if(u.hostname==='apis.roblox.com')return Response.json({inventoryItems:[{path:'users/9123456/inventory-items/a',badgeDetails:{badgeId:'99126'}}]});if(u.hostname==='badges.roblox.com')return new Response('',{status:429});return Response.json({data:[]});};
const partial442=await invoke441(details,'/api/details?kind=player&id=9123456&section=badges',{cookie:cookie441});assert.equal(partial442.body.items[0].id,99126);assert.equal(partial442.body.items[0].name,undefined);
console.log('V4.4.2 Open Cloud tests passed: selected OAuth scope, badge-only filter, owner validation, award time, token-free public metadata, pagination, private caching, missing authorization, denied access, and metadata rate limit.');
globalThis.fetch=async()=>new Response('',{status:401});
const denied441=await invoke441(details,'/api/details?kind=player&id=9123457&section=badges');assert.equal(denied441.body.status,'auth_required');assert.equal(denied441.body.authAvailable,true);assert.equal(denied441.body.items,null);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=logout',{},'GET')).code,405);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=logout',{},'POST')).code,200);
// V4.5 Roblox API Connection — official scopes, resources and aggregate metrics.
const conn450=await import('./lib/roblox-connection.js');
const all450=conn450.scopeSets.creator.concat('group:read');
const session450={token:'fixture-creator-token',scopes:all450,user:{subject:'9123456',displayName:'Fixture creator',username:'Creator',profileUrl:'https://www.roblox.com/users/9123456/profile'},expires:Date.now()+600000};
const cookie450=sessionHeader(config441,session450,600).split(';')[0],headers450={cookie:cookie450};
const status450=await invoke441(authAPI,'/api/roblox-auth?mode=session',headers450);
assert.equal(status450.body.connected,true);assert.equal(status450.body.account.subject,'9123456');assert.ok(!JSON.stringify(status450.body).includes('fixture-creator-token'));assert.match(status450.headers['Cache-Control'],/no-store/);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=session')).body.connected,false);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=metric&id=12345&metric=DailyActiveUsers&days=30')).code,401);
const begin450=await invoke441(authAPI,'/api/roblox-auth?mode=start&intent=creator&id=12345&return=creator');
const requested450=new URL(begin450.headers.Location).searchParams.get('scope').split(' ');
assert.deepEqual(requested450,conn450.scopeSets.creator);assert.ok(!requested450.some(x=>/write|manage|publish/.test(x)));
const fullStart450=await invoke441(authAPI,'/api/roblox-auth?mode=start&intent=full');assert.deepEqual(new URL(fullStart450.headers.Location).searchParams.get('scope').split(' '),conn450.scopeSets.full);
const groupStart450=await invoke441(authAPI,'/api/roblox-auth?mode=start&intent=community');
assert.equal(new URL(groupStart450.headers.Location).searchParams.get('scope'),conn450.scopeSets.community.join(' '));
let metricCalls450=0,privateCalls450=0,metricWindow450=null;
globalThis.fetch=async(raw,opts={})=>{
 const u=new URL(raw);
 if(u.pathname==='/oauth/v1/token/resources'){assert.equal(opts.body.get('token'),session450.token);return Response.json({resource_infos:[{owner:{id:'9123456'},resources:{universe:{ids:['12345','12345','U','67890','not-an-id']}}}]});}
 if(u.hostname==='games.roblox.com'){assert.equal(opts.headers.Authorization,undefined);return Response.json({data:[{id:12345,name:'Fixture Creator Experience',playing:150,visits:9000,favoritedCount:300},{id:99999,name:'Wrong'}]});}
 if(u.pathname==='/cloud/v2/users/9123456/inventory-items'){privateCalls450++;assert.equal(opts.headers.Authorization,'Bearer '+session450.token);assert.equal(opts.redirect,'error');assert.equal(u.searchParams.get('filter'),'gamePasses=true');return Response.json({inventoryItems:[{path:'users/9123456/inventory-items/private-receipt',gamePassDetails:{gamePassId:'55667'},addTime:'2026-12-01T00:00:00Z'},{path:'users/9123456/inventory-items/private-server',privateServerDetails:{privateServerId:'9999'}},{path:'users/99999/inventory-items/wrong-owner',gamePassDetails:{gamePassId:'111'}}],nextPageToken:'pass-next'});}
 if(u.pathname==='/cloud/v2/universes/12345'){assert.equal(opts.headers.Authorization,'Bearer '+session450.token);return Response.json({path:'universes/12345',displayName:'Authorized universe',description:'Fixture',createTime:'2020-01-01T00:00:00Z',visibility:'PUBLIC',secret:'not exposed'});}
 if(u.pathname==='/analytics-query-api/v1/universes/12345/metrics'){metricCalls450++;assert.equal(opts.headers.Authorization,'Bearer '+session450.token);assert.equal(opts.method,'POST');const b=JSON.parse(opts.body);assert.equal(b.metric,'DailyActiveUsers');assert.equal(b.granularity,'OneDay');assert.equal(b.breakdown,undefined);assert.equal(b.filter,undefined);metricWindow450=b;return Response.json({done:false,path:'v1/universes/12345/operations/metrics/fixture_op'});}
 if(u.pathname==='/analytics-query-api/v1/universes/12345/operations/metrics/fixture_op'){assert.equal(opts.headers.Authorization,'Bearer '+session450.token);return Response.json({done:true,response:{values:[{breakdowns:[],dataPoints:[{time:metricWindow450.startTime,value:42},{time:metricWindow450.endTime,value:999},{time:metricWindow450.startTime,value:null}]},{breakdowns:['private'],dataPoints:[{time:metricWindow450.startTime,value:123456}]}]}});}
 if(u.pathname==='/virtual-events/v3/universes/12345/game-events'){assert.equal(opts.headers.Authorization,'Bearer '+session450.token);return Response.json({gameEvents:[{universeId:'12345',title:'Update',startTime:'2026-12-26T00:00:00Z',endTime:'2026-12-26T01:00:00Z',visibility:'public',privateField:'skip'},{universeId:'99999',title:'Wrong'}],nextPageToken:'event-next'});}
 if(u.pathname==='/cloud/v2/groups/77/roles'){assert.equal(opts.headers.Authorization,'Bearer '+session450.token);return Response.json({groupRoles:[{path:'groups/77/roles/7',displayName:'Member',rank:1,memberCount:10,secret:'skip'},{path:'groups/999/roles/8',displayName:'Wrong'}]});}
 throw Error('Unexpected API connection fixture '+u.pathname);
};
const assets450=await invoke441(authAPI,'/api/roblox-auth?mode=inventory&category=passes',headers450);
assert.equal(assets450.code,200);assert.equal(assets450.body.items.length,1);assert.equal(assets450.body.items[0].id,'55667');assert.equal(assets450.body.nextCursor,'pass-next');assert.ok(!JSON.stringify(assets450.body).includes('private-receipt'));
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=inventory&category=privateServers',headers450)).code,400);assert.equal(privateCalls450,1);
const games450=await invoke441(authAPI,'/api/roblox-auth?mode=resources',headers450);assert.deepEqual(games450.body.games.map(g=>g.id),['12345','67890']);assert.equal(games450.body.games[0].name,'Fixture Creator Experience');assert.equal(games450.body.games[1].publicMetadata,false);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=metric&id=99999&metric=DailyActiveUsers&days=30',headers450)).code,403);assert.equal(metricCalls450,0);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=metric&id=12345&metric=invalid&days=30',headers450)).code,400);
const query450=await invoke441(authAPI,'/api/roblox-auth?mode=metric&id=12345&metric=DailyActiveUsers&days=30',headers450);assert.equal(query450.body.pending,true);assert.ok(!JSON.stringify(query450.body).includes('fixture-creator-token'));
const ticket450=encodeURIComponent(query450.body.ticket);
const other450=sessionHeader(config441,{...session450,token:'other-token'},600).split(';')[0];
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=operation&ticket='+ticket450,{cookie:other450})).code,400);
const result450=await invoke441(authAPI,'/api/roblox-auth?mode=operation&ticket='+ticket450,headers450);assert.deepEqual(result450.body.points,[{time:metricWindow450.startTime,value:42}]);assert.equal(result450.body.pending,false);
const universe450=await invoke441(authAPI,'/api/roblox-auth?mode=universe&id=12345',headers450);assert.equal(universe450.body.name,'Authorized universe');assert.equal(universe450.body.secret,undefined);
const events450=await invoke441(authAPI,'/api/roblox-auth?mode=events&id=12345',headers450);assert.equal(events450.body.items.length,1);assert.equal(events450.body.items[0].title,'Update');assert.equal(events450.body.items[0].privateField,undefined);
const roles450=await invoke441(authAPI,'/api/roblox-auth?mode=roles&id=77',headers450);assert.deepEqual(roles450.body.items,[{name:'Member',rank:1,memberCount:10,description:null}]);
assert.equal((await invoke441(authAPI,'/api/roblox-auth?mode=roles&id=77',{cookie:cookie441})).code,403);
const mismatch450=await invoke441(details,'/api/details?kind=player&id=99999&section=badges',headers450);assert.equal(mismatch450.body.status,'restricted');assert.equal(mismatch450.body.items,null);
assert.equal(conn450.grantedUniverses({resource_infos:[{resources:{universe:{ids:['U','*','123']}}}]}).join(','),'123');
console.log('Roblox API Connection tests passed: PKCE, consent scopes, private account session, scoped inventory, resource authorization and rejection, aggregate analytics ticket isolation, events, community roles, profile ownership, no token exposure.');
for(const [k,v] of Object.entries(prev441)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
console.log('V4.4.1 passed: archive time-window evidence, keyword-free browsing, studio portfolios and creator verification, encrypted consent session, callback state protection, no shared badge cache, and authentication error handling.');

// V4.6 real-public-HTML discovery fixtures (no live Roblox traffic).
const W46=await import('./lib/web-discovery.js');
const I46=await import('./lib/web-indexer.js');
const robots46='User-agent: *\nDisallow: /*/badges/\nDisallow: /games/999/\nDisallow: /sitemap-games-hidden.xml\nAllow: /games/999/Allowed$\nSitemap: https://www.roblox.com/sitemap-games.xml';
const pol46=W46.parseRobots(robots46);
assert.equal(pol46.advertised,true);assert.equal(pol46.allowed('/sitemap-games.xml'),true);
assert.equal(pol46.allowed('/games/999/x'),false);assert.equal(pol46.allowed('/games/999/Allowed'),true);assert.equal(pol46.allowed('/games/999/AllowedMore'),false);
assert.equal(pol46.allowed('/en-us/badges/123'),false);
assert.equal(W46.parseRobots('User-agent: *\nDisallow: /\nUser-agent: BloxRank\nAllow: /sitemap-games.xml').allowed('/sitemap-games.xml'),true);
assert.equal(W46.parseRobots('User-agent: *\nCrawl-delay: 30').delay,30);
assert.equal(W46.parseRobots('User-agent: *\nSitemap: https://evil.test/sitemap-games.xml').advertised,false);
assert.equal(W46.gameLink('https://evil.test/games/123/Name'),null);
assert.equal(W46.gameLink('https://www.roblox.com/games/123/Name?privateServerLinkCode=x'),null);
assert.equal(W46.gameLink('https://www.roblox.com/games/123/%2fBad'),null);
assert.deepEqual(W46.gameLink('https://www.roblox.com/en-us/games/123/Game-Name'),{placeId:123,path:'/en-us/games/123/Game-Name',slug:'Game Name'});
assert.equal(W46.sitemapLink('https://evil.test/sitemap-games.xml'),null);
assert.equal(W46.sitemapLink('/games/123/Thing'),null);
const sitemap46='<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>https://www.roblox.com/sitemap-games-1.xml</loc></sitemap><sitemap><loc>https://www.roblox.com/sitemap-games-2.xml.gz</loc></sitemap><sitemap><loc>https://evil.test/sitemap-games.xml</loc></sitemap><sitemap><loc>https://www.roblox.com/sitemap-games-hidden.xml</loc></sitemap></sitemapindex>';
assert.deepEqual(W46.parseSitemap(sitemap46).items,['/sitemap-games-1.xml','/sitemap-games-2.xml.gz','/sitemap-games-hidden.xml']);
const links46='<urlset><url><loc>https://www.roblox.com/games/555/Public-Test</loc></url><url><loc>https://www.roblox.com/games/555/Duplicate</loc></url><url><loc>https://www.roblox.com/users/555/profile</loc></url><url><loc>https://www.roblox.com/games/556/Another-Game</loc></url></urlset>';
assert.deepEqual(W46.parseSitemap(links46).items.map(g=>g.placeId),[555,556]);
assert.throws(()=>W46.parseSitemap('<!DOCTYPE evil SYSTEM "http://evil.test">'+links46));
const html46='<html><head></head><body><div id="game-detail-meta-data" data-place-name="Public &amp; Legit" data-universe-id="777" data-root-place-id="555" data-place-id="555"></div></body></html>';
assert.deepEqual(W46.parseGameHTML(html46,555),{id:777,placeId:555});
assert.equal(W46.parseGameHTML(html46,556),null);
assert.equal(W46.parseGameHTML('<div data-universe-id="777"></div><div data-root-place-id="555" data-place-id="555"></div>',555),null);
assert.equal(W46.parseGameHTML(html46+'<div data-universe-id="778" data-place-id="555" data-root-place-id="555"></div>',555),null);
assert.equal(W46.officialRows({data:[{id:777,rootPlaceId:999,name:'Wrong'}]},null,[{id:777,placeId:555}]).length,0);
let requests46=[],ops46=[],tick46=10000;
const budget46=()=>new ArchiveBudget({maxRequests:14,clock:()=>tick46,sleep:async t=>{tick46+=t;},deadline:100000,fetcher:async(url,options)=>{
 requests46.push(url);assert.ok(!options.headers.Cookie&&!options.headers.Authorization);assert.equal(options.redirect,'manual');
 if(url.endsWith('/robots.txt'))return new Response(robots46);
 if(url.endsWith('/sitemap-games.xml'))return new Response(sitemap46);
 if(url.endsWith('/sitemap-games-1.xml'))return new Response(links46);
 if(url.endsWith('/games/555/Public-Test'))return new Response(html46);
 if(url.endsWith('/games/556/Another-Game'))return new Response('Not Found',{status:404});
 if(url.includes('/v1/games/votes?'))return Response.json({data:[{id:777,upVotes:9,downVotes:1}]});
 if(url.includes('/v1/games?'))return Response.json({data:[{id:777,rootPlaceId:555,name:'Verified title',playing:0,visits:10,favoritedCount:1},{id:888,rootPlaceId:666,name:'Unexpected'}]});
 throw Error('Unexpected scrape URL '+url);
}});
const write46=async(op,data={})=>{ops46.push([op,data]);if(op==='web_seed')return {added:data.rows.length};if(op==='web_pick')return {places:W46.parseSitemap(links46).items,games:[]};return {};};
const newBudget46=budget46(),ingest46=[];
let report46=await I46.runWebIndex({budget:newBudget46,write:write46,claim:{runNumber:1,web:{enabled:true,seedDue:true,shard:0,offset:0}},ingest:async rows=>ingest46.push(...rows)});
assert.equal(report46.webDiscovered,2);assert.equal(report46.webVerified,1);assert.equal(report46.webSeeded,2);assert.equal(ingest46[0].rating,90);assert.equal(ingest46[0].playing,0);assert.equal(ingest46[0].source,'Roblox public');
assert.ok(ops46.some(([o,d])=>o==='web_defer'&&d.places.includes(556)));assert.ok(ops46.some(([o,d])=>o==='web_seed'&&d.shard===1&&d.offset===0));
assert.equal(newBudget46.requests,7);assert.ok(!requests46.some(x=>x.includes('evil.test')||x.includes('hidden.xml')));
await assert.rejects(I46.webRead(newBudget46,'/users/555/profile',{policy:pol46}));
const restricted46=new ArchiveBudget({clock:()=>tick46,deadline:100000,sleep:async t=>{tick46+=t;},fetcher:async()=>new Response('limited',{status:429,headers:{'retry-after':'7200'}})});
report46=await I46.runWebIndex({budget:restricted46,write:write46,claim:{web:{enabled:true,seedDue:true}},ingest:async()=>assert.fail('No data on rate limit')});assert.equal(report46.webResult,'rate limited');assert.equal(restricted46.requests,1);assert.ok(ops46.some(([o,d])=>o==='web_pause'&&d.seconds===7200));
const prev46=archiveChanges([{universe_id:1,observed_at:new Date(t441-24*hour441).toISOString(),playing:100,source:'DevStack'},{universe_id:1,observed_at:new Date(t441-1000).toISOString(),playing:150,source:'Roblox public'}],[1],t441);
assert.equal(prev46.size,0);
console.log('V4.6 public-web crawl fixtures passed: robots rules, declared and nested sitemap, URL restrictions, HTML/game identity, batch metadata, zero observations, cursor, queue deferral, rate-limit cooldown, source-consistent growth.');
const related46=W46.parsePublicGameLinks('<a href="/games/123/Related">Game</a><a href="https://www.roblox.com/games/123/Duplicate">Again</a><a href="/users/1/profile">Profile</a><a href="https://other.test/games/124/Other">Other</a><a href="/games/125/Private?privateServerLinkCode=x">Private</a><script>let x=\'<a href="/games/126/Fake">x</a>\';</script>');
assert.deepEqual(related46.map(x=>x.placeId),[123]);
assert.equal(W46.parseGameHTML('<script>'+html46+'</script>',555),null);
console.log('V4.6 public HTML hyperlink discovery and script exclusion passed.');
const {webMatches}=await import('./lib/archive-signals.js');
const restoreFetch46=globalThis.fetch,env46=Object.fromEntries(envNames43.map(k=>[k,process.env[k]]));
try{
 process.env.BLOXRANK_SUPABASE_URL='https://web-fixture.supabase.co';process.env.BLOXRANK_SUPABASE_KEY='sb_secret_test_987654321012345';
 globalThis.fetch=async(url,opts)=>{
  const q=JSON.parse(opts.body);assert.equal(q.p_mode,'web');assert.equal(q.p_search,'Quest');assert.equal(new URL(url).hostname,'web-fixture.supabase.co');
  return Response.json({games:[{placeId:123,name:'Quest URL Label',indexOnly:true,slugLabel:true},{placeId:0,name:'Invalid',indexOnly:true},{id:456,placeId:457,name:'Already verified'}],matched:3,coverage:3,done:true});
 };
 const stored=await webMatches('Quest');assert.deepEqual(stored.map(x=>x.placeId),[123]);assert.equal(stored[0].id,undefined);assert.equal(stored[0].playing,null);
 const publicWeb=await call(archiveAPI,'/api/archive?mode=web&search=Quest');assert.equal(publicWeb.code,200);assert.match(publicWeb.body.source,/unverified/);
 globalThis.fetch=async()=>Response.json({code:'P0001',message:'Invalid archive read'},{status:400});
 const oldWeb=await call(archiveAPI,'/api/archive?mode=web');assert.equal(oldWeb.code,200);assert.equal(oldWeb.body.webMigrationRequired,true);
}finally{globalThis.fetch=restoreFetch46;for(const k of envNames43){if(env46[k]===undefined)delete process.env[k];else process.env[k]=env46[k];}}
console.log('V4.6 archive search tests passed: candidate lookup, unverified source, legacy schema detection.');

// V5 deterministic forecasting, price intelligence, durable quota request and private workspace API.
const V5=await import('./lib/v5-intelligence.js'),S5=await import('./lib/v5-server.js');
const now5=Date.now(),day5=V5.DAY,pts5=Array.from({length:24},(_,i)=>({t:now5-(23.25-i)*day5,players:Math.round(100*1.13**i),source:'DevStack'}));
const f5=V5.forecast(pts5,1,now5);assert.equal(f5.status,'ready');assert.ok(f5.predicted>f5.observed);assert.equal(f5.samples,24);assert.ok(f5.validation.samples>=10);assert.ok(f5.target===f5.asOf+day5);assert.ok(f5.bounds[0]<=f5.predicted&&f5.bounds[1]>=f5.predicted);
assert.equal(V5.forecast(pts5.slice(0,4),1,now5).status,'insufficient');assert.equal(V5.forecast(pts5.map(p=>({...p,t:p.t-7*day5})),1,now5).status,'insufficient');
assert.equal(V5.forecast(pts5.map((p,i)=>({...p,source:i%2?'DevStack':'Roblox public'})),1,now5).status,'insufficient');
assert.equal(V5.forecast(pts5.map(p=>({...p,players:0})),1,now5).change,null);
assert.equal(V5.verifyPrediction(f5,[{t:f5.target,players:f5.predicted,source:'Roblox public'}],f5.target+1000).status,'unavailable');
assert.equal(V5.verifyPrediction(f5,[{t:f5.target,players:f5.predicted,source:'DevStack'}],f5.target+1000).status,'verified');
assert.equal(V5.priceStats([{price:0},{price:null},{price:100},{price:200}]).median,100);
assert.equal(V5.passRows({gamePasses:[{id:1,price:null},{id:2,price:0},{id:2,price:20}]}).length,2);
assert.equal(V5.avatarRows({data:[{id:1,itemType:'Asset',price:0},{id:1,itemType:'Bundle',price:25},{id:2,itemType:'Other',price:10}]}).length,2);
assert.equal(V5.priceChanges({key:'a',at:1,items:[{id:1,type:'Asset',price:0}]},{key:'a',at:2,items:[{id:1,type:'Asset',price:5} ]})[0].delta,5);
assert.equal(V5.priceChanges({key:'a',at:1,items:[{id:1,type:'Asset',price:0}]},{key:'b',at:2,items:[{id:1,type:'Asset',price:5}]}).length,0);
assert.equal(V5.marketMetrics([{id:1,name:'A',playing:5,genre:'X',forecast:f5}])[0].opportunity,null);
assert.match(V5.evidenceAnswer('Show breakouts',{games:[{name:'Test',playing:100,forecast:f5,ref:'game-1'}]}).answer,/Test/);
assert.match(V5.evidenceAnswer('What revenue from passes?',{games:[],economy:[]}).answer,/cannot infer revenue/);
assert.throws(()=>S5.parseIds('1,2,3,4,5'));assert.throws(()=>S5.parseIds('https://evil.test'));assert.throws(()=>S5.workspaceData({watch:[],rules:[],predictions:Array(31).fill({})}));
assert.equal(S5.workspaceData({watch:[{id:42,name:'Safe'}],rules:[{id:42,key:'a',type:'players',threshold:0},{id:42,key:'b',type:'update',threshold:0}],predictions:[]}).rules.length,1);
const A5=await import('./lib/v5-ai.js'),key5='cf_fixture_key_with_length_12345',account5='a'.repeat(32),cf5={CLOUDFLARE_API_TOKEN:key5,CLOUDFLARE_ACCOUNT_ID:account5};
assert.equal(S5.aiConfig({OPENAI_API_KEY:key5,GROQ_API_KEY:key5}),null);
assert.equal(S5.aiConfig(cf5).budget,9000);
assert.equal(S5.aiConfig({...cf5,BLOXRANK_AI_NEURON_BUDGET:'9001'}),null);
assert.equal(S5.aiConfig({...cf5,BLOXRANK_AI_NEURON_BUDGET:'4000'}).budget,4000);
assert.equal(A5.chooseAI('Compare these games',[1,2],'auto'),'deep');assert.equal(A5.chooseAI('Which games are rising?',[],'auto'),'fast');assert.equal(A5.chooseAI('Why?',[],'fast'),'fast');
assert.equal(A5.computeUnits('fast',3000,500),10);assert.equal(A5.computeUnits('deep',3000,500),69);
assert.deepEqual(V5.priceBands([{price:0},{price:null},{price:10},{price:50},{price:90}]),{count:3,entry:30,typical:50,premium:70});
assert.deepEqual(V5.priceBands([{price:90}]),{count:1,entry:null,typical:90,premium:null});
assert.equal(V5.avatarRows({data:[{id:1,itemType:2,priceStatus:'Free'},{id:2,itemType:1,priceStatus:'OffSale',price:0,lowestPrice:42}]})[1].price,42);
assert.equal(V5.avatarRows({data:[{id:2,itemType:'Asset',priceStatus:'OffSale',price:0}]})[0].price,null);
assert.throws(()=>V5.avatarRows({data:[{id:2,itemType:'Unrecognized'}]}));
const aq5=(...args)=>new URL(S5.avatarQuery(...args).url);
const c5=aq5('clothing','sales',3,'hat','cursor+/?');
assert.equal(c5.pathname,'/v2/search/items/details');assert.ok(c5.searchParams.getAll('AssetTypeIds').includes('11'));assert.equal(c5.searchParams.get('BundleTypeIds'),'3');assert.equal(c5.searchParams.get('cursor'),'cursor+/?');assert.equal(c5.searchParams.has('Category'),false);assert.equal(c5.searchParams.get('SortAggregation'),'3');
assert.equal(aq5('collectibles','price',3,'').searchParams.get('SalesTypeFilter'),'2');
assert.equal(aq5('all','price',3,'').searchParams.has('SortAggregation'),false);
assert.equal(aq5('animations','favorites',1,'').searchParams.get('BundleTypeIds'),'2');
const config5=S5.aiConfig(cf5),prepared5=A5.prepareAI('Question',{games:[{id:123,name:'Test',playing:10,hidden:'NOT_FOR_MODEL_987',forecast:f5}],genres:[],economy:[]},'fast',[]);
assert.ok(!JSON.stringify(prepared5).includes('NOT_FOR_MODEL_987'));
assert.ok(!JSON.stringify(prepared5).includes('history'));
const answer5=await S5.generateAnswer(prepared5,config5,async(url,opt)=>{
 assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+account5+'/ai/v1/chat/completions');assert.equal(opt.headers.Authorization,'Bearer '+key5);assert.equal(opt.redirect,'error');const b=JSON.parse(opt.body);assert.equal(b.model,A5.AI_MODELS.fast.id);assert.equal(b.max_tokens,420);assert.ok(!b.tools);assert.ok(!opt.body.includes(key5));assert.equal(JSON.parse(b.messages[1].content).question,'Question');return Response.json({choices:[{message:{content:'Evidence report.',reasoning:'Not returned'}}],usage:{prompt_tokens:1000,completion_tokens:100,total_tokens:1100}});
});assert.equal(answer5.answer,'Evidence report.');assert.equal(answer5.actualUnits,A5.computeUnits('fast',1000,100));
const big5=A5.prepareAI('a'.repeat(400),{games:Array.from({length:8},(_,i)=>({id:i+1,name:'𓀀'.repeat(200),forecast:f5})),genres:[],economy:[]},'deep',['a'.repeat(200)]);assert.ok(Buffer.byteLength(big5.payload.messages[1].content)<=4400);assert.ok(JSON.parse(big5.payload.messages[1].content).evidence.games.length>0);
const noEvidence5=await A5.answerWithAI({question:'Unknown experience',ids:[],h:1,preference:'auto',context:[],owner:'a'.repeat(64),c:{url:'https://unused.test'},ai:config5,loadEvidence:async()=>({games:[],genres:[],economy:[]}),dataAnswer:V5.evidenceAnswer});assert.match(noEvidence5.notice,/No AI allowance used/);
const {default:api5}=await import('./api/v5.js');
const old5=globalThis.fetch;const envKeys5=['BLOXRANK_SUPABASE_URL','BLOXRANK_SUPABASE_KEY','BLOXRANK_ROBLOX_CLIENT_ID','BLOXRANK_ROBLOX_CLIENT_SECRET','BLOXRANK_ROBLOX_REDIRECT_URI','BLOXRANK_ROBLOX_SESSION_KEY','OPENAI_API_KEY','GROQ_API_KEY','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','BLOXRANK_AI_NEURON_BUDGET'],prior5=Object.fromEntries(envKeys5.map(k=>[k,process.env[k]]));
const do5=async (query,method='GET',body={},headers={})=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await api5({url:'/api/v5?'+query,method,body,headers},res);return res;};
try{
 Object.assign(process.env,{BLOXRANK_SUPABASE_URL:'https://v5-test.supabase.co',BLOXRANK_SUPABASE_KEY:'sb_secret_test_1234567891234',BLOXRANK_ROBLOX_CLIENT_ID:'123456',BLOXRANK_ROBLOX_CLIENT_SECRET:'secret-123456789012345',BLOXRANK_ROBLOX_REDIRECT_URI:'https://bloxrank.example/api/roblox-auth',BLOXRANK_ROBLOX_SESSION_KEY:'ab'.repeat(32),...cf5});
 const auth5=await import('./lib/roblox-auth.js'),conf5=auth5.authConfig(),cookie5=auth5.sessionHeader(conf5,{token:'fixture-token',user:{subject:'1234'},expires:Date.now()+600000},600).split(';')[0],headers5={cookie:cookie5,origin:'https://bloxrank.example'};
 let quota5=true,deep5=true,paid5=0,writes5=0,settles5=0,missingSQL5=false,providerStatus5=200;const cache5=new Map(),models5=[];
 globalThis.fetch=async(raw,opt)=>{
  const u=new URL(raw);
  if(u.hostname==='v5-test.supabase.co'){
   const b=JSON.parse(opt.body);
   if(u.pathname.endsWith('br50_market'))return Response.json({games:[{id:654321,placeId:765432,name:'Fixture Adventure',playing:1000,genre:'Adventure',source:'DevStack',points:pts5}],coverage:999});
   if(u.pathname.endsWith('br51_ai')){
    if(missingSQL5)return Response.json({code:'PGRST202'},{status:404});
    if(b.p_op==='status')return Response.json({budget:9000,remaining:18,deepRemaining:4,remainingUnits:8900});
    if(b.p_op==='lookup')return Response.json({value:cache5.get(b.p_key)||null});
    if(b.p_op==='store'){assert.equal(b.p_value.engine,'Generative AI');assert.ok(!JSON.stringify(b.p_value).includes('fixture-token'));cache5.set(b.p_key,b.p_value);return Response.json({ok:true});}
    if(b.p_op==='claim'){assert.ok(b.p_units>0&&b.p_units<=10000);return Response.json({allowed:quota5&&(b.p_model!=='deep'||deep5),reason:!quota5?'daily':'deep',remaining:18});}
    if(b.p_op==='settle'){settles5++;return Response.json({ok:true});}
   }
   if(u.pathname.endsWith('br50_workspace')){assert.equal(b.p_owner,S5.ownerKey('1234','123456'));if(b.p_op==='save')writes5++;return Response.json({exists:true,revision:1,data:b.p_data||{watch:[],rules:[],predictions:[]}});}
   throw Error('Unexpected database RPC');
  }
  if(u.hostname==='games.roblox.com')return Response.json({data:[{id:654321,rootPlaceId:765432,name:'Fixture Adventure',playing:1000}]});
  if(u.hostname==='apis.roblox.com'){assert.equal(u.searchParams.get('passView'),'Full');return Response.json({gamePasses:[{id:987654321,name:'VIP',price:99}],nextPageToken:'next'});}
  if(u.hostname==='catalog.roblox.com'){assert.equal(u.pathname,'/v2/search/items/details');if(u.searchParams.get('Keyword')==='locked')return Response.json({errors:[]},{status:403});return Response.json({data:[{id:777123,itemType:'Asset',name:'Hat',price:99}],nextPageCursor:'more'});}
  if(u.hostname==='api.cloudflare.com'){paid5++;const payload=JSON.parse(opt.body);models5.push(payload.model);assert.ok(!opt.body.includes('fixture-token'));return Response.json({choices:[{message:{content:'Grounded answer'}}],usage:{prompt_tokens:1000,completion_tokens:100,total_tokens:1100}},{status:providerStatus5});}
  throw Error('Unexpected URL '+u);
 };
 assert.equal((await do5('mode=market&horizon=2')).code,400);
 const m=await do5('mode=market');assert.equal(m.code,200);assert.equal(m.body.games[0].forecast.status,'ready');assert.equal(m.body.coverage,999);
 const f=await do5('mode=forecast&ids=654321');assert.equal(f.body.games[0].forecast.status,'ready');
 const pp=await do5('mode=passes&ids=654321');assert.equal(pp.body.games[0].stats.median,99);assert.equal(pp.body.games[0].nextCursor,'next');
 const av=await do5('mode=avatar&category=all&sort=sales&period=3');assert.equal(av.body.items[0].price,99);assert.equal(av.body.nextCursor,'more');assert.match(av.body.key,/catalog-v2/);assert.equal((await do5('mode=avatar&category=all&sort=sales&period=3&q=locked')).code,403);
 assert.equal((await do5('mode=workspace')).code,401);assert.equal((await do5('mode=workspace','POST',{op:'save',revision:0,data:{watch:[],rules:[],predictions:[]}},{...headers5,origin:'https://evil.example'})).code,403);
 assert.equal(writes5,0);assert.equal((await do5('mode=workspace','GET',{},headers5)).code,200);
 assert.equal((await do5('mode=workspace','POST',{op:'save',revision:0,data:{watch:[],rules:[],predictions:[]}},headers5)).code,200);assert.equal(writes5,1);
 const ask={question:'Predict this game',ids:[654321],horizon:1};
 const free=await do5('mode=assistant','POST',ask);assert.equal(free.body.engine,'Evidence-based data assistant');assert.match(free.body.answer,/Fixture Adventure/);assert.equal(paid5,0);
 assert.equal((await do5('mode=assistant','POST',{...ask,generative:true})).code,403);
 const conf=await do5('mode=config','GET',{},headers5);assert.equal(conf.body.aiQuotaReady,true);assert.equal(conf.body.aiProvider,'Cloudflare');
 const paid=await do5('mode=assistant','POST',{...ask,generative:true},headers5);assert.equal(paid.code,200);assert.equal(paid.body.engine,'Generative AI');assert.equal(paid.body.provider,'Cloudflare');assert.equal(paid.body.model,A5.AI_MODELS.fast.id);assert.equal(paid5,1);assert.equal(settles5,1);
 const deep=await do5('mode=assistant','POST',{...ask,generative:true,model:'deep'},headers5);assert.equal(deep.body.model,A5.AI_MODELS.deep.id);assert.equal(paid5,2);
 const preset={...ask,question:A5.AI_PRESETS[0],generative:true};
 assert.equal((await do5('mode=assistant','POST',preset,headers5)).body.cached,false);
 assert.equal((await do5('mode=assistant','POST',preset,headers5)).body.cached,true);assert.equal(paid5,3);
 deep5=false;const auto=await do5('mode=assistant','POST',{...ask,question:'Why is this game rising?',generative:true,model:'auto'},headers5);assert.equal(auto.body.model,A5.AI_MODELS.fast.id);assert.match(auto.body.notice,/Deep quota/);assert.equal(paid5,4);
 const denyDeep=await do5('mode=assistant','POST',{...ask,generative:true,model:'deep'},headers5);assert.equal(denyDeep.body.engine,'Evidence-based data assistant');assert.equal(paid5,4);
 quota5=false;assert.equal((await do5('mode=assistant','POST',{...ask,generative:true},headers5)).body.engine,'Evidence-based data assistant');assert.equal(paid5,4);
 quota5=true;missingSQL5=true;assert.match((await do5('mode=assistant','POST',{...ask,generative:true},headers5)).body.notice,/quota database/);assert.equal(paid5,4);missingSQL5=false;
 assert.equal((await do5('mode=assistant','POST',{...ask,generative:true,model:'arbitrary'},headers5)).code,400);
 providerStatus5=429;assert.match((await do5('mode=assistant','POST',{...ask,generative:true,model:'fast'},headers5)).body.notice,/free allocation/);assert.equal(paid5,5);
 assert.match((await do5('mode=assistant','POST',{...ask,generative:true,model:'fast'},headers5)).body.notice,/cooling down/);assert.equal(paid5,5);

}finally{globalThis.fetch=old5;for(const k of envKeys5){if(prior5[k]===undefined)delete process.env[k];else process.env[k]=prior5[k];}}
console.log('V5 tests passed: chronological forecasts and validation, freshness and source separation, zero values, prices and pagination, workspace validation and origin check, public data assistant, Cloudflare dual-model payloads, token estimates, cache, quotas, cooldown and no paid fallback.');

// V5.5: source-aware observations, cohort/peer research, update windows, rank/price changes, journal.
{
 const {gameSignal,marketResearch,benchmark,updateImpact,avatarResearch,dailyBrief,sanitizeJournal,creatorActions}=await import('./lib/research.js');
 const A=86400000,T=Date.UTC(2026,11,25,12);
 const pts=Array.from({length:22},(_,i)=>({t:T-(21-i)*A,players:100+i*10,source:'DevStack'}));
 const g={id:999,name:'Research Game',genre:'Adventure',playing:310,source:'DevStack',observedAt:new Date(T).toISOString(),points:pts};
 const s=gameSignal(g,T);assert.equal(s.change24h,3.3);assert.equal(s.change7d,29.2);assert.equal(s.stage,'Growth signal');
 assert.equal(gameSignal({...g,points:pts.map(({source,...p})=>p)},T).change24h,null);
 assert.equal(gameSignal({...g,points:pts.map(p=>({...p,source:'Roblox public'}))},T).change24h,3.3); // latest same UTC instant stays as the actual history, no blend
 const m=marketResearch({games:[g,...[1,2,3].map((x)=>({...g,id:x,name:'Peer '+x,points:pts.map(p=>({...p,players:p.players-x*20})),playing:310-x*20}))],eligible:4,archiveTotal:100},T);
 assert.equal(m.observed,4);assert.equal(m.with7d,4);assert.equal(m.genres.length,1);assert.equal(benchmark(g,m.games,T).percentile,100);
 assert.equal(benchmark(g,m.games.slice(0,2),T).percentile,null);
 const imp=updateImpact(g,'2026-12-15',T);assert.equal(imp.status,'ready');assert.equal(imp.beforeN,7);assert.equal(imp.afterN,7);assert.ok(imp.change>0);
 assert.equal(updateImpact(g,'2026-12-24',T).status,'insufficient');
 const items=[{id:1,type:'Asset',name:'Hat',price:50,priceKind:'Listing'},{id:2,type:'Bundle',name:'Bundle',price:80,priceKind:'Resale asking price'}];
 const key='catalog-v2|all|sales|3|';
 const av=avatarResearch([{day:'2026-12-24',value:{key,items}},{day:'2026-12-25',value:{key,items:[{...items[1],price:100,priceKind:'Listing'},{...items[0],price:65}]}}]);
 assert.equal(av.items[0].rankChange,1);assert.equal(av.items[0].priceChange,null);assert.equal(av.items[1].priceChange,15);assert.equal(av.history.length,2);
 assert.equal(dailyBrief(m).rising.length,4);assert.ok(creatorActions(s,benchmark(g,m.games,T),imp,{known:3}).length>=3);
 const journal=sanitizeJournal({projects:[],tasks:[{key:'one',title:'Test',done:true,metric:'Retention',privateToken:'noise'}],avatarWatch:[items[0],items[0]],genre:'Adventure'});
 assert.equal(journal.avatarWatch.length,1);assert.equal(journal.tasks[0].privateToken,undefined);assert.equal(journal.tasks[0].done,true);
 console.log('V5.5 research tests passed: cohort/source coverage, peers, update impact, avatar price-kind/rank, brief, journal.');
}
{
 const {collectResearch,researchFeed,researchMarket}=await import('./lib/research-server.js');
 const old=globalThis.fetch,config={url:'https://br55test.supabase.co',key:'test-key-not-real-secret-123'};
 let calls=[],claimed=false;const snapshots={brief:[],avatar:[]},now=Date.now();
 globalThis.fetch=async(u,o)=>{const url=new URL(u),method=url.pathname.split('/').at(-1),body=JSON.parse(o?.body||'{}');calls.push([url.hostname,method,body.p_op]);
  if(method==='br55_daily_feed'){if(body.p_op==='claim'){const fresh=!claimed;claimed=true;return Response.json({brief:fresh,avatar:fresh});}if(body.p_op==='record'){snapshots[body.p_kind].push({day:new Date(now).toISOString().slice(0,10),value:body.p_value});return Response.json({stored:true});}if(body.p_op==='read')return Response.json({snapshots:snapshots[body.p_kind]});}
  if(method==='br55_market')return Response.json({eligible:1,archiveTotal:10,genreOptions:['Adventure'],games:[{id:32,name:'Archive sample',genre:'Adventure',playing:50,source:'DevStack',observedAt:new Date(now).toISOString(),points:[{t:now-1000,players:50,source:'DevStack'}]}]});
  if(url.hostname==='catalog.roblox.com')return Response.json({data:[{id:987,type:'Asset',itemType:'Asset',name:'Test Hat',price:25}]});
  throw Error('Unexpected research request');
 };
 try{
  assert.deepEqual(await collectResearch(config),{brief:'stored',avatar:'stored'});
  assert.deepEqual(await collectResearch(config),{brief:'not due or cooling down',avatar:'not due or cooling down'});
  assert.equal(calls.filter(x=>x[0]==='catalog.roblox.com').length,1);
  assert.equal((await researchMarket('','',config)).observed,1);
  assert.equal((await researchFeed('brief',config)).snapshots.length,1);
  assert.equal((await researchFeed('avatar',config)).items[0].price,25);
  assert.deepEqual(await collectResearch(config,{deadline:Date.now()+10}),{brief:'deferred',avatar:'deferred'});
 }finally{globalThis.fetch=old;}
 console.log('V5.5 collector tests passed: daily claim, stored brief/list, no duplicate provider requests, bounded deadline.');
}

// V5.6 economy lab: deterministic accounting, bounded values and file validation.
{
 const {exampleDraft,validateDraft,importDraft,simulate,compareDraft,resultsCSV}=await import('./lib/economy-lab.js');
 const d=exampleDraft(),assertNear=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),a+' != '+b);
 const simple={wallet:0,reward:10,actions:1,passive:0,fixedSink:0,sinkPct:0,firstCost:100,costGrowth:2,earnGrowth:2,minutesDay:20};
 const shared={goal:2,days:1,targetWait:9};
 const s=simulate(simple,shared);assert.equal(s.level,2);assert.equal(s.goalMinutes,20);assert.equal(s.goalDays,1);assert.equal(s.rows[0].wait,10);assert.equal(s.rows[1].wait,10);assert.equal(s.rows[0].paybackMinutes,10);assert.equal(s.overTarget,2);assert.equal(s.earned,300);assert.equal(s.upgradeSpend,300);assert.equal(s.endingWallet,0);
 const after=simulate(simple,{...shared,days:2});assert.equal(after.earned,1100);assert.equal(after.endingWallet,800);
 const immediate=simulate({...simple,wallet:300,reward:0},{...shared,days:1});assert.equal(immediate.goalMinutes,0);assert.equal(immediate.level,2);assert.equal(immediate.endingWallet,0);
 const blocked=simulate({...simple,wallet:5,reward:0,fixedSink:2},shared);assert.equal(blocked.level,0);assert.equal(blocked.goalMinutes,null);assert.equal(blocked.unfunded,35);assert.equal(blocked.recurring,5);assert.equal(blocked.endingWallet,0);
 const gated=simulate({...simple,sinkPct:100},shared);assert.equal(gated.level,0);assert.equal(gated.earned,gated.recurring);
 const future=simulate({...simple,firstCost:1000},shared);assert.equal(future.blocked.reason,'Beyond comparison horizon');assert.equal(future.endingWallet,200);
 assert.deepEqual(compareDraft({...d,b:{...d.a}}).a,compareDraft({...d,b:{...d.a}}).b);
 assert.equal(validateDraft({...d,a:{...d.a,reward:''}}).valid,false);
 assert.equal(validateDraft({...d,a:{...d.a,reward:null}}).valid,false);
 assert.equal(validateDraft({...d,shared:{...d.shared,goal:2.2}}).valid,false);
 assert.equal(validateDraft({...d,a:{...d.a,costGrowth:Infinity}}).valid,false);
 assert.throws(()=>importDraft('{"version":9}'));assert.throws(()=>importDraft('x'.repeat(40001)));assert.throws(()=>importDraft(JSON.stringify({...d,a:{...d.a,wallet:-1}})));
 assert.deepEqual(importDraft(JSON.stringify({...d,secret:'not copied'})),d);
 assert.ok(!resultsCSV({...d,name:'=IMPORTDATA("bad")'}).includes('IMPORTDATA'));
 // Deterministic pseudo-random stress cases across normal and extreme inputs.
 let seed=17;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<500;i++){
  const x={wallet:rnd()*1e5,reward:rnd()*1e5,actions:rnd()*100,passive:rnd()*1e4,fixedSink:rnd()*1e4,sinkPct:rnd()*100,firstCost:1+rnd()*1e6,costGrowth:1+2*rnd(),earnGrowth:1+2*rnd(),minutesDay:1+rnd()*1439};
  const p=simulate(x,{goal:40,days:90,targetWait:30});
  assert.ok(p.rows.length<=40&&p.endingWallet>=0&&p.unfunded>=0&&Number.isFinite(p.earned));
  assertNear(p.startingWallet+p.earned,p.recurring+p.upgradeSpend+p.endingWallet);
  for(let j=0;j<p.rows.length;j++)assert.ok(p.rows[j].totalMinutes<=p.horizon+1e-8&&p.rows[j].wait>=0&&(!j||p.rows[j].totalMinutes>=p.rows[j-1].totalMinutes));
 }
 console.log('V5.6 Economy Lab tests passed: exact milestones, post-goal flows, immediate/blocked/zero-income cases, accounting conservation (500 stress cases), input and file validation, CSV safety.');
}
