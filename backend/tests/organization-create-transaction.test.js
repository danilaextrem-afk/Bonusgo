import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function setup(){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE organizations(id TEXT PRIMARY KEY,user_id TEXT,name TEXT,country TEXT,created TEXT);CREATE TABLE subscriptions(org_id TEXT PRIMARY KEY,tier TEXT,status TEXT);CREATE TABLE audit_events(user_id TEXT,action TEXT,object_id TEXT,at TEXT);');return {db,repo:createSqliteRepository(db)};}
const data={id,name:'Shop',country:'RU',created:'2026-11-19T12:00:00Z'};
test('organization and subscription and audit commit together',()=>{const {db,repo}=setup();assert.equal(repo.createOrganization('u',data).status,'created');for(const t of ['organizations','subscriptions','audit_events'])assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n,1);db.close()});
test('FREE organization quota is atomic',()=>{const {db,repo}=setup();repo.createOrganization('u',data);assert.equal(repo.createOrganization('u',{...data,id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}).status,'quota');assert.equal(db.prepare('SELECT COUNT(*) n FROM organizations').get().n,1);db.close()});
test('other user may create own organization',()=>{const {db,repo}=setup();repo.createOrganization('u',data);assert.equal(repo.createOrganization('other',{...data,id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}).status,'created');db.close()});
test('audit failure rolls back organization and subscription',()=>{const {db,repo}=setup();db.exec("CREATE TRIGGER fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'audit failed'); END;");assert.throws(()=>repo.createOrganization('u',data),/audit failed/);for(const t of ['organizations','subscriptions'])assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n,0);db.close()});
test('subscription failure rolls back organization',()=>{const {db,repo}=setup();db.exec("CREATE TRIGGER fail BEFORE INSERT ON subscriptions BEGIN SELECT RAISE(ABORT,'subscription failed'); END;");assert.throws(()=>repo.createOrganization('u',data),/subscription failed/);assert.equal(db.prepare('SELECT COUNT(*) n FROM organizations').get().n,0);db.close()});
