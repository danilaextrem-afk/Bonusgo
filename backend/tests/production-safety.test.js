import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const reservePort=async()=>{
 const s=createServer();await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const port=s.address().port;await new Promise(resolve=>s.close(resolve));return port;
};

test('production defaults to read-only synthetic showcase without explicit private-beta opt-in',async()=>{
 const port=await reservePort(),dir=await mkdtemp(path.join(os.tmpdir(),'sellerguard-production-'));
 const child=spawn(process.execPath,['server.js'],{
  cwd:new URL('../',import.meta.url).pathname,
  env:{...process.env,NODE_ENV:'production',PORT:String(port),PUBLIC_URL:`http://127.0.0.1:${port}`,DB_PATH:path.join(dir,'db.sqlite'),SHOWCASE_ONLY:'0',ENABLE_PRIVATE_BETA:'0'},
  stdio:['ignore','pipe','pipe']
 });
 try{
  let health;
  for(let attempt=0;attempt<35;attempt++){
   if(child.exitCode!==null)throw Error('Production server terminated unexpectedly');
   try{health=await fetch(`http://127.0.0.1:${port}/health`);break}catch{await new Promise(resolve=>setTimeout(resolve,75))}
  }
  assert.ok(health,'Production server failed to listen');
  const meta=await health.json();assert.equal(meta.mode,'showcase');
  const reg=await fetch(`http://127.0.0.1:${port}/api/auth/register`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'not-real@example.com',password:'VeryLongPassword123!'})});
  assert.equal(reg.status,503);assert.match((await reg.json()).error,/вымышленными данными/);
  const demo=await fetch(`http://127.0.0.1:${port}/api/demo/operations`);assert.equal(demo.status,200);assert.equal((await demo.json()).synthetic,true);
  const home=await fetch(`http://127.0.0.1:${port}/`);assert.equal(home.status,200);assert.match(await home.text(),/Публичный просмотр/);
 }finally{
  child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve)});
  await rm(dir,{recursive:true,force:true});
 }
});
