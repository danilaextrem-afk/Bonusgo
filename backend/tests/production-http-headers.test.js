import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

// Test the actual production HTTP server, not only the static HTML meta tags.
test('production HTTP serves security headers and keeps private beta closed', {timeout:20000}, async () => {
 const dir=await mkdtemp(path.join(tmpdir(),'sg-http-'));
 const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(import.meta.dirname,'..'),env:{...process.env,NODE_ENV:'production',PORT:'0',DB_PATH:path.join(dir,'test.sqlite'),PUBLIC_URL:'https://seller.example',SHOWCASE_ONLY:'1',ENABLE_PRIVATE_BETA:'0'},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',x=>output+=x.toString());child.stderr.on('data',x=>output+=x.toString());
 try{
  let port;
  for(let i=0;i<100;i++){const match=output.match(/SELLERGUARD http:\/\/localhost:(\d+)/);if(match){port=Number(match[1]);break;}if(child.exitCode!==null)throw Error('Server exited: '+output);await delay(50);}
  // PORT=0 requests an ephemeral socket. The log must report the actual bound port.
  assert.ok(port>0,'server did not report a bound ephemeral port: '+output);
  const base=`http://127.0.0.1:${port}`;
  for(const route of ['/','/demo','/health','/api/demo/operations','/api/not-found']){
   const r=await fetch(base+route,{redirect:'manual'});
   assert.equal(r.headers.get('x-frame-options'),'DENY',route);
   assert.equal(r.headers.get('x-content-type-options'),'nosniff',route);
   assert.equal(r.headers.get('strict-transport-security'),'max-age=31536000; includeSubDomains',route);
   assert.match(r.headers.get('content-security-policy')||'',/frame-ancestors 'none'/,route);
   assert.match(r.headers.get('permissions-policy')||'',/camera=\(\)/,route);
  }
  const health=await (await fetch(base+'/health')).json();assert.equal(health.mode,'showcase');
  const privatePage=await fetch(base+'/app',{redirect:'manual'});assert.equal(privatePage.status,302);assert.equal(privatePage.headers.get('location'),'/demo');
  const unknown=await fetch(base+'/api/not-found');assert.notEqual(unknown.status,200);
 }finally{child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else child.once('exit',resolve);});await rm(dir,{recursive:true,force:true});}
});
