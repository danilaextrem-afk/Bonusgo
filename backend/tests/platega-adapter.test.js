import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlategaAdapter,readiness,PLAN_PRICES,PLATEGA_MAX_MINOR} from '../src/platega.js';
const env={PLATEGA_MERCHANT_ID:'mock-merchant',PLATEGA_SECRET:'mock-secret',PLATEGA_LIVE_ENABLED:'true',ENABLE_PRIVATE_BETA:'1',SELLERGUARD_LEGAL_APPROVED:'true',SELLERGUARD_STORAGE_VERIFIED:'true',PUBLIC_URL:'https://seller.example',SELLERGUARD_PAID_PLANS_RELEASED:'true'};
const order={id:'11111111-1111-1111-1111-111111111111',userId:'22222222-2222-2222-2222-222222222222',email:'test@example.test',plan:'BUSINESS',amountMinor:PLAN_PRICES.BUSINESS,currency:'RUB'};
const ref='33333333-3333-3333-3333-333333333333';
const body={id:ref,payload:order.id,status:'CONFIRMED',paymentDetails:{currency:'RUB',amount:4990}};
const response=(x,status=200)=>new Response(JSON.stringify(x),{status});
test('readiness fails closed and never exposes secrets',()=>{
 assert.equal(readiness({}).ready,false);assert.equal(readiness(env).ready,true);
 assert.equal(readiness({...env,SHOWCASE_ONLY:'1'}).ready,false);
 assert.equal(readiness({...env,SELLERGUARD_PAID_PLANS_RELEASED:'false'}).ready,false);
 assert.equal(readiness({...env,PUBLIC_URL:'http://seller.example'}).ready,false);
 assert(!JSON.stringify(readiness(env)).includes('mock-secret'));
});
test('checkout uses server price, official fixed host, SBP and safe redirect',async()=>{
 const adapter=createPlategaAdapter({env,fetchImpl:async(url,opts)=>{
  assert.equal(url,'https://app.platega.io/transaction/process');assert.equal(opts.redirect,'error');
  const data=JSON.parse(opts.body);assert.equal(data.paymentMethod,2);assert.equal(data.paymentDetails.amount,4990);assert.equal(data.payload,order.id);assert(!('id' in data));
  return response({transactionId:ref,redirect:'https://pay.platega.io/checkout'});
 }});
 assert.deepEqual(await adapter.createCheckout(order),{providerRef:ref,redirect:'https://pay.platega.io/checkout'});
});
test('disabled switch and client price tampering never call provider',async()=>{
 const fetchImpl=()=>assert.fail('network call');
 await assert.rejects(createPlategaAdapter({env:{...env,PLATEGA_LIVE_ENABLED:'false'},fetchImpl}).createCheckout(order),{code:'provider_not_ready'});
 for(const amountMinor of [1,PLATEGA_MAX_MINOR+1,0])await assert.rejects(createPlategaAdapter({env,fetchImpl}).createCheckout({...order,amountMinor}),{code:'invalid_order'});
});
test('checkout rejects foreign host, credentials in URL and non-HTTPS',async()=>{
 for(const redirect of ['https://pay.platega.io.evil.test/','https://a:b@pay.platega.io/','http://pay.platega.io/','https://pay.platega.io:999/']){
  const adapter=createPlategaAdapter({env,fetchImpl:async()=>response({transactionId:ref,redirect})});
  await assert.rejects(adapter.createCheckout(order),{code:'invalid_provider_response'});
 }
});
test('only independently confirmed exact order and amount is eligible',async()=>{
 for(const status of ['CONFIRMED','PENDING','CANCELED','EXPIRED','DISPUTED','REFUNDED','PARTIALLY_REFUNDED','CHARGEBACKED']){
  const adapter=createPlategaAdapter({env,fetchImpl:async(url,opts)=>{assert.equal(url,'https://app.platega.io/transaction/'+ref);assert.equal(opts.method,'GET');return response({...body,status});}});
  assert.equal((await adapter.inspect(order,ref)).fulfilmentEligible,status==='CONFIRMED');
 }
});
test('mismatched payload, currency, provider id or fractional amount is rejected',async()=>{
 for(const data of [{...body,payload:'wrong'},{...body,id:'wrong'},{...body,paymentDetails:{amount:4990,currency:'USD'}},{...body,paymentDetails:{amount:4990.001,currency:'RUB'}},{...body,paymentDetails:{amount:1,currency:'RUB'}}]){
  await assert.rejects(createPlategaAdapter({env,fetchImpl:async()=>response(data)}).inspect(order,ref),{code:'transaction_mismatch'});
 }
});
test('callback headers use exact merchant and secret',()=>{
 const adapter=createPlategaAdapter({env});
 assert(adapter.callbackAuthorized(new Headers({'X-MerchantId':'mock-merchant','X-Secret':'mock-secret'})));
 assert(!adapter.callbackAuthorized(new Headers({'X-MerchantId':'mock-merchant','X-Secret':'wrong'})));
 assert(!adapter.callbackAuthorized(new Headers()));
});
