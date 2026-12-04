import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
function fixture(){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,pass TEXT,created TEXT);CREATE TABLE audit_events(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT,action TEXT,object_id TEXT,at TEXT)');return {db,repo:createSqliteRepository(db)};}
const entry=(id='u1',email='u1@example.test')=>({id,email,passwordHash:'salt:hash',created:'2026-11-19T12:00:00.000Z'});
test('registration commits account and audit together',()=>{const {db,repo}=fixture();assert.equal(repo.registerAccount(entry()),true);assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,1);assert.equal(db.prepare('SELECT action FROM audit_events').get().action,'register');db.close()});
test('registration rolls back account when audit fails',()=>{const {db,repo}=fixture();db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'audit down');END");assert.throws(()=>repo.registerAccount(entry()),/audit down/);assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,0);db.close()});
test('duplicate email cannot create second account or audit',()=>{const {db,repo}=fixture();repo.registerAccount(entry());assert.throws(()=>repo.registerAccount(entry('u2','u1@example.test')));assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) n FROM audit_events').get().n,1);db.close()});
test('invalid registration fails without writes',()=>{const {db,repo}=fixture();assert.throws(()=>repo.registerAccount(entry('u','UPPER@example.test')),TypeError);assert.throws(()=>repo.registerAccount({...entry(),passwordHash:''}),TypeError);assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,0);db.close()});
