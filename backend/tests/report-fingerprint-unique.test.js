import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {openSqliteStorage} from '../storage/sqlite.mjs';

async function fixture(fn){const dir=await mkdtemp(path.join(tmpdir(),'sg-fingerprint-'));try{await fn(path.join(dir,'test.sqlite'));}finally{await rm(dir,{recursive:true,force:true});}}
const row=(id,org,fp)=>[id,org,'wb','a.csv','{}','[]','[]','2026-11-19',fp];
const seed=db=>{db.prepare('INSERT OR IGNORE INTO users(id,email,pass,created) VALUES(?,?,?,?)').run('u','u@example.test','x','now');for(const o of ['o1','o2'])db.prepare('INSERT OR IGNORE INTO organizations(id,user_id,name,country,created) VALUES(?,?,?,?,?)').run(o,'u',o,'RU','now');};
const insert=db=>db.prepare('INSERT INTO reports(id,org_id,platform,filename,summary,entries,issues,created,fingerprint) VALUES(?,?,?,?,?,?,?,?,?)');
test('database enforces fingerprint uniqueness within tenant',()=>fixture(async p=>{const db=await openSqliteStorage(p);seed(db);insert(db).run(...row('r1','o1','same'));assert.throws(()=>insert(db).run(...row('r2','o1','same')),/UNIQUE/);insert(db).run(...row('r3','o2','same'));db.close();}));
test('legacy NULL and empty fingerprints remain compatible',()=>fixture(async p=>{const db=await openSqliteStorage(p);seed(db);for(const [i,fp] of [null,null,'',''].entries())insert(db).run(...row(`r${i}`,'o1',fp));assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,4);db.close();}));
test('migration rejects collisions without deleting old data',()=>fixture(async p=>{let db=await openSqliteStorage(p);db.exec('DROP INDEX ux_reports_org_fingerprint');seed(db);insert(db).run(...row('r1','o1','same'));insert(db).run(...row('r2','o1','same'));db.close();await assert.rejects(openSqliteStorage(p),/manual migration review/);const {DatabaseSync}=await import('node:sqlite');db=new DatabaseSync(p);assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,2);db.close();}));
test('schema migration is idempotent',()=>fixture(async p=>{let db=await openSqliteStorage(p);db.close();db=await openSqliteStorage(p);assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='index' AND name='ux_reports_org_fingerprint'").get().n,1);db.close();}));
