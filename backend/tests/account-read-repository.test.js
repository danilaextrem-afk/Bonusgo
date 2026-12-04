import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
function setup(){const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,pass TEXT);CREATE TABLE audit_events(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT,action TEXT,object_id TEXT,at TEXT);INSERT INTO users VALUES('a','a@example.test','hash-a'),('b','b@example.test','hash-b');INSERT INTO audit_events(user_id,action,object_id,at) VALUES('a','login','','2026-01-01'),('b','login','','2026-01-02');");return {db,repo:createSqliteRepository(db)};}
test('account email lookup returns only matching credentials',()=>{const {db,repo}=setup();assert.deepEqual({...repo.accountByEmail('a@example.test')},{id:'a',email:'a@example.test',pass:'hash-a'});assert.equal(repo.accountByEmail('missing@example.test'),null);db.close()});
test('password lookup is scoped to exact account',()=>{const {db,repo}=setup();assert.equal(repo.passwordHashForUser('a'),'hash-a');assert.equal(repo.passwordHashForUser('b'),'hash-b');assert.equal(repo.passwordHashForUser('c'),null);db.close()});
test('audit export does not leak other users events',()=>{const {db,repo}=setup();assert.deepEqual(repo.accountAuditEvents('a').map(x=>x.at),['2026-01-01']);assert.deepEqual(repo.accountAuditEvents('b').map(x=>x.at),['2026-01-02']);db.close()});
test('invalid account lookup input fails closed',()=>{const {db,repo}=setup();assert.throws(()=>repo.accountByEmail(''),TypeError);assert.throws(()=>repo.passwordHashForUser(''),TypeError);assert.throws(()=>repo.accountAuditEvents(''),TypeError);db.close()});
