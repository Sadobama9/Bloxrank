import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import {readdirSync} from 'node:fs';
import {routes,devMiddleware} from '../dev-api.js';
assert.deepEqual(Object.keys(routes).sort(),readdirSync(new URL('../../api/',import.meta.url)).filter(n=>n.endsWith('.js')).map(n=>'/api/'+n.slice(0,-3)).sort());
const middleware=devMiddleware({...routes,'/api/echo':(req,res)=>res.status(200).json({body:req.body}),'/api/fail':()=>{throw new Error('do not leak secret');}});
const server=createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end('fallback');}));
server.listen(0,'127.0.0.1');await once(server,'listening');
const port=server.address().port;
function call(path,method='GET',body,headers={}){return new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port,path,method,headers},res=>{let data='';res.setEncoding('utf8');res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,data,headers:res.headers}));});r.on('error',reject);r.end(body);});}
try{
 // Invalid horizon exits before any provider access; no real credentials needed.
 let r=await call('/api/v5?mode=config&horizon=2');assert.equal(r.status,400);assert.match(r.data,/Invalid forecast horizon/);assert.match(r.headers['cache-control'],/no-store/);
 r=await call('/api/v5?mode=assistant','POST','{"question":""}',{'content-type':'application/json'});assert.equal(r.status,400);assert.match(r.data,/Enter a question/);
 r=await call('/api/v5?mode=assistant','POST','{bad',{'content-type':'application/json'});assert.equal(r.status,400);
 r=await call('/api/echo','POST','{"name":"é"}');assert.equal(JSON.parse(r.data).body,'{"name":"é"}');
 r=await call('/api/echo','POST','x'.repeat(65537),{'content-length':65537});assert.equal(r.status,413);
 r=await call('/api/echo','POST','x'.repeat(65537),{'transfer-encoding':'chunked'});assert.equal(r.status,413);
 r=await call('/api/fail');assert.equal(r.status,500);assert.doesNotMatch(r.data,/secret/);
 r=await call('/api/nope');assert.equal(r.status,404);assert.equal(r.data,'fallback');
 console.log('Local dev API: all routes, V5 validation, JSON forwarding, declared/chunked limits, sanitized errors and fallback passed.');
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
