import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openSqliteStorage} from '../storage/sqlite.mjs';

const worker = `import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(process.argv[1]);
db.exec('PRAGMA busy_timeout=3000');
if(process.argv[2]==='hold'){
 db.exec('BEGIN IMMEDIATE');
 db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('holder','2026-11-19');
 process.stdout.write('LOCKED\\n');
 process.stdin.once('data',()=>{db.exec('COMMIT');db.close();process.exit(0)});
}else{
 db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('waiter','2026-11-19');
 process.stdout.write('DONE\\n');db.close();
}`;
function launch(db,mode){
 const child=spawn(process.execPath,['--input-type=module','-e',worker,db,mode],{stdio:['pipe','pipe','pipe']});
 let out='',err='';child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>err+=c);
 const exited=new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',(code)=>resolve({code,out,err}));});
 return {child,exited,output:()=>out};
}
async function waitForOutput(p,needle,timeout=2500){
 const start=Date.now();while(!p.output().includes(needle)){
  if(Date.now()-start>timeout)throw new Error(`Timed out waiting for ${needle}`);
  await new Promise(r=>setTimeout(r,15));
 }
}
test('SQLite WAL serializes writes across processes without losing either transaction',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-sqlite-mp-'));
 const dbPath=path.join(dir,'test.sqlite');let holder,waiter;
 try{
  const db=await openSqliteStorage(dbPath);db.close();
  holder=launch(dbPath,'hold');await waitForOutput(holder,'LOCKED');
  waiter=launch(dbPath,'wait');
  await new Promise(r=>setTimeout(r,100));
  assert.equal(waiter.output().includes('DONE'),false,'writer must wait while lock held');
  holder.child.stdin.write('release\n');
  const [a,b]=await Promise.all([holder.exited,waiter.exited]);
  assert.equal(a.code,0,a.err);assert.equal(b.code,0,b.err);
  const check=await openSqliteStorage(dbPath);
  assert.deepEqual(check.prepare("SELECT action FROM audit_events ORDER BY id").all().map(x=>x.action),['holder','waiter']);
  assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  check.close();
 }finally{
  holder?.child.kill();waiter?.child.kill();await rm(dir,{recursive:true,force:true});
 }
});
