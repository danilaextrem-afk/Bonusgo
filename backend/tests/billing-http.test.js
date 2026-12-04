import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=await mkdtemp(join(tmpdir(),'sg-billing-http-'));
const nativeFetch=globalThis.fetch,ref='33333333-3333-4333-8333-333333333333';
let providerData,providerCalls=0;
Object.assign(process.env,{NODE_ENV:'test',DB_PATH:join(dir,'db.sqlite'),PUBLIC_URL:'https://seller.example',ENABLE_PRIVATE_BETA:'1',SHOWCASE_ONLY:'0',PLATEGA_MERCHANT_ID:'test-merchant',PLATEGA_SECRET:'test-secret',PLATEGA_LIVE_ENABLED:'true',SELLERGUARD_LEGAL_APPROVED:'true',SELLERGUARD_STORAGE_VERIFIED:'true',SELLERGUARD_PAID_PLANS_RELEASED:'true'});
globalThis.fetch=async(url,opts)=>{
 if(typeof url==='string'&&url.startsWith('https://app.platega.io/')){
  providerCalls++;
  if(opts.method==='POST'){const b=JSON.parse(opts.body);providerData={id:ref,payload:b.payload,status:'PENDING',paymentDetails:b.paymentDetails};return Response.json({transactionId:ref,redirect:'https://pay.platega.io/checkout'});}
  if(url==='https://app.platega.io/transaction/'+ref)return Response.json(providerData);
  throw Error('unexpected provider URL');
 }
 if(typeof url==='string'&&url.startsWith('http://127.0.0.1:'))return nativeFetch(url,opts);
 throw Error('external network forbidden in billing test');
};
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();globalThis.fetch=nativeFetch;await rm(dir,{recursive:true,force:true});});
const post=(path,body,cookie,headers={})=>nativeFetch(base+path,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{}),...headers},body:JSON.stringify(body)});
test('HTTP billing requires login and uses authenticated provider confirmation; return URL never grants access',async()=>{
 const creds={email:'buyer@example.test',password:'TestPassword123456'};
 assert.equal((await post('/api/auth/register',creds)).status,201);
 const login=await post('/api/auth/login',creds);assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const orgResponse=await post('/api/organizations',{name:'Test store',country:'RU'},cookie);assert.equal(orgResponse.status,201);
 const org=(await orgResponse.json()).id;
 assert.equal((await post('/api/billing/checkout',{orgId:org,plan:'BUSINESS'})).status,401);
 assert.equal(providerCalls,0);
 const ready=await nativeFetch(base+'/api/billing?orgId='+org,{headers:{cookie}});
 assert.equal(ready.status,200);assert.equal((await ready.json()).available,true);
 const checkout=await post('/api/billing/checkout',{orgId:org,plan:'BUSINESS',amountMinor:1},cookie);
 assert.equal(checkout.status,200);
 const order=await checkout.json();assert.equal(order.status,'PENDING');assert.equal(order.amountMinor,499000);
 const callback='/api/billing/platega/callback';
 assert.equal((await post(callback,{id:ref,status:'CONFIRMED'})).status,401);
 assert.equal((await post(callback,{id:ref,status:'CONFIRMED'},null,{'X-MerchantId':'test-merchant','X-Secret':'test-secret'})).status,200);
 let me=await(await nativeFetch(base+'/api/me',{headers:{cookie}})).json();assert.equal(me.organizations[0].tier,'FREE');
 providerData.status='CONFIRMED';
 assert.equal((await post(callback,{id:ref,status:'CONFIRMED'},null,{'X-MerchantId':'test-merchant','X-Secret':'test-secret'})).status,200);
 me=await(await nativeFetch(base+'/api/me',{headers:{cookie}})).json();assert.equal(me.organizations[0].tier,'BUSINESS');assert.equal(me.organizations[0].reportLimit,100);
 const before=me.organizations[0].paidExpiresAt;
 assert.equal((await post('/api/billing/refresh',{id:order.id},cookie)).status,200);
 me=await(await nativeFetch(base+'/api/me',{headers:{cookie}})).json();assert.equal(me.organizations[0].paidExpiresAt,before);
 assert.equal((await post('/api/account/delete',{password:creds.password,confirm:'DELETE_MY_ACCOUNT'},cookie)).status,409);
 providerData.status='PARTIALLY_REFUNDED';
 assert.equal((await post(callback,{id:ref},null,{'X-MerchantId':'test-merchant','X-Secret':'test-secret'})).status,200);
 me=await(await nativeFetch(base+'/api/me',{headers:{cookie}})).json();assert.equal(me.organizations[0].tier,'FREE');
});
