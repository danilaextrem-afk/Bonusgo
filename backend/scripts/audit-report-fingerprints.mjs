import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

/** Read-only migration preflight. Returns counts only, never tenant identifiers. */
export function auditReportFingerprints(dbPath){
 if(typeof dbPath!=='string'||!dbPath.trim())throw new TypeError('Database path required');
 const db=new DatabaseSync(dbPath,{readOnly:true});
 try{
  const table=db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='reports'").get();
  if(!table)throw new Error('Missing reports table');
  const columns=db.prepare('PRAGMA table_info(reports)').all().map(c=>c.name);
  if(!['org_id','fingerprint'].every(c=>columns.includes(c)))throw new Error('Missing reports fingerprint schema');
  const duplicates=db.prepare(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM reports WHERE fingerprint IS NOT NULL AND fingerprint <> '' GROUP BY org_id,fingerprint HAVING COUNT(*)>1)`).get().n;
  const missing=db.prepare("SELECT COUNT(*) AS n FROM reports WHERE fingerprint IS NULL OR fingerprint = ''").get().n;
  const total=db.prepare('SELECT COUNT(*) AS n FROM reports').get().n;
  return {total,missingFingerprints:missing,duplicateGroups:duplicates,ready:duplicates===0};
 }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const p=process.argv[2];if(!p)throw new Error('Usage: node scripts/audit-report-fingerprints.mjs <sqlite-path>');
  const result=auditReportFingerprints(p);console.log(JSON.stringify(result));if(!result.ready)process.exitCode=2;
 }catch(e){console.error(`Migration preflight failed: ${e.message}`);process.exitCode=1;}
}
