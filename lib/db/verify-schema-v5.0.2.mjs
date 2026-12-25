import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const db=new PGlite();
await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
for(const name of ['schema-v4.3.sql','schema-v4.6.sql','schema-v5.sql','schema-v5.0.2.sql']){
 const sql=await fs.readFile(new URL('./'+name,import.meta.url),'utf8');await db.exec(sql);
}
await db.exec("insert into public.br43_games(universe_id,place_id,name) values(42,420,'Existing Game');");
const sql=await fs.readFile(new URL('./schema-v5.0.2.sql',import.meta.url),'utf8');
// Exercise the same conversion used for the mobile-friendly .txt file.
const compact=sql.split('\n').filter(l=>!l.trim().startsWith('--')).map(l=>l.trim()).filter(Boolean).join(' ');
await db.exec(compact);
assert.equal((await db.query('select count(*)::int n from public.br43_games')).rows[0].n,1);
const owner='a'.repeat(64),other='b'.repeat(64),key='c'.repeat(64);
await db.exec('set role service_role');
const rpc=async(op,{who=owner,id=null,model=null,units=null,budget=9000,cache=null,value=null}={})=>(await db.query('select public.br51_ai($1,$2,$3::uuid,$4,$5,$6,$7,$8::jsonb) result',[op,who,id,model,units,budget,cache,value?JSON.stringify(value):null])).rows[0].result;
assert.equal((await rpc('status')).remaining,20);
const id=randomUUID();
assert.equal((await rpc('claim',{id,model:'fast',units:20})).allowed,true);
assert.equal((await rpc('status')).used,20);
assert.equal((await rpc('settle',{id,units:8})).ok,true);
assert.equal((await rpc('settle',{id,units:1})).ok,false);
assert.equal((await rpc('settle',{id,who:other,units:1})).ok,false);
assert.equal((await rpc('status')).used,8);
assert.equal((await rpc('status',{who:other})).remaining,20);
for(let n=0;n<3;n++)assert.equal((await rpc('claim',{id:randomUUID(),model:'fast',units:10})).allowed,true);
assert.equal((await rpc('claim',{id:randomUUID(),model:'fast',units:10})).reason,'minute');
await db.exec("update public.br51_ai_requests set created_at=now()-interval '2 minutes'");
assert.equal((await rpc('claim',{id:randomUUID(),model:'deep',units:4501})).reason,'deep');
for(let n=0;n<5;n++){assert.equal((await rpc('claim',{id:randomUUID(),model:'deep',units:10})).allowed,true);await db.exec("update public.br51_ai_requests set created_at=now()-interval '2 minutes'");}
assert.equal((await rpc('claim',{id:randomUUID(),model:'deep',units:10})).reason,'deep');
assert.equal((await rpc('claim',{id:randomUUID(),model:'fast',units:8999,who:other})).reason,'daily');
for(let n=0;n<11;n++){assert.equal((await rpc('claim',{id:randomUUID(),model:'fast',units:10})).allowed,true);await db.exec("update public.br51_ai_requests set created_at=now()-interval '2 minutes'");}
assert.equal((await rpc('status')).remaining,0);
assert.equal((await rpc('claim',{id:randomUUID(),model:'fast',units:10})).reason,'daily');
assert.equal((await rpc('lookup',{cache:key})).value,null);
await rpc('store',{cache:key,value:{answer:'Public preset'}});
assert.equal((await rpc('lookup',{cache:key})).value.answer,'Public preset');
await db.exec("update public.br51_ai_cache set expires_at=now()-interval '1 minute'");
assert.equal((await rpc('lookup',{cache:key})).value,null);
await db.exec('reset role;set role anon;');
await assert.rejects(db.query('select * from public.br51_ai_requests'));
await assert.rejects(db.query('select * from public.br51_ai_cache'));
await assert.rejects(db.query("select public.br51_ai('status')"));
await db.close();
console.log('V5.0.2 SQL verified: additive/rerunnable compact migration, existing archive intact, shared compute reservation, idempotent actual-unit settlement, account/minute/deep caps, cache expiry, and service-role-only privileges.');
