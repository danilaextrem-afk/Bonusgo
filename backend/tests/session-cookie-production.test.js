import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-cookie-prod-'));
const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base=`http://127.0.0.1:${port}`;
const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(import.meta.dirname,'..'),env:{...process.env,NODE_ENV:'production',ENABLE_PRIVATE_BETA:'1',PUBLIC_URL:'https://sellerguard.example',PORT:String(port),DB_PATH:path.join(dir,'test.sqlite')},stdio:'ignore'});
after(async()=>{child.kill();await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);setTimeout(resolve,1500).unref();});await rm(dir,{recursive:true,force:true});});
for(let i=0;i<90;i++){try{const r=await fetch(base+'/health');if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,60));if(i===89)throw Error('server not ready');}
test('production logout clears session cookie with Secure attribute',async()=>{
 const r=await fetch(base+'/api/auth/logout',{method:'POST',headers:{origin:'https://sellerguard.example','content-type':'application/json'},body:'{}'});
 assert.equal(r.status,200);
 const cookie=r.headers.get('set-cookie');
 for(const attribute of ['sg_session=','HttpOnly','SameSite=Strict','Path=/','Max-Age=0','Secure'])assert.ok(cookie.includes(attribute),attribute);
 assert.match(r.headers.get('cache-control'),/no-store/);
});
test('production cross-site logout cannot clear a session cookie',async()=>{
 const r=await fetch(base+'/api/auth/logout',{method:'POST',headers:{origin:'https://attacker.invalid','content-type':'application/json'},body:'{}'});
 assert.equal(r.status,403);assert.equal(r.headers.get('set-cookie'),null);
});
