import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-cache-http-'));
process.env.DB_PATH=path.join(dir,'cache.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
const get=(route,options={})=>fetch(base+route,options);
function assertPrivate(r){
 const cache=r.headers.get('cache-control')||'';
 for(const directive of ['private','no-store','no-cache','max-age=0','must-revalidate'])assert.ok(cache.includes(directive),cache);
 assert.equal(r.headers.get('pragma'),'no-cache');assert.equal(r.headers.get('expires'),'0');
 assert.equal(r.headers.get('vary'),'Cookie');assert.match(r.headers.get('x-robots-tag')||'',/noindex/);
}
test('private and unauthenticated API errors are never cacheable',async()=>{
 for(const route of ['/api/account/export','/api/reports?orgId=missing','/api/not-found']){const r=await get(route);assertPrivate(r);assert.ok(r.status>=400);}
});
test('synthetic API demo and its errors are never cacheable',async()=>{
 const r=await get('/api/demo/operations');assert.equal(r.status,200);assertPrivate(r);
});
test('authenticated JSON and CSV/XLSX exports are never cacheable',async()=>{
 const email='cache-test@example.org',password='P@ssw0rd_for_test_2026!';
 const post=(route,body,cookie='')=>get(route,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 let r=await post('/api/auth/register',{email,password});assert.equal(r.status,201);assertPrivate(r);
 r=await post('/api/auth/login',{email,password});assert.equal(r.status,200);assertPrivate(r);
 const cookie=r.headers.get('set-cookie').split(';')[0];
 r=await post('/api/organizations',{name:'Cache Test Organization',country:'RU'},cookie);assert.equal(r.status,201);const org=(await r.json()).id;
 r=await post(`/api/reports?orgId=${org}`,{filename:'cache.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',csv:'ID;Expected;Actual\nC1;100;90',mapping:{id:'ID',expected:'Expected',actual:'Actual'}},cookie);
 assert.equal(r.status,201);const report=(await r.json()).id;
 for(const route of ['/api/account/export',`/api/reports/${report}?orgId=${org}`,`/api/reports/${report}/export?orgId=${org}&format=csv`,`/api/reports/${report}/export?orgId=${org}&format=xlsx`]){
  const response=await get(route,{headers:{cookie}});assert.equal(response.status,200,route);assertPrivate(response);
 }
});
