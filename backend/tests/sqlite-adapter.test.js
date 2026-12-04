import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {openSqliteStorage} from '../storage/sqlite.mjs';

test('SQLite storage rejects missing path', async()=>{await assert.rejects(openSqliteStorage(''),/path required/);});
test('SQLite adapter initializes required tables and foreign keys', async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-sqlite-'));
 try{const db=await openSqliteStorage(path.join(dir,'nested','store.db'));
 try{assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name);
 for(const name of ['users','sessions','organizations','reports','subscriptions','audit_events','report_reviews','report_review_history'])assert.ok(tables.includes(name),name);
 assert.ok(db.prepare('PRAGMA table_info(reports)').all().some(x=>x.name==='fingerprint'));
 }finally{db.close();}}finally{await rm(dir,{recursive:true,force:true});}
});
test('SQLite adapter schema initialization is idempotent',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-sqlite-'));
 try{const file=path.join(dir,'store.db');const first=await openSqliteStorage(file);first.close();const second=await openSqliteStorage(file);try{assert.equal(second.prepare('SELECT count(*) AS n FROM users').get().n,0);}finally{second.close();}}finally{await rm(dir,{recursive:true,force:true});}
});
