import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-export-http-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
async function request(url,cookie='',method='GET',body){const response=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw}return {status:response.status,data,headers:response.headers};}
async function makeUser(email,name){assert.equal((await request('/api/auth/register','','POST',{email,password:'P@ssw0rd_for_test_2026!'})).status,201);const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'P@ssw0rd_for_test_2026!'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const org=await request('/api/organizations',cookie,'POST',{name,country:'RU'});assert.equal(org.status,201);return {cookie,org:org.data.id};}
const a=await makeUser('export-a@example.org','Export Company A');
const b=await makeUser('export-b@example.org','Export Company B');
const created=await request(`/api/reports?orgId=${a.org}`,a.cookie,'POST',{filename:'tenant-private.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',csv:'ID;Expected;Actual\nPRIVATE_A1;100;90',mapping:{id:'ID',expected:'Expected',actual:'Actual'}});
assert.equal(created.status,201);
const report=created.data.id,line=created.data.entries[0].line;
assert.equal((await request(`/api/reports/${report}/reviews?orgId=${a.org}`,a.cookie,'PATCH',{line,state:'investigating',note:'SECRET_TENANT_A_REVIEW'})).status,200);
test('owner can view report, evidence, history, CSV and account export',async()=>{
 for(const suffix of ['', '/evidence',`/reviews/history?line=${line}`,'/export?format=csv']){
  const url=`/api/reports/${report}${suffix}${suffix.includes('?')?'&':'?'}orgId=${a.org}`;
  const r=await request(url,a.cookie);assert.equal(r.status,200,url);
 }
 const own=await request('/api/account/export',a.cookie);assert.equal(own.status,200);assert.ok(own.data.reports.some(r=>r.id===report));assert.match(JSON.stringify(own.data),/SECRET_TENANT_A_REVIEW/);
});
test('other user cannot read report, evidence, history, CSV or XLSX, even with owner org ID',async()=>{
 for(const org of [a.org,b.org])for(const suffix of ['', '/evidence',`/reviews/history?line=${line}`,'/export?format=csv','/export?format=xlsx']){
  const url=`/api/reports/${report}${suffix}${suffix.includes('?')?'&':'?'}orgId=${org}`;
  const r=await request(url,b.cookie);assert.ok([403,404].includes(r.status),`${url}: ${r.status}`);assert.doesNotMatch(String(typeof r.data==='string'?r.data:JSON.stringify(r.data)),/SECRET_TENANT_A_REVIEW|PRIVATE_A1/);
 }
});
test('other user account export and report listing contain no owner data',async()=>{
 const exp=await request('/api/account/export',b.cookie);assert.equal(exp.status,200);assert.equal(exp.data.reports.length,0);assert.equal(exp.data.reviewHistory.length,0);assert.doesNotMatch(JSON.stringify(exp.data),/PRIVATE_A1|SECRET_TENANT_A_REVIEW|tenant-private.csv/);
 const list=await request(`/api/reports?orgId=${b.org}`,b.cookie);assert.equal(list.status,200);assert.deepEqual(list.data,[]);
});
test('unauthenticated requests cannot export private data',async()=>{
 for(const url of ['/api/account/export',`/api/reports/${report}?orgId=${a.org}`,`/api/reports/${report}/evidence?orgId=${a.org}`,`/api/reports/${report}/export?orgId=${a.org}`]){
  const r=await request(url);assert.equal(r.status,401,url);
 }
});
