// Server-only Platega transport. Not exposed by the public showcase.
// The subscription/order repository must settle verified results atomically.
import {timingSafeEqual} from 'node:crypto';
const BASE='https://app.platega.io';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PLATEGA_MAX_MINOR=1_000_000;
export const PLAN_PRICES=Object.freeze({PRO:199_000,BUSINESS:499_000});
const fail=code=>Object.assign(new Error(code),{code});
const same=(a,b)=>{const x=Buffer.from(String(a??'')),y=Buffer.from(String(b??''));return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);};
function origin(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null;}catch{return null;}
}
export function readiness(env){
 const checks={
  credentials:Boolean(env.PLATEGA_MERCHANT_ID?.trim()&&env.PLATEGA_SECRET?.trim()),
  liveEnabled:env.PLATEGA_LIVE_ENABLED==='true',
  privateBeta:env.ENABLE_PRIVATE_BETA==='1'&&env.SHOWCASE_ONLY!=='1',
  legalApproval:env.SELLERGUARD_LEGAL_APPROVED==='true',
  persistentStorage:env.SELLERGUARD_STORAGE_VERIFIED==='true',
  publicOrigin:Boolean(origin(env.PUBLIC_URL)),
  // This flag is intentionally separate from the merchant switch.
  // Never set until paid-plan features, refunds and receipts are released.
  subscriptionRelease:env.SELLERGUARD_PAID_PLANS_RELEASED==='true',
 };
 return {checks,ready:Object.values(checks).every(Boolean)};
}
function minor(amount){
 if(typeof amount!=='number'&&typeof amount!=='string')return null;
 const m=/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(String(amount));
 if(!m)return null;
 const n=Number(m[1])*100+Number((m[2]??'').padEnd(2,'0'));
 return Number.isSafeInteger(n)&&n>0&&n<=PLATEGA_MAX_MINOR?n:null;
}
function checkoutUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='pay.platega.io'&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}
}
export function createPlategaAdapter({env=process.env,fetchImpl=globalThis.fetch}={}){
 const headers=()=>({'Content-Type':'application/json','X-MerchantId':env.PLATEGA_MERCHANT_ID,'X-Secret':env.PLATEGA_SECRET});
 async function request(path,method,body){
  if(method==='POST'?!readiness(env).ready:!(env.PLATEGA_MERCHANT_ID?.trim()&&env.PLATEGA_SECRET?.trim()))throw fail('provider_not_ready');
  let response;try{response=await fetchImpl(BASE+path,{method,headers:headers(),redirect:'error',signal:AbortSignal.timeout(12000),...(body?{body:JSON.stringify(body)}:{})});}catch{throw fail('provider_unavailable');}
  if(!response.ok)throw fail('provider_unavailable');
  try{return await response.json();}catch{throw fail('invalid_provider_response');}
 }
 function orderValid(order){
  return order&&UUID.test(order.id)&&UUID.test(order.userId)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email??'')&&
    Object.hasOwn(PLAN_PRICES,order.plan)&&order.amountMinor===PLAN_PRICES[order.plan]&&order.currency==='RUB';
 }
 return {
  readiness:()=>readiness(env),
  callbackAuthorized:h=>Boolean(env.PLATEGA_MERCHANT_ID&&env.PLATEGA_SECRET)&&same(h.get('x-merchantid'),env.PLATEGA_MERCHANT_ID)&&same(h.get('x-secret'),env.PLATEGA_SECRET),
  async createCheckout(order){
   if(!orderValid(order))throw fail('invalid_order');
   const url=origin(env.PUBLIC_URL);
   const data=await request('/transaction/process','POST',{
    paymentMethod:2,paymentDetails:{amount:order.amountMinor/100,currency:'RUB'},
    description:'SellerGuard '+order.plan+' · 1 месяц',return:url+'/app?payment=return',failedUrl:url+'/app?payment=failed',
    payload:order.id,metadata:{userId:order.userId,user_email:order.email},
   });
   const redirect=checkoutUrl(data?.redirect);
   if(!UUID.test(data?.transactionId??'')||!redirect)throw fail('invalid_provider_response');
   return {providerRef:data.transactionId,redirect};
  },
  async readTransaction(providerRef){
   if(!UUID.test(providerRef??''))throw fail('invalid_order');
   const data=await request('/transaction/'+providerRef,'GET');
   if(data?.id!==providerRef||!UUID.test(data?.payload??''))throw fail('transaction_mismatch');
   const amountMinor=minor(data?.paymentDetails?.amount);
   if(data?.paymentDetails?.currency!=='RUB'||amountMinor===null)throw fail('transaction_mismatch');
   const status=data.status;
   if(!['PENDING','CONFIRMED','CANCELED','EXPIRED','DISPUTED','PARTIALLY_REFUNDED','CHARGEBACKED','REFUNDED'].includes(status))throw fail('unknown_provider_status');
   return {providerRef,orderId:data.payload,amountMinor,currency:'RUB',status};
  },
  validateTransaction(order,data,providerRef){
   if(!orderValid(order)||!UUID.test(providerRef??''))throw fail('invalid_order');
   if(data.providerRef!==providerRef||data.orderId!==order.id||data.currency!==order.currency||data.amountMinor!==order.amountMinor)throw fail('transaction_mismatch');
   return {providerRef,status:data.status,fulfilmentEligible:data.status==='CONFIRMED'};
  },
  async inspect(order,providerRef){
   if(!orderValid(order)||!UUID.test(providerRef??''))throw fail('invalid_order');
   return this.validateTransaction(order,await this.readTransaction(providerRef),providerRef);
  },
 };
}
