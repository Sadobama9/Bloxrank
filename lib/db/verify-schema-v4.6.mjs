import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite();
const old=await fs.readFile(new URL('./schema-v4.3.sql',import.meta.url),'utf8');
const upgrade=await fs.readFile(new URL('./schema-v4.6.sql',import.meta.url),'utf8');
await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
await db.exec(old);
const w=async(op,data={},token='x'.repeat(36))=>(await db.query('select public.br43_write($1,$2,$3::jsonb) as result',[op,token,JSON.stringify(data)])).rows[0].result;
const r=async(mode,id=null,q='',sort='recent',page=1)=>(await db.query('select public.br43_read($1,$2,$3,$4,$5,30) as result',[mode,id,q,sort,page])).rows[0].result;
const game={id:10,placeId:100,name:'Existing game',playing:0,visits:22,favorites:4,rating:95,genre:'Adventure'};
await db.exec('set role service_role;');
await w('claim');await w('ingest',{rows:[game]});await w('seed',{places:[101,102]});await w('finish',{result:'ok',requests:2});
await db.exec('reset role;');
await db.exec(upgrade);await db.exec(upgrade);
assert.equal((await r('status')).games,1);
assert.equal((await r('history',10)).points[0].source,'DevStack');
await db.exec("update public.br43_state set last_started=now()-interval '20 minutes'; set role service_role;");
const c=await w('claim');assert.equal(c.web.enabled,true);assert.equal(c.web.seedDue,true);
await assert.rejects(w('web_seed',{rows:[]},'z'.repeat(36)));
const seed=await w('web_seed',{rows:[
 {placeId:101,path:'/games/101/First-Verified-Later',slug:'First Verified Later'},
 {placeId:101,path:'/games/101/First-Verified-Later',slug:'Duplicate'},
 {placeId:103,path:'/games/103/Web-Example',slug:'Web Example'},
 {placeId:104,path:'https://evil.test/games/104',slug:'Bad host'},
 {placeId:105,path:'/games/106/Mismatched',slug:'Bad mismatch'},
 {placeId:100,path:'/games/100/Existing',slug:'Already verified'}
],shard:2,offset:5000,shards:5});
assert.equal(seed.added,2);
let status=await r('status');assert.equal(status.pending,3);assert.equal(status.web.pending,2);assert.equal(status.web.offset,5000);
assert.equal((await r('web',null,'Web Example')).games[0].placeId,103);
assert.deepEqual((await w('pick')).places,[102]);
assert.equal((await w('web_pick')).places.length,2);
assert.equal((await w('web_links',{rows:[{placeId:107,path:'/games/107/Linked',slug:'Linked'}]})).added,1);
assert.equal((await r('status')).web.offset,5000);
assert.equal((await r('web',null,'Linked')).games.length,1);
await w('web_defer',{places:[107]});
const webGame={...game,id:11,placeId:101,name:'Verified Web Game',playing:3,source:'Roblox public'};
assert.equal((await w('ingest',{rows:[webGame]})).saved,1);
const history=(await r('history',11)).points;assert.equal(history[0].source,'Roblox public');
assert.equal((await r('catalog',null,'Verified Web')).games[0].webVerified,true);
assert.equal((await r('web',null,'First Verified Later')).games.length,0);
await w('web_defer',{places:[103]});assert.equal((await w('web_pick')).places.length,0);
await w('web_pause',{result:'rate limited',seconds:7200});assert.equal((await r('status')).web.result,'rate limited');
await w('finish',{result:'ok',requests:6});
await db.exec('reset role; set role anon;');
await assert.rejects(db.query("select public.br43_read('web')"));await assert.rejects(db.query("select * from public.br43_candidates"));
await db.exec("reset role; update public.br43_state set last_started=now()-interval '20 minutes'; update public.br43_games set next_due=now()-interval '1 day'; set role service_role;");
const c2=await w('claim');assert.equal(c2.web.paused,true);assert.equal(c2.web.seedDue,false);
assert.equal((await w('web_pick')).games[0].id,11);
assert.equal((await w('pick')).games[0].universe_id,10);
await w('finish',{result:'ok',requests:0});
await db.close();
console.log('V4.6 migration passed against existing V4.3 data: additive/rerun, source tagging, dedup and candidate promotion, web pagination, identity validation, persisted cursor, cooldown, queue split, leases and RLS.');
