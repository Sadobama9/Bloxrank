import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../public/funnel-lab.html',import.meta.url),'utf8');
const pure=html.split("<script>\n'use strict';")[1].split('// END PURE FUNCTIONS')[0];
const box={};vm.createContext(box);vm.runInContext(pure,box);
const {analyzeCSV,reportCSV,parseCSV}=box;
const a=analyzeCSV('step,baseline,candidate\nStart,100,80\nMiddle,50,60\nEnd,25,40');
assert.equal(a.rows[2].aStart,25);assert.equal(a.rows[2].bStart,50);assert.equal(a.rows[2].delta,25);assert.equal(a.a.absolute.step,'Middle');assert.equal(a.a.relative.step,'Middle');
const b=analyzeCSV('step,baseline,candidate\r\n"Join, game",10,\r\nEnd,0,\r\nFinish,0,');assert.equal(b.rows[2].aPrior,null);assert.equal(b.mode,false);assert.equal(b.rows[2].bStart,null);
assert.equal(parseCSV('"A ""quoted"" label",1,2')[0][0],'A "quoted" label');
assert.match(reportCSV(analyzeCSV('step,baseline,candidate\n=1+1,10,\nFinish,5,'),'demo'),/"'=1\+1"/);
for(const s of ['Start,0,1\nEnd,0,1','Start,10,1\nEnd,11,1','Start,10,\nEnd,1,1','Start,10,\nstart,1,','Start,-1,\nEnd,0,','Start,10,\nEnd,1.5,','Start,1000000001,\nEnd,0,','Start,10,\nEnd,0,,','"Bad,10,\nEnd,0,','Start,10,\n"Bad"x,0,'])assert.throws(()=>analyzeCSV('step,baseline,candidate\n'+s));
for(let k=1;k<=500;k++){const x=k*7,y=k*13;let na=x,nb=y;let s='step,baseline,candidate\nStart,'+x+','+y;for(let i=1;i<=12;i++){na=Math.floor(na*(0.3+((k+i)%7)/10));nb=Math.floor(nb*(0.3+((k*i)%7)/10));s+='\nStage '+i+','+na+','+nb;}const r=analyzeCSV(s);assert.equal(r.rows.slice(1).reduce((sum,z)=>sum+z.aLost,0),x-na);assert.equal(r.rows.slice(1).reduce((sum,z)=>sum+z.bLost,0),y-nb);assert.ok(r.rows.every(z=>z.aStart>=0&&z.aStart<=100&&z.bStart>=0&&z.bStart<=100));}
console.log('Funnel Lab: exact cases, quoted CSV, 10 invalid cases, export safety, 500 conservation stress cases passed.');

const {wilson,completionUncertainty}=box;
const w=wilson(50,100);assert.ok(Math.abs(w[0]-.4038315)<1e-6);assert.ok(Math.abs(w[1]-.5961685)<1e-6);
assert.equal(wilson(0,10)[0],0);assert.equal(wilson(10,10)[1],1);assert.throws(()=>wilson(11,10));assert.throws(()=>wilson(0,0));
assert.equal(completionUncertainty(b).b,null);assert.ok(completionUncertainty(a).difference[0]>0);
const same=completionUncertainty(analyzeCSV('step,baseline,candidate\nStart,100,100\nEnd,30,30'));assert.ok(same.difference[0]<0&&same.difference[1]>0);
for(let n=1;n<=500;n++){const k=Math.floor(n*.37),v=wilson(k,n);assert.ok(v[0]>=0&&v[0]<=k/n&&v[1]>=k/n&&v[1]<=1);const r=analyzeCSV(`step,baseline,candidate\nStart,${n},${n+1}\nEnd,${k},${Math.floor(n*.6)}`);const d=completionUncertainty(r).difference,p=r.rows[1].delta/100;assert.ok(d[0]>=-1&&d[1]<=1&&d[0]<=p+1e-12&&d[1]>=p-1e-12);}
console.log('Funnel Lab: Wilson/Newcombe reference, boundary and 500 interval stress cases passed.');
