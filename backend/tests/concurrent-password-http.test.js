import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-concurrent-password-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
async function req(route,body,cookie=''){
 const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const email='concurrent-rotation@example.test';
const old='Initial_password_2026!';
const a='Changed_password_A_2026!';const b='Changed_password_B_2026!';
test('simultaneous password changes cannot both succeed with stale credentials',async()=>{
 assert.equal((await req('/api/auth/register',{email,password:old})).status,201);
 const login=await req('/api/auth/login',{email,password:old});assert.equal(login.status,200);
 const cookie=login.cookie;
 const results=await Promise.all([a,b].map(newPassword=>req('/api/security/change-password',{currentPassword:old,newPassword},cookie)));
 assert.deepEqual(results.map(r=>r.status).sort((x,y)=>x-y),[200,403]);
 assert.equal((await req('/api/auth/login',{email,password:old})).status,401);
 const valid=await Promise.all([a,b].map(password=>req('/api/auth/login',{email,password})));
 assert.deepEqual(valid.map(r=>r.status).sort((x,y)=>x-y),[200,401]);
});
