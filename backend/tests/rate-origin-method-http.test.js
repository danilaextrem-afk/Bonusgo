import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-rate-origin-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const post=(route,headers={})=>fetch(base+route,{method:'POST',headers:{'content-type':'application/json',...headers},body:'{}'});
test('cross-site Origin blocks state-changing API before JSON parsing',async()=>{
 const r=await post('/api/auth/login',{origin:'https://attacker.invalid'});
 assert.equal(r.status,403);assert.match((await r.json()).error,/источник/i);assert.match(r.headers.get('cache-control'),/no-store/);
});
test('Sec-Fetch-Site cross-site blocks mutation even with local Origin',async()=>{
 const r=await post('/api/auth/login',{origin:base,'sec-fetch-site':'cross-site'});
 assert.equal(r.status,403);assert.match((await r.json()).error,/Межсайтовый/);
});
test('method policy precedes CSRF checks and returns Allow',async()=>{
 const r=await fetch(base+'/api/auth/login',{method:'GET',headers:{origin:'https://attacker.invalid','sec-fetch-site':'cross-site'}});
 assert.equal(r.status,405);assert.equal(r.headers.get('allow'),'POST');
});

test('empty login email is rejected as 401 rather than an internal error',async()=>{
 const r=await post('/api/auth/login');assert.equal(r.status,401);assert.match(r.headers.get('cache-control'),/no-store/);
});

test('authentication throttle returns 429 and Retry-After without cache',async()=>{
 let throttled=null;
 for(let i=0;i<14;i++){
  const r=await post('/api/auth/register');
  if(r.status===429){throttled=r;break;}
  assert.equal(r.status,400);
 }
 assert.ok(throttled,'auth limiter should throttle within 14 attempts');
 assert.ok(Number(throttled.headers.get('retry-after'))>0);
 assert.match(throttled.headers.get('cache-control'),/no-store/);
 assert.match((await throttled.json()).error,/Слишком много запросов/);
});
