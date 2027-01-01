import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../public/retention-lab.html',import.meta.url),'utf8');
const box={};vm.createContext(box);vm.runInContext(html.split("<script>\n'use strict';")[1].split('// END PURE FUNCTIONS')[0],box);
const {analyzeRetention:a,reportCSV}=box,head='cohort_date,new_users,d1,d7,d30\n';
const r=a(head+'2026-11-01,100,40,0,10\n2026-11-02,300,90,,30\n2026-12-29,50,20,,\n2026-12-30,80,,,','2026-12-30','2026-12-01');
assert.ok(Math.abs(r.summary[0].rate-150/450*100)<1e-10);assert.equal(r.summary[1].rate,0);assert.equal(r.summary[1].coverage,25);assert.equal(r.summary[1].pending,2);assert.equal(r.summary[1].missing,1);assert.equal(r.summary[2].rate,10);assert.equal(r.before[0].rate,32.5);assert.equal(r.after[0].rate,40);assert.equal(r.after[2].rate,null);assert.equal(r.rows[0].cells[1].status,'observed');assert.match(reportCSV(r),/2026-12-30,80,D1,pending,,/);
for(const line of ['2026-02-30,100,1,1,1','2026-12-31,100,,,','2026-12-30,100,0,,','2026-11-01,0,,,','2026-11-01,100,101,,','2026-11-01,100,-1,,','2026-11-01,100,1.2,,','2026-11-01,100,=1+1,,','2026-11-01,100,1,1,1\n2026-11-01,100,1,1,1','2026-11-01,100,1,1,1,1'])assert.throws(()=>a(head+line,'2026-12-30'));
assert.throws(()=>a(head+'2026-11-01,100,1,1,1','2026-12-30','2026-12-31'));assert.throws(()=>a(head+'2026-11-01,100,1,1,1','2026-02-30'));
assert.equal(a(head+'2024-02-29,100,50,,','2024-03-01').summary[0].rate,50);
for(let k=1;k<=500;k++){const x=k*7,y=k*13,ka=Math.floor(x*.3),kb=Math.floor(y*.7);const v=a(head+`2026-11-01,${x},${ka},,\n2026-11-02,${y},${kb},0,`,'2026-12-30');assert.ok(Math.abs(v.summary[0].rate-100*(ka+kb)/(x+y))<1e-10);assert.equal(v.summary[1].coverage,100*y/(x+y));assert.equal(v.summary[2].rate,null);}
console.log('Retention Lab: maturity, zero vs missing, weighted rates, coverage, split, export, leap date, invalid inputs and 500 stress cases passed.');
