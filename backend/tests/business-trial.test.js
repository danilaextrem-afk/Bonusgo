import test from 'node:test';
import assert from 'node:assert/strict';
import {openSqliteStorage} from '../storage/sqlite.mjs';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('new seller receives seven days of BUSINESS; report quota expires and existing user remains FREE',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sg-trial-')); const db=await openSqliteStorage(join(dir,'test.sqlite'));
 try {
 const repo=createSqliteRepository(db,{trials:true});const now='2026-12-04T10:00:00.000Z';
 repo.registerAccount({id:'new',email:'new@example.org',passwordHash:'hash',created:now});
 repo.registerAccount({id:'old',email:'old@example.org',passwordHash:'hash',created:'2026-12-01T10:00:00.000Z'});
 const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const trial=repo.createOrganization('new',{id:a,name:'New shop',country:'RU',created:now});
 assert.equal(trial.tier,'BUSINESS');assert.equal(trial.trialExpiresAt,'2026-12-11T10:00:00.000Z');
 assert.equal(repo.createOrganization('old',{id:b,name:'Old shop',country:'RU',created:now}).tier,undefined);
 assert.equal(db.prepare('SELECT tier FROM subscriptions WHERE org_id=?').get(b).tier,'FREE');
 for(let i=0;i<6;i++){
  const report={id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),fingerprint:'fp'+i,platform:'wb',filename:'report.csv',summary:'{}',entries:'[]',issues:'[]',created:now,mode:'marketplace',warnings:'[]',mapping:'{}',currency:'RUB',source_hash:'hash',source_bytes:1,source_sheet:0,quality:'{}'};
  assert.equal(repo.createReport('new',a,report,now).status,'created');
 }
 const report={id:'00000000-0000-4000-8000-000000000099',fingerprint:'fp99',platform:'wb',filename:'r.csv',summary:'{}',entries:'[]',issues:'[]',created:now,mode:'marketplace',warnings:'[]',mapping:'{}',currency:'RUB',source_hash:'hash',source_bytes:1,source_sheet:0,quality:'{}'};
 assert.equal(repo.createReport('new',a,report,'2026-12-11T10:00:00.000Z').status,'quota');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE action='business_trial'").get().n,1);
 } finally {db.close();await rm(dir,{recursive:true,force:true});}
});
