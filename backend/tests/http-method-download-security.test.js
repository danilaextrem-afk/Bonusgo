import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-method-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const request=(url,options={})=>fetch(base+url,options);
function privateHeaders(r){
 const c=r.headers.get('cache-control')||'';
 for(const part of ['private','no-store','no-cache','max-age=0','must-revalidate'])assert.ok(c.includes(part),c);
 assert.equal(r.headers.get('pragma'),'no-cache');assert.equal(r.headers.get('expires'),'0');
 assert.equal(r.headers.get('vary'),'Cookie');assert.match(r.headers.get('x-robots-tag')||'',/noindex/);
 assert.equal(r.headers.get('x-content-type-options'),'nosniff');
}
const password='P@ssw0rd_for_test_2026!';
async function post(route,body,cookie='') {return request(route,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});}
async function fixture(){
 let r=await post('/api/auth/register',{email:'method-test@example.org',password});assert.equal(r.status,201);
 r=await post('/api/auth/login',{email:'method-test@example.org',password});assert.equal(r.status,200);
 const cookie=r.headers.get('set-cookie').split(';')[0];
 r=await post('/api/organizations',{name:'Method Test',country:'RU'},cookie);assert.equal(r.status,201);const org=(await r.json()).id;
 r=await post(`/api/reports?orgId=${org}`,{filename:'data.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',csv:'ID;Expected;Actual\nA1;100;90',mapping:{id:'ID',expected:'Expected',actual:'Actual'}},cookie);assert.equal(r.status,201);return {cookie,org,report:(await r.json()).id};
}
test('GET and HEAD errors keep private headers and HEAD has no body',async()=>{
 for(const method of ['GET','HEAD'])for(const route of ['/api/account/export','/api/reports/not-found?orgId=unknown','/api/unknown']){
  const r=await request(route,{method});assert.ok(r.status>=400,`${method} ${route}: ${r.status}`);privateHeaders(r);
  if(method==='HEAD')assert.equal(await r.text(),'');
 }
});
test('private app GET/HEAD and unsupported methods do not leak cacheable content',async()=>{
 for(const method of ['GET','HEAD']){
  const r=await request('/app',{method});assert.equal(r.status,200);privateHeaders(r);
  if(method==='HEAD')assert.equal(await r.text(),'');
 }
 const r=await request('/app',{method:'OPTIONS'});assert.equal(r.status,405);privateHeaders(r);
});
test('authenticated exports set safe attachment headers; HEAD never returns file bytes',async()=>{
 const {cookie,org,report}=await fixture();
 for(const [route,name] of [
  ['/api/account/export','sellerguard-account-export.json'],
  [`/api/reports/${report}/evidence?orgId=${org}`,''],
  [`/api/reports/${report}/export?orgId=${org}&format=csv`,'sellerguard-review.csv'],
  [`/api/reports/${report}/export?orgId=${org}&format=xlsx`,'sellerguard-review.xlsx']
 ]){
  const r=await request(route,{headers:{cookie}});assert.equal(r.status,200,route);privateHeaders(r);
  assert.equal(r.headers.get('x-download-options'),'noopen');
  assert.match(r.headers.get('content-disposition')||'',/^attachment; filename="[a-z0-9._-]+"$/);
  if(name)assert.ok(r.headers.get('content-disposition').includes(name));
  assert.ok((await r.arrayBuffer()).byteLength>0);
  const head=await request(route,{method:'HEAD',headers:{cookie}});privateHeaders(head);
  assert.equal(await head.text(),'');
  assert.ok(head.status>=400,'HEAD API downloads must not expose a successful unimplemented export');
 }
});
