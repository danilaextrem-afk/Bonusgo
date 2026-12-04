import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openSqliteStorage} from '../storage/sqlite.mjs';
import {createSqliteRepository} from '../storage/sqlite-repository.mjs';
import {activeEntitlement,createBillingRepository} from '../storage/billing.mjs';
import {createBillingService} from '../src/billing-service.js';
import {createPlategaAdapter} from '../src/platega.js';
const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',otherOrg='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',ref='33333333-3333-4333-8333-333333333333';
const env={PLATEGA_MERCHANT_ID:'synthetic-merchant',PLATEGA_SECRET:'synthetic-secret',PLATEGA_LIVE_ENABLED:'true',ENABLE_PRIVATE_BETA:'1',SELLERGUARD_LEGAL_APPROVED:'true',SELLERGUARD_STORAGE_VERIFIED:'true',PUBLIC_URL:'https://seller.example',SELLERGUARD_PAID_PLANS_RELEASED:'true'};
const headers=new Headers({'X-MerchantId':env.PLATEGA_MERCHANT_ID,'X-Secret':env.PLATEGA_SECRET});
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
async function fixture(fn,{trial=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'sg-billing-')),dbPath=join(dir,'db.sqlite');
 let db=await openSqliteStorage(dbPath);
 const tenant=createSqliteRepository(db,{trials:trial});
 const now=new Date().toISOString();
 for(const [id,oid,email,country] of [[user,org,'first@example.test','RU'],[other,otherOrg,'other@example.test','BY']]){
  tenant.registerAccount({id,email,passwordHash:'synthetic',created:now});
  tenant.createOrganization(id,{id:oid,name:'Shop',country,created:now});
 }
 let repo=createBillingRepository(db);let transaction,checkouts=0,queries=0,networkError=false,badAmount=false;
 const adapter=createPlategaAdapter({env,fetchImpl:async(url,opts)=>{
  if(opts.method==='POST'){
   checkouts++;const body=JSON.parse(opts.body);
   transaction={id:ref,payload:body.payload,status:'PENDING',paymentDetails:body.paymentDetails};
   if(networkError)throw Error('ambiguous network loss');
   return response({transactionId:ref,redirect:'https://pay.platega.io/checkout'});
  }
  queries++;
  assert.equal(url,'https://app.platega.io/transaction/'+ref);
  if(!transaction)return response({},404);
  return response(badAmount?{...transaction,paymentDetails:{...transaction.paymentDetails,amount:1}}:transaction);
 }});
 let service=createBillingService(repo,adapter);
 const reopen=async()=>{
  db.close();db=null;
  db=await openSqliteStorage(dbPath);
  repo=createBillingRepository(db);
  service=createBillingService(repo,adapter);
 };
 try{await fn({get db(){return db;},tenant,get repo(){return repo;},get service(){return service;},reopen,adapter,transaction:()=>transaction,counts:()=>({checkouts,queries}),status:s=>transaction.status=s,networkError:()=>networkError=true,badAmount:b=>badAmount=b});}
 finally{db?.close();await rm(dir,{recursive:true,force:true});}
}
test('creates stored order once; confirms only after API and expires; duplicate callbacks do not extend',()=>fixture(async f=>{
 const o=await f.service.checkout(user,org,'BUSINESS');
 assert.equal(o.status,'PENDING');assert.equal(o.amountMinor,499000);
 assert.equal((await f.service.checkout(user,org,'BUSINESS')).id,o.id);
 assert.equal(f.counts().checkouts,1);assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 await f.service.callback(headers,ref);
 assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 f.status('CONFIRMED');
 await f.service.callback(headers,ref);
 const paid=f.repo.byId(o.id);assert.equal(activeEntitlement(f.db,org).tier,'BUSINESS');
 assert.equal(activeEntitlement(f.db,org).reportLimit,100);
 await f.service.callback(headers,ref);
 assert.equal(f.repo.byId(o.id).expires_at,paid.expires_at);
 assert.equal(f.repo.byId(o.id).revision,paid.revision);
 assert.equal(activeEntitlement(f.db,org,paid.expires_at).tier,'FREE');
 await assert.rejects(f.service.checkout(user,org,'PRO'),{status:409});
}));
test('wrong user, unsupported country, invalid plan and forged callback are rejected before provider access',()=>fixture(async f=>{
 await assert.rejects(f.service.checkout(other,org,'PRO'),{status:404});
 await assert.rejects(f.service.checkout(other,otherOrg,'PRO'),{status:422});
 await assert.rejects(f.service.checkout(user,org,'FREE'),{status:400});
 assert.deepEqual(f.counts(),{checkouts:0,queries:0});
 const o=await f.service.checkout(user,org,'PRO');f.status('CONFIRMED');
 await assert.rejects(f.service.refresh(other,o.id),{status:404});
 await assert.rejects(f.service.callback(new Headers(),ref),{status:401});
 assert.equal(f.counts().queries,0);assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 f.badAmount(true);
 await assert.rejects(f.service.callback(headers,ref),{status:502});
 assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 f.badAmount(false);
 await f.service.refresh(user,o.id);
 assert.equal(activeEntitlement(f.db,org).reportLimit,25);
}));
test('dispute suspends entitlement, restored confirmation preserves dates, chargeback is terminal',()=>fixture(async f=>{
 const o=await f.service.checkout(user,org,'PRO');f.status('CONFIRMED');await f.service.callback(headers,ref);
 const first=f.repo.byId(o.id);
 f.status('DISPUTED');await f.service.callback(headers,ref);assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 f.status('CONFIRMED');await f.service.callback(headers,ref);
 assert.equal(f.repo.byId(o.id).expires_at,first.expires_at);
 f.status('CHARGEBACKED');await f.service.callback(headers,ref);assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 f.status('CONFIRMED');await f.service.callback(headers,ref);assert.equal(f.repo.byId(o.id).status,'CHARGEBACKED');
}));
test('ambiguous create never creates a second charge; authenticated callback recovers the saved order',()=>fixture(async f=>{
 f.networkError();await assert.rejects(f.service.checkout(user,org,'BUSINESS'),{status:502});
 const [unknown]=f.repo.list(user,org);assert.equal(unknown.status,'CREATE_UNKNOWN');
 await assert.rejects(f.service.checkout(user,org,'BUSINESS'),{status:409});
 assert.equal(f.counts().checkouts,1);
 f.status('CONFIRMED');await f.service.callback(headers,ref);
 assert.equal(f.repo.list(user,org)[0].status,'CONFIRMED');
 assert.equal(activeEntitlement(f.db,org).tier,'BUSINESS');
}));
test('paid calendar month starts after seven-day trial; expired plan limits are enforced',()=>fixture(async f=>{
 const trial=activeEntitlement(f.db,org);assert.equal(trial.subscriptionStatus,'trial');
 const o=await f.service.checkout(user,org,'PRO');f.status('CONFIRMED');await f.service.callback(headers,ref);
 const paid=f.repo.byId(o.id);
 assert.equal(paid.starts_at,Date.parse(trial.trialExpiresAt));
 assert.equal(activeEntitlement(f.db,org,paid.starts_at-1).tier,'BUSINESS');
 assert.equal(activeEntitlement(f.db,org,paid.starts_at).tier,'PRO');
 assert.equal(activeEntitlement(f.db,org,paid.expires_at).tier,'FREE');
},{trial:true}));
test('stale concurrent settlement does not overwrite confirmed state',()=>fixture(async f=>{
 const o=await f.service.checkout(user,org,'PRO');const before=f.repo.byId(o.id);
 f.status('CONFIRMED');await f.service.callback(headers,ref);
 const result=f.repo.settle(o.id,ref,'DISPUTED',before.revision);
 assert.equal(result.stale,true);assert.equal(f.repo.byId(o.id).status,'CONFIRMED');
}));

test('paid and refunded billing state remains consistent through SQLite reopen',()=>fixture(async f=>{
 const order=await f.service.checkout(user,org,'BUSINESS');
 await f.reopen();
 assert.equal(f.repo.byId(order.id).status,'PENDING');
 assert.equal((await f.service.checkout(user,org,'BUSINESS')).id,order.id);
 assert.equal(f.counts().checkouts,1);
 f.status('CONFIRMED');
 await f.service.callback(headers,ref);
 const confirmed=f.repo.byId(order.id);
 await f.reopen();
 assert.deepEqual(f.repo.byId(order.id),confirmed);
 assert.equal(activeEntitlement(f.db,org).tier,'BUSINESS');
 await f.service.callback(headers,ref);
 assert.deepEqual(f.repo.byId(order.id),confirmed);
 f.status('REFUNDED');
 await f.service.callback(headers,ref);
 const refunded=f.repo.byId(order.id);
 await f.reopen();
 assert.deepEqual(f.repo.byId(order.id),refunded);
 assert.equal(refunded.status,'REFUNDED');
 assert.equal(activeEntitlement(f.db,org).tier,'FREE');
 const actions=f.db.prepare('SELECT action FROM audit_events WHERE object_id=? ORDER BY id').all(order.id).map(row=>row.action);
 assert.equal(actions.filter(action=>action==='billing_confirmed').length,1);
 assert.equal(actions.filter(action=>action==='billing_refunded').length,1);
 assert.equal(f.counts().checkouts,1);
}));
