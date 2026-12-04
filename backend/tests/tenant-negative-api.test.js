import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-negative-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
async function call(url,cookie='',method='GET',body){const r=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const t=await r.text();return {status:r.status,body:t?JSON.parse(t):null};}
async function user(email,name){assert.equal((await call('/api/auth/register','','POST',{email,password:'P@ssw0rd_for_test_2026!'})).status,201);const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'P@ssw0rd_for_test_2026!'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const org=await call('/api/organizations',cookie,'POST',{name,country:'RU'});assert.equal(org.status,201);return {cookie,org:org.body.id};}
const a=await user('negative-a@example.org','Company A');const b=await user('negative-b@example.org','Company B');
const created=await call(`/api/reports?orgId=${a.org}`,a.cookie,'POST',{filename:'audit.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',csv:'ID;Expected;Actual\nA1;100;90',mapping:{id:'ID',expected:'Expected',actual:'Actual'}});
assert.equal(created.status,201);const report=created.body.id,line=created.body.entries[0].line;
assert.equal((await call(`/api/reports/${report}/reviews?orgId=${a.org}`,a.cookie,'PATCH',{line,state:'investigating',note:'Internal note'})).status,200);
test('cross-tenant review history and evidence cannot be read',async()=>{for(const suffix of [`/reviews/history?orgId=${b.org}&line=${line}`,`/evidence?orgId=${b.org}`,`?orgId=${b.org}`]){const r=await call(`/api/reports/${report}${suffix}`,b.cookie);assert.equal(r.status,404);assert.doesNotMatch(JSON.stringify(r.body),/Internal note/);}});
test('forged organization identifiers cannot expose reports or history',async()=>{for(const org of ['not-a-uuid',a.org+'%27',a.org+'%00','00000000-0000-4000-8000-000000000000']){const r=await call(`/api/reports/${report}/reviews/history?orgId=${org}&line=${line}`,b.cookie);assert.ok([403,404].includes(r.status));assert.doesNotMatch(JSON.stringify(r.body),/Internal note/);}});
test('invalid review history line numbers fail closed',async()=>{for(const lineValue of ['0','-1','1.5','NaN','Infinity','999999999999999999999','abc']){const r=await call(`/api/reports/${report}/reviews/history?orgId=${a.org}&line=${lineValue}`,a.cookie);assert.equal(r.status,400);}});
test('cross-tenant mutation cannot modify existing review',async()=>{const r=await call(`/api/reports/${report}/reviews?orgId=${b.org}`,b.cookie,'PATCH',{line,state:'explained',note:'forged'});assert.equal(r.status,404);const own=await call(`/api/reports/${report}/reviews/history?orgId=${a.org}&line=${line}`,a.cookie);assert.equal(own.status,200);assert.equal(own.body.length,1);assert.equal(own.body[0].note,'Internal note');});
