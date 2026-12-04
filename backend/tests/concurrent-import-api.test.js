import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-concurrency-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
async function call(route,body,cookie=''){
 const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
}
test('simultaneous identical imports are idempotent within one tenant',async()=>{
 const email='concurrent@example.test',password='P@ssw0rd_for_test_2026!';
 assert.equal((await call('/api/auth/register',{email,password})).status,201);
 const login=await call('/api/auth/login',{email,password});assert.equal(login.status,200);
 const cookie=login.cookie.split(';')[0];
 const org=await call('/api/organizations',{name:'Synthetic org',country:'RU'},cookie);assert.equal(org.status,201);
 const payload={filename:'race.csv',fileType:'csv',csv:'ID;Ожидалось;Фактически получено\nRACE-128;103,04;103,04',platform:'ozon',currency:'RUB',mode:'ledger',mapping:{id:'ID',expected:'Ожидалось',actual:'Фактически получено'}};
 const results=await Promise.all(Array.from({length:5},()=>call(`/api/reports?orgId=${org.body.id}`,payload,cookie)));
 assert.equal(results.filter(r=>r.status===201).length,1,JSON.stringify(results.map(r=>r.status)));
 assert.equal(results.filter(r=>r.status===409).length,4,JSON.stringify(results.map(r=>r.status)));
 assert.equal(db.prepare('SELECT COUNT(*) n FROM reports WHERE org_id=?').get(org.body.id).n,1);
});
