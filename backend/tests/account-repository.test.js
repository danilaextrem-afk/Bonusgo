import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE users(id TEXT PRIMARY KEY,pass TEXT);
 CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER);
 CREATE TABLE organizations(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id));
 CREATE TABLE subscriptions(org_id TEXT REFERENCES organizations(id));
 CREATE TABLE billing_orders(user_id TEXT, status TEXT, expires_at INTEGER);
 CREATE TABLE reports(id TEXT PRIMARY KEY,org_id TEXT REFERENCES organizations(id));
 CREATE TABLE report_reviews(report_id TEXT REFERENCES reports(id),org_id TEXT REFERENCES organizations(id));
 CREATE TABLE report_review_history(report_id TEXT REFERENCES reports(id),org_id TEXT REFERENCES organizations(id));
 CREATE TABLE audit_events(user_id TEXT,action TEXT,object_id TEXT,at TEXT);`);
 for(const id of ['alice','bob']){db.prepare('INSERT INTO users VALUES(?,?)').run(id,'old');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(id==='alice'?'a'.repeat(64):'b'.repeat(64),id,999);db.prepare('INSERT INTO organizations VALUES(?,?)').run('org-'+id,id);db.prepare('INSERT INTO reports VALUES(?,?)').run('report-'+id,'org-'+id);}
 return {db,repo:createSqliteRepository(db)};
}
test('password change revokes other sessions and writes audit atomically',()=>{const {db,repo}=fixture();db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('c'.repeat(64),'alice',999);assert.equal(repo.changePassword('alice','new','a'.repeat(64)),true);assert.equal(db.prepare('SELECT pass FROM users WHERE id=?').get('alice').pass,'new');assert.equal(db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get('alice').n,1);assert.equal(db.prepare('SELECT count(*) n FROM audit_events WHERE user_id=?').get('alice').n,1);db.close()});
test('password rotation rolls back if audit insert fails',()=>{const {db,repo}=fixture();db.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'audit unavailable'); END;");assert.throws(()=>repo.changePassword('alice','new','a'.repeat(64)),/audit unavailable/);assert.equal(db.prepare('SELECT pass FROM users WHERE id=?').get('alice').pass,'old');assert.equal(db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get('alice').n,1);db.close()});
test('delete account removes only target account and its active data',()=>{const {db,repo}=fixture();assert.equal(repo.deleteAccount('alice'),true);assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,1);assert.equal(db.prepare('SELECT id FROM users').get().id,'bob');assert.equal(db.prepare('SELECT count(*) n FROM reports').get().n,1);assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);db.close()});
test('account deletion rolls back if a table deletion fails',()=>{const {db,repo}=fixture();db.exec("CREATE TRIGGER block_org BEFORE DELETE ON organizations BEGIN SELECT RAISE(ABORT,'deletion blocked'); END;");assert.throws(()=>repo.deleteAccount('alice'),/deletion blocked/);assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,2);assert.equal(db.prepare('SELECT count(*) n FROM reports').get().n,2);db.close()});
test('missing account and malformed credentials fail closed',()=>{const {db,repo}=fixture();assert.equal(repo.deleteAccount('missing'),false);assert.equal(repo.changePassword('missing','new','a'.repeat(64)),false);assert.throws(()=>repo.changePassword('alice','new','not-a-hash'),TypeError);db.close()});
