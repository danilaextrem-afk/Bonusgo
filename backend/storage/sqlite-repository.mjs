import {activeEntitlement} from './billing.mjs';
import {tenantId} from '../src/tenant-access.js';

/** All organization/report reads are constrained by the authenticated owner. */
const TRIAL_START = Date.parse('2026-12-04T00:00:00+03:00');
const TRIAL_DURATION = 7 * 86400000;
export function createSqliteRepository(db, {trials = false} = {}) {
 if(!db || typeof db.prepare!=='function')throw new TypeError('SQLite database required');
 return Object.freeze({
  registerAccount({id,email,passwordHash,created}) {
   if(typeof id!=='string'||!id.trim()||typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email!==email.trim().toLowerCase()||typeof passwordHash!=='string'||!passwordHash||typeof created!=='string'||!Number.isFinite(Date.parse(created)))throw new TypeError('Invalid registration');
   db.exec('BEGIN IMMEDIATE');
   try {
    db.prepare('INSERT INTO users(id,email,pass,created) VALUES(?,?,?,?)').run(id,email,passwordHash,created);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(id,'register','',created);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  accountByEmail(email) {
   if(typeof email!=='string'||!email.trim()||email.length>320)throw new TypeError('Invalid account email');
   return db.prepare('SELECT id,email,pass FROM users WHERE email=?').get(email)||null;
  },
  passwordHashForUser(userId) {
   if(typeof userId!=='string'||!userId)throw new TypeError('Invalid account id');
   return db.prepare('SELECT pass FROM users WHERE id=?').get(userId)?.pass??null;
  },
  accountAuditEvents(userId) {
   if(typeof userId!=='string'||!userId)throw new TypeError('Invalid account id');
   return db.prepare('SELECT action,object_id,at FROM audit_events WHERE user_id=? ORDER BY at DESC,id DESC').all(userId);
  },
  authenticatedSession(tokenHash,now=Date.now()) {
   if(typeof tokenHash!=='string'||!(/^[0-9a-f]{64}$/.test(tokenHash))||!Number.isSafeInteger(now)||now<0)throw new TypeError('Invalid session authentication');
   return db.prepare('SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires>?').get(tokenHash,now)||null;
  },
  logoutSession(tokenHash,at=new Date().toISOString()) {
   if(typeof tokenHash!=='string'||!/^[0-9a-f]{64}$/.test(tokenHash)||typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw new TypeError('Invalid logout');
   db.exec('BEGIN IMMEDIATE');
   try {
    const session=db.prepare('SELECT sessions.user_id FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=?').get(tokenHash);
    if(!session){db.exec('ROLLBACK');return false;}
    const removed=db.prepare('DELETE FROM sessions WHERE token_hash=? AND user_id=?').run(tokenHash,session.user_id).changes;
    if(removed!==1){db.exec('ROLLBACK');return false;}
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(session.user_id,'logout','',at);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  activeSessionCount(userId,now=Date.now()) {
   if(typeof userId!=='string'||!userId||!Number.isSafeInteger(now)||now<0)throw new TypeError('Invalid session lookup');
   return db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id=? AND expires>?').get(userId,now).count;
  },
  createSession(userId,tokenHash,expires,at=new Date().toISOString()) {
   if(typeof userId!=='string'||!userId||typeof tokenHash!=='string'||!/^[0-9a-f]{64}$/.test(tokenHash)||!Number.isSafeInteger(expires)||expires<=0||typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw new TypeError('Invalid session');
   db.exec('BEGIN IMMEDIATE');
   try {
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(tokenHash,userId,expires);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'login','',at);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  revokeOtherSessions(userId,currentTokenHash,at=new Date().toISOString()) {
   if(typeof userId!=='string'||!userId||typeof currentTokenHash!=='string'||!/^[0-9a-f]{64}$/.test(currentTokenHash)||typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw new TypeError('Invalid session revocation');
   db.exec('BEGIN IMMEDIATE');
   try {
    const active=db.prepare('SELECT 1 FROM sessions WHERE user_id=? AND token_hash=? AND expires>?').get(userId,currentTokenHash,Date.now());
    if(!active){db.exec('ROLLBACK');return null;}
    const removed=db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(userId,currentTokenHash).changes;
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'revoke_other_sessions','',at);
    db.exec('COMMIT');return removed;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  changePassword(userId,newHash,currentTokenHash,at=new Date().toISOString()) {
   if(typeof userId!=='string'||!userId||typeof newHash!=='string'||!newHash||typeof currentTokenHash!=='string'||!/^[0-9a-f]{64}$/.test(currentTokenHash))throw new TypeError('Invalid password rotation');
   db.exec('BEGIN IMMEDIATE');
   try {
    const updated=db.prepare('UPDATE users SET pass=? WHERE id=?').run(newHash,userId);
    if(updated.changes!==1){db.exec('ROLLBACK');return false;}
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(userId,currentTokenHash);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'change_password','',at);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  deleteAccount(userId) {
   if(typeof userId!=='string'||!userId)throw new TypeError('Invalid account');
   db.exec('BEGIN IMMEDIATE');
   try {
    if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)){db.exec('ROLLBACK');return false;}
    if(db.prepare("SELECT 1 FROM billing_orders WHERE user_id=? AND (status IN ('CREATING','CREATE_UNKNOWN','PENDING','DISPUTED') OR (status='CONFIRMED' AND expires_at>?))").get(userId,Date.now()))throw Object.assign(new Error('Есть незавершённый платёж или действующий оплаченный период. Обратитесь в поддержку для урегулирования.'),{status:409});
    db.prepare('DELETE FROM report_review_history WHERE org_id IN (SELECT id FROM organizations WHERE user_id=?)').run(userId);
    db.prepare('DELETE FROM report_reviews WHERE org_id IN (SELECT id FROM organizations WHERE user_id=?)').run(userId);
    db.prepare('DELETE FROM reports WHERE org_id IN (SELECT id FROM organizations WHERE user_id=?)').run(userId);
    db.prepare('DELETE FROM subscriptions WHERE org_id IN (SELECT id FROM organizations WHERE user_id=?)').run(userId);
    db.prepare('DELETE FROM organizations WHERE user_id=?').run(userId);
    db.prepare('DELETE FROM audit_events WHERE user_id=?').run(userId);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
    db.prepare('DELETE FROM users WHERE id=?').run(userId);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  createOrganization(userId,{id,name,country,created}) {
   if(typeof userId!=='string'||!userId||!tenantId(id)||typeof name!=='string'||name.trim().length<2||name.trim().length>100||!['RU','BY'].includes(country)||typeof created!=='string'||!Number.isFinite(Date.parse(created)))throw new TypeError('Invalid organization');
   db.exec('BEGIN IMMEDIATE');
   try {
    const count=db.prepare('SELECT COUNT(*) AS n FROM organizations WHERE user_id=?').get(userId).n;
    if(count>=1){db.exec('ROLLBACK');return {status:'quota'};}
    db.prepare('INSERT INTO organizations VALUES(?,?,?,?,?)').run(id,userId,name.trim(),country,created);
    let grant = false;
    if(trials){
      const u=db.prepare('SELECT created FROM users WHERE id=?').get(userId);
      const used=db.prepare("SELECT 1 FROM audit_events WHERE user_id=? AND action='business_trial' LIMIT 1").get(userId);
      grant=Boolean(u && Date.parse(u.created)>=TRIAL_START && !used);
    }
    db.prepare('INSERT INTO subscriptions VALUES(?,?,?)').run(id,grant?'BUSINESS':'FREE',grant?'trial':'active');
    if(grant)db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'business_trial',id,created);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'create_organization',id,created);
    db.exec('COMMIT');return {status:'created',id,...(grant?{tier:'BUSINESS',trialExpiresAt:new Date(Date.parse(created)+TRIAL_DURATION).toISOString()}: {})};
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  createReport(userId,rawOrgId,report,at=new Date().toISOString()) {
   const orgId=tenantId(rawOrgId),id=tenantId(report?.id);
   if(typeof userId!=='string'||!userId||!orgId||!id||!report||typeof report.fingerprint!=='string'||!report.fingerprint||typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw new TypeError('Invalid report creation');
   const columns=['id','org_id','platform','filename','summary','entries','issues','created','mode','warnings','mapping','fingerprint','currency','source_hash','source_bytes','source_sheet','quality'];
   db.exec('BEGIN IMMEDIATE');
   try {
    if(!db.prepare('SELECT 1 FROM organizations WHERE id=? AND user_id=?').get(orgId,userId)){db.exec('ROLLBACK');return {status:'forbidden'};}
    const existing=db.prepare('SELECT id FROM reports WHERE org_id=? AND fingerprint=?').get(orgId,report.fingerprint);
    if(existing){db.exec('ROLLBACK');return {status:'duplicate',id:existing.id};}
    const entitlement=activeEntitlement(db,orgId,Date.parse(at));
    const maxReports=entitlement.subscriptionStatus==='trial'&&!trials?5:entitlement.reportLimit;
    if(db.prepare('SELECT COUNT(*) AS n FROM reports WHERE org_id=?').get(orgId).n>=maxReports){db.exec('ROLLBACK');return {status:'quota'};}
    const row={...report,id,org_id:orgId};
    db.prepare(`INSERT INTO reports(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(k=>row[k]));
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'import_report',id,at);
    db.exec('COMMIT');return {status:'created',id};
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  deleteReport(userId,rawOrgId,rawReportId,at=new Date().toISOString()) {
   const report=this.report(userId,rawOrgId,rawReportId);
   if(!report)return false;
   if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw new TypeError('Invalid audit timestamp');
   db.exec('BEGIN');
   try {
    const result=db.prepare('DELETE FROM reports WHERE id=? AND org_id=? AND EXISTS (SELECT 1 FROM organizations WHERE id=? AND user_id=?)').run(report.id,report.org_id,report.org_id,userId);
    if(result.changes!==1){db.exec('ROLLBACK');return false;}
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'delete_report',report.id,at);
    db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  accountReports(userId) {
   if(typeof userId!=='string'||!userId)return [];
   return db.prepare('SELECT reports.* FROM reports JOIN organizations ON organizations.id=reports.org_id WHERE organizations.user_id=? ORDER BY reports.created DESC, reports.id').all(userId);
  },
  accountReviewHistory(userId) {
   if(typeof userId!=='string'||!userId)return [];
   return db.prepare('SELECT h.report_id,h.line,h.state,h.note,h.changed FROM report_review_history h JOIN reports r ON r.id=h.report_id AND r.org_id=h.org_id JOIN organizations o ON o.id=r.org_id WHERE o.user_id=? AND h.user_id=? ORDER BY h.id').all(userId,userId);
  },
  exportReviews(userId,rawOrgId,rawReportId) {
   const report=this.report(userId,rawOrgId,rawReportId);
   if(!report)return [];
   return db.prepare('SELECT line,state,note FROM report_reviews WHERE report_id=? AND org_id=? ORDER BY line').all(report.id,report.org_id);
  },
  reviewHistory(userId,rawOrgId,rawReportId,line=null,limit=200) {
   const report=this.report(userId,rawOrgId,rawReportId);
   if(!report)return [];
   const cap=Number.isSafeInteger(limit)?Math.max(1,Math.min(limit,200)):200;
   if(line!==null){if(!Number.isSafeInteger(line)||line<1)return [];
    return db.prepare('SELECT line,state,note,changed FROM report_review_history WHERE report_id=? AND org_id=? AND line=? ORDER BY id ASC LIMIT ?').all(report.id,report.org_id,line,cap);
   }
   return db.prepare('SELECT line,state,note,changed FROM report_review_history WHERE report_id=? AND org_id=? ORDER BY id ASC LIMIT ?').all(report.id,report.org_id,cap);
  },
  reviews(userId,rawOrgId,rawReportId) {
   const report=this.report(userId,rawOrgId,rawReportId);
   if(!report)return [];
   return db.prepare('SELECT line,state,note,updated FROM report_reviews WHERE report_id=? AND org_id=? ORDER BY line').all(report.id,report.org_id);
  },
  updateReview(userId,rawOrgId,rawReportId,{line,state,note,updated}) {
   const report=this.report(userId,rawOrgId,rawReportId);
   if(!report)return null;
   if(!Number.isSafeInteger(line)||line<1||!['open','investigating','explained','disputed'].includes(state)||typeof note!=='string'||note.length>2000||typeof updated!=='string'||!Number.isFinite(Date.parse(updated)))throw new TypeError('Invalid review');
   const entries=JSON.parse(report.entries);
   if(!Array.isArray(entries)||!entries.some(e=>e.line===line))return null;
   db.exec('BEGIN');
   try {
    db.prepare('INSERT INTO report_reviews(report_id,org_id,line,state,note,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(report_id,line) DO UPDATE SET state=excluded.state,note=excluded.note,updated=excluded.updated').run(report.id,report.org_id,line,state,note,updated);
    db.prepare('INSERT INTO report_review_history(report_id,org_id,line,state,note,user_id,changed) VALUES(?,?,?,?,?,?,?)').run(report.id,report.org_id,line,state,note,userId,updated);
    db.prepare('INSERT INTO audit_events(user_id,action,object_id,at) VALUES(?,?,?,?)').run(userId,'update_review',`${report.id}:${line}`,updated);
    db.exec('COMMIT');
   } catch(e){db.exec('ROLLBACK');throw e;}
   return {line,state,note,updated};
  },
  organization(userId,rawOrgId) {
   const id=tenantId(rawOrgId);
   if(typeof userId!=='string'||!userId||!id)return null;
   return db.prepare('SELECT * FROM organizations WHERE id=? AND user_id=?').get(id,userId)||null;
  },
  report(userId,rawOrgId,rawReportId) {
   const orgId=tenantId(rawOrgId),reportId=tenantId(rawReportId);
   if(typeof userId!=='string'||!userId||!orgId||!reportId)return null;
   return db.prepare('SELECT reports.* FROM reports JOIN organizations ON organizations.id=reports.org_id WHERE reports.id=? AND reports.org_id=? AND organizations.user_id=?').get(reportId,orgId,userId)||null;
  },
  organizations(userId) {
   if(typeof userId!=='string'||!userId)return [];
   return db.prepare('SELECT id,name,country,created FROM organizations WHERE user_id=? ORDER BY created DESC').all(userId);
  },
  organizationCount(userId) {
   if(typeof userId!=='string'||!userId)return 0;
   return db.prepare('SELECT COUNT(*) count FROM organizations WHERE user_id=?').get(userId).count;
  },
  reports(userId,rawOrgId,limit=100) {
   const id=tenantId(rawOrgId);
   if(typeof userId!=='string'||!userId||!id)return [];
   const safeLimit=Number.isSafeInteger(limit)?Math.max(1,Math.min(limit,100)):100;
   return db.prepare('SELECT reports.id,platform,filename,mode,currency,summary,reports.created FROM reports JOIN organizations ON organizations.id=reports.org_id WHERE reports.org_id=? AND organizations.user_id=? ORDER BY reports.created DESC LIMIT ?').all(id,userId,safeLimit);
  }
 });
}
