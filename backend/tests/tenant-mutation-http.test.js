import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-mutation-http-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
async function req(url,cookie='',method='GET',body){const r=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const t=await r.text();let data;try{data=JSON.parse(t)}catch{data=t}return {status:r.status,data,headers:r.headers};}
async function user(email,name){assert.equal((await req('/api/auth/register','','POST',{email,password:'P@ssw0rd_for_test_2026!'})).status,201);const login=await req('/api/auth/login','','POST',{email,password:'P@ssw0rd_for_test_2026!'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const org=await req('/api/organizations',cookie,'POST',{name,country:'RU'});assert.equal(org.status,201);return {cookie,org:org.data.id};}
const a=await user('mutation-a@example.org','Mutation A'),b=await user('mutation-b@example.org','Mutation B');
const created=await req(`/api/reports?orgId=${a.org}`,a.cookie,'POST',{filename:'mutation.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',csv:'ID;Expected;Actual\nPRIVATE_A_77;100;90',mapping:{id:'ID',expected:'Expected',actual:'Actual'}});
assert.equal(created.status,201);const report=created.data.id,line=created.data.entries[0].line;
test('cross-tenant PATCH cannot alter owner review',async()=>{for(const org of [a.org,b.org]){const r=await req(`/api/reports/${report}/reviews?orgId=${org}`,b.cookie,'PATCH',{line,state:'explained',note:'FORGED_REVIEW'});assert.ok([403,404].includes(r.status));}const owner=await req(`/api/reports/${report}/reviews/history?orgId=${a.org}&line=${line}`,a.cookie);assert.equal(owner.status,200);assert.doesNotMatch(JSON.stringify(owner.data),/FORGED_REVIEW/);});
test('cross-tenant DELETE cannot remove owner report',async()=>{for(const org of [a.org,b.org]){const r=await req(`/api/reports/${report}?orgId=${org}`,b.cookie,'DELETE');assert.ok([403,404].includes(r.status));}assert.equal((await req(`/api/reports/${report}?orgId=${a.org}`,a.cookie)).status,200);});
test('unauthenticated mutation is rejected',async()=>{assert.equal((await req(`/api/reports/${report}?orgId=${a.org}`,'','DELETE')).status,401);assert.equal((await req(`/api/reports/${report}/reviews?orgId=${a.org}`,'','PATCH',{line,state:'explained'})).status,401);});
test('logout invalidates only that session and cannot invalidate another user',async()=>{const second=await req('/api/auth/login','','POST',{email:'mutation-a@example.org',password:'P@ssw0rd_for_test_2026!'});assert.equal(second.status,200);const cookie2=second.headers.get('set-cookie').split(';')[0];assert.equal((await req('/api/me',cookie2)).status,200);assert.equal((await req('/api/auth/logout',a.cookie,'POST')).status,200);assert.equal((await req('/api/me',a.cookie)).status,401);assert.equal((await req('/api/me',cookie2)).status,200);assert.equal((await req('/api/me',b.cookie)).status,200);});
test('account export stays isolated after attempted mutations',async()=>{const exp=await req('/api/account/export',b.cookie);assert.equal(exp.status,200);assert.doesNotMatch(JSON.stringify(exp.data),/PRIVATE_A_77|mutation.csv|FORGED_REVIEW/);});
