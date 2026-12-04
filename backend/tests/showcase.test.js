import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
async function freePort(){const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}
async function waitFor(url){for(let i=0;i<90;i++){try{const r=await fetch(url+'/health');if(r.ok)return}catch{}await new Promise(resolve=>setTimeout(resolve,40))}throw Error('Showcase server not available')}
test('public showcase mode safely rejects every account/upload endpoint but serves actual synthetic analysis',async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'sg-showcase-'));const port=await freePort();
 const origin=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['server.js'],{cwd:path.join(dir,'..'),env:{...process.env,PORT:String(port),PUBLIC_URL:origin,DB_PATH:path.join(temp,'empty.sqlite'),NODE_ENV:'development',SHOWCASE_ONLY:'1'},stdio:'ignore'});
 try{
  await waitFor(origin);
  const health=await fetch(origin+'/health').then(r=>r.json());assert.equal(health.mode,'showcase');
  const page=await fetch(origin+'/').then(r=>r.text());assert.match(page,/Публичный просмотр/);assert.doesNotMatch(page,/<button[^>]*id="openAuth"/);
  const demo=await fetch(origin+'/api/demo/operations');assert.equal(demo.status,200);assert.equal((await demo.json()).synthetic,true);
  const login=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(login.status,503);
  const register=await fetch(origin+'/api/auth/register',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(register.status,503);
  const report=await fetch(origin+'/api/reports?orgId=fake');assert.equal(report.status,503);
  const compare=await fetch(origin+'/api/payouts/compare?orgId=fake',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(compare.status,503);
  const app=await fetch(origin+'/app',{redirect:'manual'});assert.equal(app.status,302);assert.equal(app.headers.get('location'),'/demo');
  const seo=await fetch(origin+'/for-wildberries');assert.equal(seo.status,200);const seoHTML=await seo.text();assert.match(seoHTML,/canonical/);assert.match(seoHTML,/premium-theme\.css/);assert.match(seoHTML,/Режим просмотра/);assert.doesNotMatch(seoHTML,/href="\/app"/);
 }finally{child.kill('SIGTERM');await new Promise(resolve=>child.once('close',resolve));await rm(temp,{recursive:true,force:true})}
});
