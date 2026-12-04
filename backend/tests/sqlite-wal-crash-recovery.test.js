import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openSqliteStorage} from '../storage/sqlite.mjs';

const worker = `import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(process.argv[1]);
db.exec('PRAGMA journal_mode=WAL');
db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('committed','test');
db.exec('BEGIN IMMEDIATE');
db.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('uncommitted','test');
process.stdout.write('READY\\n');
setInterval(()=>{},1000);`;

test('SQLite WAL survives SIGKILL: committed row persists, in-flight row rolls back',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-wal-crash-'));
 const dbPath=path.join(dir,'data.sqlite');
 let child;
 try{
  const db=await openSqliteStorage(dbPath);db.close();
  child=spawn(process.execPath,['--input-type=module','-e',worker,dbPath],{stdio:['ignore','pipe','pipe']});
  let output='',errors='';
  child.stdout.on('data',chunk=>output+=chunk);
  child.stderr.on('data',chunk=>errors+=chunk);
  const exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}));});
  const deadline=Date.now()+5000;
  while(!output.includes('READY\n')){
   if(child.exitCode!==null||Date.now()>deadline)throw Error(`worker failed to reach crash point: ${errors}`);
   await new Promise(r=>setTimeout(r,15));
  }
  child.kill('SIGKILL');
  const ended=await exit;
  assert.equal(ended.signal,'SIGKILL');
  const recovered=await openSqliteStorage(dbPath);
  try{
   assert.deepEqual(recovered.prepare('SELECT action FROM audit_events ORDER BY id').all().map(r=>r.action),['committed']);
   assert.equal(recovered.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   recovered.prepare('INSERT INTO audit_events(action,at) VALUES (?,?)').run('after-restart','test');
   assert.deepEqual(recovered.prepare('SELECT action FROM audit_events ORDER BY id').all().map(r=>r.action),['committed','after-restart']);
   assert.equal(recovered.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy,0);
  }finally{recovered.close();}
 }finally{if(child?.exitCode===null)child.kill('SIGKILL');await rm(dir,{recursive:true,force:true});}
});
