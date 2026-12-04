import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openSqliteStorage} from '../storage/sqlite.mjs';

const script = `import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(process.argv[1]);
db.exec('PRAGMA busy_timeout=200');
try {
 if(process.argv[2]==='hold'){
  db.exec('BEGIN IMMEDIATE');
  db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('uncommitted','test');
  process.stdout.write('LOCKED\\n');
  process.stdin.once('data',()=>{db.exec('ROLLBACK');db.close();process.exit(0)});
 }else{
  db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('blocked','test');
  process.stdout.write('UNEXPECTED_SUCCESS\\n');db.close();process.exit(2);
 }
}catch(e){process.stderr.write(String(e.message));db.close();process.exit(3);}`;
function launch(db,mode){
 const child=spawn(process.execPath,['--input-type=module','-e',script,db,mode],{stdio:['pipe','pipe','pipe']});
 let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
 const exited=new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',code=>resolve({code,out,err}));});
 return {child,exited,output:()=>out};
}
async function ready(p){
 const limit=Date.now()+3000;
 while(!p.output().includes('LOCKED')){
  if(Date.now()>limit)throw new Error('holder did not lock database');
  await new Promise(r=>setTimeout(r,15));
 }
}
test('SQLite busy timeout fails safely, rollback restores writes across processes',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-lock-recovery-'));
 const dbPath=path.join(dir,'data.sqlite');let holder,blocked;
 try{
  const setup=await openSqliteStorage(dbPath);setup.close();
  holder=launch(dbPath,'hold');await ready(holder);
  blocked=launch(dbPath,'blocked');
  const timed=await blocked.exited;
  assert.equal(timed.code,3,`expected busy failure: ${timed.err}`);
  assert.match(timed.err,/locked|busy/i);
  holder.child.stdin.write('rollback\n');
  const rolled=await holder.exited;assert.equal(rolled.code,0,rolled.err);
  const check=await openSqliteStorage(dbPath);
  try{
   assert.equal(check.prepare('SELECT COUNT(*) AS n FROM audit_events').get().n,0);
   check.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('recovered','test');
   assert.deepEqual(check.prepare('SELECT action FROM audit_events').all().map(x=>x.action),['recovered']);
   assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  }finally{check.close();}
 }finally{holder?.child.kill();blocked?.child.kill();await rm(dir,{recursive:true,force:true});}
});
