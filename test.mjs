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
const idRows=ids=>ids.map(id=>({id,rootPlaceId:id+1000,name:`G${id}`,playing:id,visits:1000-id,creator:{name:'Test'},favoritedCount:4}));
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
const live=await call(games,'/api/games');assert.equal(live.code,200);assert.equal(live.body.games.length,100);assert.equal(new Set(live.body.games.map(g=>g.id)).size,100);assert.deepEqual([live.body.games[0].playing,live.body.games.at(-1).playing],[120,21]);assert.equal(live.body.games[0].placeId,1120);assert.equal(live.body.games[0].rating,75);
assert.deepEqual(view(live.body.games,{q:'g12',genre:'',sort:'playing',only:false},[]).map(g=>g.id),[120]);
const list=await call(catalog,'/api/catalog?page=2');assert.equal(list.code,200);assert.equal(list.body.coverage,85);assert.equal(list.body.games.length,30);assert.equal(list.body.games[0].playing,54);assert.equal((await call(catalog,'/api/catalog?search=Catalog%2085')).body.games.length,1);
const pick=await call(catalog,'/api/catalog?random=1');assert.equal(pick.code,200);assert.ok(pick.body.game.placeId>=1001);assert.equal(pick.headers['Cache-Control'],'no-store');const again=await call(catalog,`/api/catalog?random=1&exclude=${pick.body.game.placeId}`);assert.notEqual(again.body.game.placeId,pick.body.game.placeId);
const detail=await call(catalog,'/api/catalog?place=1001');assert.equal(detail.body.game.id,1);assert.equal(detail.body.game.placeId,1001);assert.equal((await call(catalog,'/api/catalog?id=foo')).code,400);
const h=await call(past,'/api/past?id=1&range=24h');assert.equal(h.code,200);assert.equal(h.body.points.length,2);assert.equal(h.body.points[1].players,150);assert.equal((await call(past,'/api/past?id=1&range=99d')).code,400);
for(const range of ['1h','24h','7d']){const t=await call(trends,`/api/trends?range=${range}`);assert.equal(t.code,200);assert.equal(t.body.covered,100);assert.equal(t.body.rows[0].pct,range==='1h'?10:range==='24h'?-20:5);if(range==='7d')assert.equal(t.body.rows[0].diff,null);}
now+=1000000;devDown=true;const noHist=await call(past,'/api/past?id=2&range=7d');assert.equal(noHist.code,502);const fallback=await call(trends,'/api/trends?range=24h');assert.equal(fallback.code,200);assert.equal(fallback.body.historyUnavailable,true);assert.equal(fallback.body.rows.length,0);assert.ok(fallback.body.chart.length);
roliDown=true;const fallbackCatalog=await call(catalog,'/api/catalog?random=1');assert.equal(fallbackCatalog.code,200);assert.match(fallbackCatalog.body.source,/fallback/);
robloxDown=true;now+=400000;assert.equal((await call(games,'/api/games')).body.stale,true);
assert.equal(historyPoints({points:[[1,999],['invalid',4]]}).length,0);assert.throws(()=>roliRows({success:false}));
Date.now=realNow;globalThis.setTimeout=realTimeout;console.log('Mock tests passed: leaderboard, deduplication, search, pagination, random/exclusion, detail, history, three trend periods, API 401 fallback, stale data, invalid input.');
