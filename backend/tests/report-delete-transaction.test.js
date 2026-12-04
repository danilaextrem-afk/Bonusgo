import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
const org='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', report='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
function fixture(){const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE organizations(id TEXT PRIMARY KEY,user_id TEXT);CREATE TABLE reports(id TEXT PRIMARY KEY,org_id TEXT);CREATE TABLE audit_events(user_id TEXT,action TEXT,object_id TEXT,at TEXT);`);db.prepare('INSERT INTO organizations VALUES(?,?)').run(org,'owner');db.prepare('INSERT INTO reports VALUES(?,?)').run(report,org);return {db,repo:createSqliteRepository(db)};}
test('report deletion requires correct owner',()=>{const {db,repo}=fixture();assert.equal(repo.deleteReport('other',org,report),false);assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,1);db.close()});
test('report deletion and audit commit together',()=>{const {db,repo}=fixture();assert.equal(repo.deleteReport('owner',org,report),true);assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,0);assert.equal(db.prepare('SELECT action FROM audit_events').get().action,'delete_report');db.close()});
test('audit insertion failure rolls back report deletion',()=>{const {db,repo}=fixture();db.exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'audit failure'); END;`);assert.throws(()=>repo.deleteReport('owner',org,report),/audit failure/);assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').get().n,1);db.close()});
test('invalid report ID cannot delete or audit',()=>{const {db,repo}=fixture();assert.equal(repo.deleteReport('owner',org,'bad'),false);assert.equal(db.prepare('SELECT COUNT(*) n FROM audit_events').get().n,0);db.close()});
