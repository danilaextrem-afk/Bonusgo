import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkPlategaAuthorization} from './provider-check.mjs';
const env={SELLERGUARD_PROVIDER_CHECK_ON_START:'true',PLATEGA_MERCHANT_ID:'fixture-merchant',PLATEGA_SECRET:'fixture-secret'};
test('disabled probe never calls provider',async()=>assert.equal(await checkPlategaAuthorization({},()=>assert.fail('unexpected fetch')),null));
test('requires both credentials',async()=>assert.equal(await checkPlategaAuthorization({...env,PLATEGA_SECRET:''},()=>assert.fail('unexpected fetch')),'credentials-missing'));
test('only sends read-only request, returns status not balance',async()=>{
 const result=await checkPlategaAuthorization(env,async(url,opts)=>{
  assert.equal(url,'https://api.eu.payplatform.cc/balance/all');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  assert.equal(opts.headers['X-Secret'],'fixture-secret');
  return new Response(JSON.stringify({amount:123456}),{status:200});
 });
 assert.equal(result,'HTTP 200');
});
test('distinguishes denied auth and network errors',async()=>{
 assert.equal(await checkPlategaAuthorization(env,async()=>new Response(null,{status:401})),'HTTP 401');
 assert.equal(await checkPlategaAuthorization(env,async()=>{throw Error('fixture network')}),'network-error');
});
