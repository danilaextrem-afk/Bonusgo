import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {openSqliteStorage} from '../storage/sqlite.mjs';
const worker=`const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA busy_timeout=5000');try{db.prepare('INSERT INTO reports(id,org_id,platform,filename,summary,entries,issues,created,fingerprint) VALUES(?,?,?,?,?,?,?,?,?)').run(process.argv[2],'o','wb','a','{}','[]','[]','now','same');process.exitCode=0}catch(e){process.exitCode=e.code==='ERR_SQLITE_ERROR'?2:3}finally{db.close()}`;
function run(db,id){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,['-e',worker,db,id],{stdio:'ignore'});p.on('error',reject);p.on('exit',code=>resolve(code));});}
test('two processes cannot insert the same fingerprint for one tenant',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'sg-multiprocess-'));try{const file=path.join(dir,'db.sqlite');const db=await openSqliteStorage(file);db.prepare('INSERT INTO users(id,email,pass,created) VALUES(?,?,?,?)').run('u','u@test.invalid','x','now');db.prepare('INSERT INTO organizations(id,user_id,name,country,created) VALUES(?,?,?,?,?)').run('o','u','test','RU','now');const results=await Promise.all([run(file,'a'),run(file,'b')]);assert.deepEqual(results.sort(),[0,2]);assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,1);db.close();}finally{await rm(dir,{recursive:true,force:true});}});
