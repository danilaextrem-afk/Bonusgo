import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-method-policy-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
test('known API endpoints reject unsupported verbs with Allow and no-store',async()=>{
 for(const [route,method,allow] of [['/api/auth/login','GET','POST'],['/api/me','POST','GET'],['/api/reports','PUT','GET, POST'],['/api/reports/abc/export','DELETE','GET'],['/api/reports/abc/reviews','POST','PATCH']]){
  const r=await fetch(base+route,{method});assert.equal(r.status,405,route);assert.equal(r.headers.get('allow'),allow);assert.match(r.headers.get('cache-control'),/no-store/);
 }
});
test('unknown API endpoint stays 404 instead of leaking an Allow policy',async()=>{
 const r=await fetch(base+'/api/nonexistent',{method:'PUT'});assert.equal(r.status,404);assert.equal(r.headers.get('allow'),null);
});
test('valid demo GET remains available and HEAD is rejected explicitly',async()=>{
 const get=await fetch(base+'/api/presets');assert.equal(get.status,200);
 const head=await fetch(base+'/api/presets',{method:'HEAD'});assert.equal(head.status,405);assert.equal(head.headers.get('allow'),'GET');
});
