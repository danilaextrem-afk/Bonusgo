import {randomUUID} from 'node:crypto';
import {PLAN_PRICES} from '../src/platega.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day=86400000;
const terminal=new Set(['REFUNDED','CHARGEBACKED','PARTIALLY_REFUNDED']);
export const REPORT_LIMITS=Object.freeze({FREE:5,PRO:25,BUSINESS:100});
function addMonth(ms){
 const d=new Date(ms),date=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
 d.setUTCDate(Math.min(date,last));return d.getTime();
}
const error=(status,message)=>Object.assign(new Error(message),{status});
export function activeEntitlement(db,orgId,now=Date.now()){
 const paid=db.prepare("SELECT plan, starts_at, expires_at FROM billing_orders WHERE org_id=? AND status='CONFIRMED' AND starts_at<=? AND expires_at>? ORDER BY expires_at DESC LIMIT 1").get(orgId,now,now);
 const trial=db.prepare("SELECT organizations.created FROM subscriptions JOIN organizations ON organizations.id=subscriptions.org_id WHERE org_id=? AND subscriptions.tier='BUSINESS' AND subscriptions.status='trial'").get(orgId);
 const trialEnd=trial?Date.parse(trial.created)+7*day:null;
 if(paid)return {tier:paid.plan,subscriptionStatus:'paid',paidExpiresAt:new Date(paid.expires_at).toISOString(),reportLimit:REPORT_LIMITS[paid.plan]};
 if(trialEnd&&trialEnd>now)return {tier:'BUSINESS',subscriptionStatus:'trial',trialExpiresAt:new Date(trialEnd).toISOString(),reportLimit:100};
 return {tier:'FREE',subscriptionStatus:'active',reportLimit:5,...(trialEnd?{trialExpiresAt:new Date(trialEnd).toISOString()}: {})};
}
export function createBillingRepository(db){
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 const byId=id=>db.prepare('SELECT * FROM billing_orders WHERE id=?').get(id)||null;
 const byRef=ref=>db.prepare('SELECT * FROM billing_orders WHERE provider_ref=?').get(ref)||null;
 const orderForProvider=row=>row?{id:row.id,userId:row.user_id,email:db.prepare('SELECT email FROM users WHERE id=?').get(row.user_id)?.email,plan:row.plan,amountMinor:row.amount_minor,currency:'RUB'}:null;
 const publicOrder=row=>({id:row.id,plan:row.plan,amountMinor:row.amount_minor,currency:'RUB',status:row.status,createdAt:new Date(row.created_at).toISOString(),...(row.redirect&&row.status==='PENDING'?{redirect:row.redirect}:{}),...(row.expires_at?{expiresAt:new Date(row.expires_at).toISOString()}: {})});
 return {
  reserve(userId,orgId,plan,now=Date.now()){
   if(!uuid.test(orgId)||!Object.hasOwn(PLAN_PRICES,plan))throw error(400,'Некорректный тариф или организация');
   return tx(()=>{
    const org=db.prepare('SELECT country FROM organizations WHERE id=? AND user_id=?').get(orgId,userId);
    if(!org)throw error(404,'Организация не найдена');
    if(org.country!=='RU')throw error(422,'Оплата СБП пока доступна только в России');
    const previous=db.prepare("SELECT * FROM billing_orders WHERE org_id=? AND status IN ('CREATING','CREATE_UNKNOWN','PENDING') ORDER BY created_at DESC LIMIT 1").get(orgId);
    if(previous){if(previous.plan===plan&&previous.status==='PENDING')return {created:false,row:previous};throw error(409,'Уже есть незавершённый заказ. Проверьте его статус.');}
    if(db.prepare("SELECT 1 FROM billing_orders WHERE org_id=? AND ((status IN ('CONFIRMED','PARTIALLY_REFUNDED') AND expires_at>?) OR status='DISPUTED')").get(orgId,now))throw error(409,'У организации уже есть оплаченный или проверяемый период');
    const id=randomUUID();
    db.prepare("INSERT INTO billing_orders(id,org_id,user_id,plan,amount_minor,status,created_at,updated_at) VALUES(?,?,?,?,?,'CREATING',?,?)").run(id,orgId,userId,plan,PLAN_PRICES[plan],now,now);
    return {created:true,row:byId(id)};
   });
  },
  attach(id,ref,redirect,now=Date.now()){
   if(!uuid.test(ref))throw error(502,'Некорректный номер транзакции');
   return tx(()=>{
    const row=byId(id);if(!row)throw error(404,'Заказ не найден');
    if(row.provider_ref&&row.provider_ref!==ref)throw error(409,'Несовпадение транзакции');
    if(row.status==='CREATING'||row.status==='CREATE_UNKNOWN'){
     db.prepare("UPDATE billing_orders SET provider_ref=?,redirect=?,status='PENDING',updated_at=?,revision=revision+1 WHERE id=?").run(ref,redirect,now,id);
    }
    if(row.status==='PENDING'&&!row.redirect&&row.provider_ref===ref)db.prepare('UPDATE billing_orders SET redirect=?,updated_at=?,revision=revision+1 WHERE id=?').run(redirect,now,id);
    return byId(id);
   });
  },
  markUnknown(id,now=Date.now()){
   db.prepare("UPDATE billing_orders SET status='CREATE_UNKNOWN',updated_at=?,revision=revision+1 WHERE id=? AND status='CREATING'").run(now,id);
  },
  byId,byRef,orderForProvider,publicOrder,
  owned(userId,id){return db.prepare('SELECT * FROM billing_orders WHERE user_id=? AND id=?').get(userId,id)||null;},
  list(userId,orgId){return db.prepare('SELECT * FROM billing_orders WHERE user_id=? AND org_id=? ORDER BY created_at DESC LIMIT 30').all(userId,orgId).map(publicOrder);},
  settle(id,ref,observedStatus,expectedRevision,now=Date.now()){
   if(!uuid.test(ref)||!['PENDING','CONFIRMED','CANCELED','EXPIRED','DISPUTED','PARTIALLY_REFUNDED','CHARGEBACKED','REFUNDED'].includes(observedStatus))throw error(400,'Некорректный статус');
   return tx(()=>{
    const row=byId(id);if(!row)throw error(404,'Заказ не найден');
    if(row.provider_ref&&row.provider_ref!==ref)throw error(409,'Несовпадение транзакции');
    if(row.revision!==expectedRevision)return {stale:true,row};
    if(terminal.has(row.status)||row.status===observedStatus&&row.provider_ref)return {row};
    // Pending/canceled snapshots never revoke a previously confirmed or disputed purchase.
    if(['CONFIRMED','DISPUTED'].includes(row.status)&&['PENDING','CANCELED','EXPIRED'].includes(observedStatus))return {row};
    if(['CANCELED','EXPIRED'].includes(row.status)&&observedStatus==='PENDING')return {row};
    let starts=row.starts_at,expires=row.expires_at;
    if(observedStatus==='CONFIRMED'&&!starts){
     const prior=activeEntitlement(db,row.org_id,now);
     const latest=db.prepare("SELECT MAX(expires_at) AS end FROM billing_orders WHERE org_id=? AND id<>? AND status='CONFIRMED'").get(row.org_id,id).end;
     starts=Math.max(now,latest||0,prior.subscriptionStatus==='trial'?Date.parse(prior.trialExpiresAt):0);
     expires=addMonth(starts);
    }
    db.prepare('UPDATE billing_orders SET provider_ref=?,status=?,starts_at=?,expires_at=?,updated_at=?,revision=revision+1 WHERE id=?').run(ref,observedStatus,starts,expires,now,id);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(row.user_id,'billing_'+observedStatus.toLowerCase(),id,new Date(now).toISOString());
    return {row:byId(id)};
   });
  },
 };
}
