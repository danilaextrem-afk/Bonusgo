import path from 'node:path';
import {mkdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';

/** SQLite-only connection and schema migration boundary. No remote calls. */
export async function openSqliteStorage(dbPath) {
 if(typeof dbPath!=='string'||!dbPath.trim())throw new TypeError('SQLite path required');
 await mkdir(path.dirname(dbPath),{recursive:true});
 const db=new DatabaseSync(dbPath);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,pass TEXT NOT NULL,created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires INTEGER NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,created TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,org_id TEXT NOT NULL,platform TEXT NOT NULL,filename TEXT NOT NULL,summary TEXT NOT NULL,entries TEXT NOT NULL,issues TEXT NOT NULL,created TEXT NOT NULL,FOREIGN KEY(org_id) REFERENCES organizations(id));
  CREATE TABLE IF NOT EXISTS subscriptions(org_id TEXT PRIMARY KEY,tier TEXT NOT NULL DEFAULT 'FREE',status TEXT NOT NULL DEFAULT 'inactive',FOREIGN KEY(org_id) REFERENCES organizations(id));
  CREATE TABLE IF NOT EXISTS audit_events(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, action TEXT NOT NULL, object_id TEXT, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS billing_orders(id TEXT PRIMARY KEY,org_id TEXT NOT NULL,user_id TEXT NOT NULL,plan TEXT NOT NULL CHECK(plan IN ('PRO','BUSINESS')),amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000),status TEXT NOT NULL,provider_ref TEXT UNIQUE,redirect TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,starts_at INTEGER,expires_at INTEGER,revision INTEGER NOT NULL DEFAULT 0,FOREIGN KEY(org_id) REFERENCES organizations(id) ON DELETE CASCADE,FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
  CREATE INDEX IF NOT EXISTS idx_billing_org ON billing_orders(org_id,status,expires_at);
  CREATE INDEX IF NOT EXISTS idx_reports_org_created ON reports(org_id,created);
  CREATE TABLE IF NOT EXISTS report_reviews(report_id TEXT NOT NULL,org_id TEXT NOT NULL,line INTEGER NOT NULL,state TEXT NOT NULL,note TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(report_id,line),FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE,FOREIGN KEY(org_id) REFERENCES organizations(id));
  CREATE INDEX IF NOT EXISTS idx_report_reviews_org ON report_reviews(org_id);
  CREATE TABLE IF NOT EXISTS report_review_history(id INTEGER PRIMARY KEY AUTOINCREMENT,report_id TEXT NOT NULL,org_id TEXT NOT NULL,line INTEGER NOT NULL,state TEXT NOT NULL,note TEXT NOT NULL,user_id TEXT NOT NULL,changed TEXT NOT NULL,FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE,FOREIGN KEY(org_id) REFERENCES organizations(id),FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE INDEX IF NOT EXISTS idx_review_history_line ON report_review_history(report_id,line,id);`);
 for(const [column,definition] of Object.entries({mode:"TEXT NOT NULL DEFAULT 'marketplace'",warnings:"TEXT NOT NULL DEFAULT '[]'",mapping:"TEXT NOT NULL DEFAULT '{}'",fingerprint:'TEXT',source_hash:'TEXT',source_bytes:'INTEGER',source_sheet:'INTEGER',currency:"TEXT NOT NULL DEFAULT 'RUB'",quality:"TEXT NOT NULL DEFAULT '{}'"})){
  if(!db.prepare('PRAGMA table_info(reports)').all().some(c=>c.name===column))db.exec(`ALTER TABLE reports ADD COLUMN ${column} ${definition}`);
 }
 // Never silently discard historical imports: require explicit remediation of collisions.
 const collision=db.prepare(`SELECT org_id,fingerprint,COUNT(*) AS n FROM reports
  WHERE fingerprint IS NOT NULL AND fingerprint <> ''
  GROUP BY org_id,fingerprint HAVING COUNT(*) > 1 LIMIT 1`).get();
 if(collision){db.close();throw new Error('Duplicate report fingerprints require manual migration review');}
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ux_reports_org_fingerprint
  ON reports(org_id,fingerprint) WHERE fingerprint IS NOT NULL AND fingerprint <> '';`);
 return db;
}
