import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-origin-edge-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const request=(headers={})=>fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',...headers},body:'{}'});
test('spoofed Host cannot authorize a hostile Origin',async()=>{
 const r=await request({host:'attacker.invalid',origin:'https://attacker.invalid'});
 assert.equal(r.status,403);assert.match(r.headers.get('cache-control'),/no-store/);
});
test('opaque Origin null cannot authorize a mutation',async()=>{
 const r=await request({origin:'null'});assert.equal(r.status,403);
});
test('multiple Origins in one header cannot authorize a mutation',async()=>{
 const r=await request({origin:`${base}, https://attacker.invalid`});assert.equal(r.status,403);
});
test('local trusted Origin passes CSRF guard and reaches authentication',async()=>{
 const r=await request({origin:base,'sec-fetch-site':'same-origin'});assert.equal(r.status,401);
});
