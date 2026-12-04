import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {exportXLSX,parseXLSX} from '../src/xlsx.js';
const dir=await mkdtemp(path.join(os.tmpdir(),'sellerguard-api-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');
process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
const call=async(route,options={},cookie='')=>{
 const res=await fetch(origin+route,{redirect:'manual',...options,headers:{...(cookie?{cookie}:{}),...(options.body?{'content-type':'application/json'}:{}),...(options.headers||{})}});
 const contentType=res.headers.get('content-type')||'';const body=contentType.includes('application/json')?await res.json():await res.arrayBuffer();return {status:res.status,headers:res.headers,body};
};
let cookie1='',cookie2='',org1='',org2='',reportId='';
const signup=async(email)=>{let r=await call('/api/auth/register',{method:'POST',body:JSON.stringify({email,password:'P@ssw0rd_for_test_2026!'})});assert.equal(r.status,201);r=await call('/api/auth/login',{method:'POST',body:JSON.stringify({email,password:'P@ssw0rd_for_test_2026!'})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
test('public pages have distinct SEO titles and valid sitemap',async()=>{
 const health=await call('/health');assert.equal(health.body.version,JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version);
 const titles=[];for(const page of ['/for-wildberries','/for-ozon','/ru','/by','/tools/margin']){const r=await call(page);assert.equal(r.status,200);const html=Buffer.from(r.body).toString();assert.match(html,/<link rel="canonical"/);titles.push(html.match(/<title>([^<]+)/)[1])}
 assert.equal(new Set(titles).size,titles.length);
 const home=await call('/');assert.ok(Buffer.from(home.body).toString().includes('rel="canonical" href="http://localhost:3000/"'));
 const sitemap=await call('/sitemap.xml');assert.match(Buffer.from(sitemap.body).toString(),/for-wildberries/);
});
test('accounts, isolation, preview, persistence, deduplication, exports, deletion',async()=>{
 cookie1=await signup('first@example.org');cookie2=await signup('second@example.org');
 let r=await call('/api/organizations',{method:'POST',body:JSON.stringify({name:'Магазин 1',country:'RU'})},cookie1);assert.equal(r.status,201);org1=r.body.id;
 r=await call('/api/organizations',{method:'POST',body:JSON.stringify({name:'Магазин 2',country:'BY'})},cookie2);assert.equal(r.status,201);org2=r.body.id;
 const csv='Номер заказа;Тип операции;Продажи;Комиссия;К выплате\nX1;Продажа;1000,50;100,50;900\nX2;Возврат;50;0;-50';
 const payload={filename:'report.csv',fileType:'csv',csv,platform:'wb',currency:'RUB',mode:'marketplace'};
 r=await call(`/api/upload/preview?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);assert.equal(r.status,200);assert.equal(r.body.rowCount,2);assert.equal(r.body.suggestedMapping.gross,'Продажи');
 r=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);assert.equal(r.status,201);assert.equal(r.body.currency,'RUB');assert.equal(r.body.summary.gross,1050.50);assert.equal(r.body.summary.difference,null);reportId=r.body.id;
 r=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);assert.equal(r.status,409);
 r=await call(`/api/reports?orgId=${org2}`,{},cookie2);assert.equal(r.status,200);assert.deepEqual(r.body,[]);
 r=await call(`/api/reports/${reportId}?orgId=${org2}`,{},cookie2);assert.equal(r.status,404);
 r=await call(`/api/reports?orgId=${org1}`,{},cookie2);assert.equal(r.status,403);
 r=await call(`/api/reports/${reportId}/export?orgId=${org1}&format=xlsx`,{},cookie1);assert.equal(r.status,200);const sheets=parseXLSX(Buffer.from(r.body));assert.equal(sheets.length,1);assert.equal(sheets[0].rows.length,2);
 r=await call(`/api/reports/${reportId}/export?orgId=${org1}&format=csv`,{},cookie1);assert.equal(r.status,200);assert.match(Buffer.from(r.body).toString(),/Строка/) ;
 const xlsx=exportXLSX(['Номер заказа','Тип операции','Продажи','К выплате'],[['Z1','Продажа',100,90]]);
 r=await call(`/api/upload/preview?orgId=${org1}`,{method:'POST',body:JSON.stringify({filename:'sample.xlsx',fileType:'xlsx',content_base64:xlsx.toString('base64'),platform:'wb'})},cookie1);assert.equal(r.status,200);assert.equal(r.body.fileType,'xlsx');assert.equal(r.body.rowCount,1);
 r=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify({filename:'sample.xlsx',fileType:'xlsx',content_base64:xlsx.toString('base64'),platform:'wb',currency:'BYN'})},cookie1);assert.equal(r.status,201);assert.equal(r.body.currency,'BYN');
 r=await call(`/api/reports/${reportId}?orgId=${org1}`,{method:'DELETE'},cookie1);assert.equal(r.status,200);
 r=await call(`/api/reports/${reportId}?orgId=${org1}`,{},cookie1);assert.equal(r.status,404);
});
test('ledger preserves cents and does not infer debt',async()=>{
 const r=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify({filename:'ledger.csv',csv:'ID;Ожидалось;Фактически получено\nA;100,03;99,99\nB;200;200',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',mapping:{id:'ID',expected:'Ожидалось',actual:'Фактически получено'},threshold:0.01})},cookie1);
 assert.equal(r.status,201);assert.equal(r.body.summary.difference,0.04);assert.equal(r.body.summary.flagged,1);
});
test('security: unauthenticated / wrong origin / illegal currency / malformed XLSX',async()=>{
 let r=await call(`/api/reports?orgId=${org1}`);assert.equal(r.status,401);
 r=await call(`/api/organizations`,{method:'POST',headers:{origin:'https://evil.example'},body:JSON.stringify({name:'Hijack',country:'RU'})},cookie1);assert.equal(r.status,403);
 r=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify({filename:'f.csv',csv:'Продажи;Тип операции\n100;Продажа',platform:'wb',currency:'USD'})},cookie1);assert.equal(r.status,400);
 r=await call(`/api/upload/preview?orgId=${org1}`,{method:'POST',body:JSON.stringify({filename:'evil.xlsx',fileType:'xlsx',content_base64:Buffer.from('not a workbook').toString('base64'),platform:'wb'})},cookie1);assert.equal(r.status,400);
});

test('legal disclosures are separate, noindex pages rather than the homepage',async()=>{
 const privacy=await call('/privacy');const terms=await call('/terms');
 assert.equal(privacy.status,200);assert.equal(terms.status,200);
 assert.match(privacy.headers.get('x-robots-tag'),/noindex/);
 assert.match(Buffer.from(privacy.body).toString(),/Политика конфиденциальности/);
 assert.match(Buffer.from(terms.body).toString(),/После успешной оплаты доступного выбранного тарифа/);
 assert.match(Buffer.from(privacy.body).toString(),/lucaeach@gmail\.com/);
 assert.match(Buffer.from(terms.body).toString(),/lucaeach@gmail\.com/);
 assert.doesNotMatch(Buffer.from(privacy.body).toString(),/Ваша продажи/);
});

test('CSRF Host-header spoofing does not authorize foreign origin',async()=>{
 const r=await call('/api/organizations',{method:'POST',headers:{origin:'https://attacker.example',host:'attacker.example'},body:JSON.stringify({name:'Попытка',country:'RU'})},cookie1);
 assert.equal(r.status,403);
});

test('review history persists with audit trail, isolates tenants and exports',async()=>{
 const report=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify({
  filename:'history.csv',fileType:'csv',platform:'wb',currency:'RUB',mode:'ledger',
  csv:'ID;Ожидалось;Факт поступления\nZ;125,90;124,90',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт поступления'}
 })},cookie1);
 assert.equal(report.status,201);
 const id=report.body.id,line=report.body.entries[0].line;
 let r=await call(`/api/reports/${id}/reviews?orgId=${org1}`,{method:'PATCH',body:JSON.stringify({line,state:'investigating',note:'Первичная проверка'})},cookie1);
 assert.equal(r.status,200);
 r=await call(`/api/reports/${id}/reviews?orgId=${org1}`,{method:'PATCH',body:JSON.stringify({line,state:'explained',note:'Документ получен'})},cookie1);
 assert.equal(r.status,200);
 r=await call(`/api/reports/${id}/reviews/history?orgId=${org1}&line=${line}`,{},cookie1);
 assert.equal(r.status,200);assert.equal(r.body.length,2);
 assert.equal(r.body[0].state,'investigating');assert.equal(r.body[1].state,'explained');
 r=await call(`/api/reports/${id}/reviews/history?orgId=${org2}&line=${line}`,{},cookie2);assert.equal(r.status,404);
 r=await call(`/api/reports/${id}/export?orgId=${org1}&format=csv`,{},cookie1);
 assert.match(Buffer.from(r.body).toString(),/Документ получен/);
 r=await call('/api/account/export',{},cookie1);assert.equal(r.status,200);
 assert.ok(r.body.reviewHistory.some(x=>x.report_id===id&&x.note==='Документ получен'));
 r=await call(`/api/reports/${id}?orgId=${org1}`,{method:'DELETE'},cookie1);assert.equal(r.status,200);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM report_review_history WHERE report_id=?').get(id).n,0);
});


test('bank payout comparison: exact IDs, export, access checks, and no server persistence',async()=>{
 const marketplace={filename:'transfer-register.csv',fileType:'csv',csv:'Transfer;Amount\nP-100;120,05\nP-101;9\nP-102;7'};
 const bank={filename:'bank.csv',fileType:'csv',csv:'Ref;Received\nP-100;120,00\nP-101;9\nBANK-X;1'};
 const payload={marketplace,bank,marketplaceMapping:{id:'Transfer',amount:'Amount'},bankMapping:{id:'Ref',amount:'Received'},currency:'RUB'};
 const before=db.prepare('SELECT COUNT(*) AS n FROM reports WHERE org_id=?').get(org1).n;
 let r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,200);assert.equal(r.body.summary.matched,1);assert.equal(r.body.summary.different,1);
 assert.equal(r.body.summary.marketplaceOnly,1);assert.equal(r.body.summary.bankOnly,1);
 assert.equal(r.body.summary.differenceMatched,0.05);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports WHERE org_id=?').get(org1).n,before);
 r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify({...payload,export:'csv'})},cookie1);
 assert.equal(r.status,200);assert.match(Buffer.from(r.body).toString(),/P-100/);assert.match(Buffer.from(r.body).toString(),/0.05/);
 r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify({...payload,export:'xlsx'})},cookie1);
 assert.equal(r.status,200);assert.equal(parseXLSX(Buffer.from(r.body))[0].rows.length,4);
 r=await call(`/api/payouts/compare?orgId=${org2}`,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,403);
 r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)});
 assert.equal(r.status,401);
 r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify({...payload,bankMapping:{id:'Ref',amount:'Ref'}})},cookie1);
 assert.equal(r.status,400);
 r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',headers:{origin:'https://fraud.invalid'},body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,403);
});
test('grouped bank reconciliations require consent, correctly sum installments and stay tenant isolated',async()=>{
 const payload={
  marketplace:{filename:'settlements.csv',fileType:'csv',csv:'Batch;Amount\nA;130,03\nB;80'},
  bank:{filename:'bank.csv',fileType:'csv',csv:'Reference;Credit\nA;100\nA;30,03\nB;50'},
  marketplaceMapping:{id:'Batch',amount:'Amount'},
  bankMapping:{id:'Reference',amount:'Credit'},currency:'RUB',matchingMode:'grouped'
 };
 const route=`/api/payouts/compare?orgId=${org1}`;
 const before=db.prepare('SELECT COUNT(*) AS n FROM reports WHERE org_id=?').get(org1).n;
 let r=await call(route,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,400);assert.match(r.body.error,/подтвердите/);
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,confirmGrouping:true})},cookie1);
 assert.equal(r.status,200);
 assert.equal(r.body.summary.grouped,1);
 assert.equal(r.body.summary.matched,1);
 assert.equal(r.body.summary.possiblePartial,1);
 assert.equal(r.body.summary.differenceMatched,30);
 assert.equal(r.body.results.find(x=>x.id==='A').bankRowCount,2);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports WHERE org_id=?').get(org1).n,before);
 // The JSON result retains source-line issues as an auditable record.
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,confirmGrouping:true,
  marketplace:{...payload.marketplace,csv:payload.marketplace.csv+'\nB;invalid'}})},cookie1);
 assert.equal(r.status,200);assert.equal(r.body.summary.invalidRows,1);
 assert.equal(r.body.results.find(item=>item.id==='B').status,'ambiguous');
 assert.equal(r.body.issues[0].line,4);
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,confirmGrouping:true,export:'xlsx'})},cookie1);
 assert.equal(r.status,200);
 const workbook=parseXLSX(Buffer.from(r.body));assert.equal(workbook[0].rows.length,2);
 r=await call(`/api/payouts/compare?orgId=${org2}`,{method:'POST',body:JSON.stringify({...payload,confirmGrouping:true})},cookie1);
 assert.equal(r.status,403);
});

test('bank payout API refuses files above its 2.4 MB per-source limit',async()=>{
 const payload={marketplace:{filename:'oversize.csv',fileType:'csv',csv:'ID;Сумма\nA;1\n'+'x'.repeat(2_400_000)},bank:{filename:'b.csv',fileType:'csv',csv:'ID;Сумма\nA;1'},marketplaceMapping:{id:'ID',amount:'Сумма'},bankMapping:{id:'ID',amount:'Сумма'},currency:'RUB'};
 const r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,413);
});

test('export verifiable evidence for a report, exclude unauthorized organizations',async()=>{
 const csv='ID;Ожидалось;Факт поступления\nS-1;100,05;99,95\nS-2;5;5';
 const payload={filename:'reproducible.csv',fileType:'csv',csv,platform:'ozon',currency:'BYN',mode:'ledger',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт поступления'}};
 const saved=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(saved.status,201);
 const id=saved.body.id;
 let r=await call(`/api/reports/${id}/evidence?orgId=${org1}`,{},cookie1);
 assert.equal(r.status,200);
 assert.match(r.headers.get('content-disposition'),/attachment/);
 assert.equal(r.body.snapshot.report.originalFileSha256,(await import('node:crypto')).createHash('sha256').update(csv).digest('hex'));
 assert.equal(r.body.snapshot.report.originalFileBytes,Buffer.byteLength(csv));
 assert.equal(r.body.snapshot.report.currency,'BYN');
 assert.equal(r.body.snapshot.entries.length,2);
 assert.equal(r.body.snapshotSha256,(await import('node:crypto')).createHash('sha256').update(JSON.stringify(r.body.snapshot)).digest('hex'));
 const originalDigest=r.body.snapshotSha256;
 assert.ok(r.body.caveats.some(item=>item.includes('не цифровая подпись')));
 r=await call(`/api/reports/${id}/evidence?orgId=${org2}`,{},cookie2);assert.equal(r.status,404);
 r=await call(`/api/reports/${id}/evidence?orgId=${org1}`);assert.equal(r.status,401);
 const line=saved.body.entries[0].line;
 r=await call(`/api/reports/${id}/reviews?orgId=${org1}`,{method:'PATCH',body:JSON.stringify({line,state:'investigating',note:'Запрошена детализация у маркетплейса'})},cookie1);
 assert.equal(r.status,200);
 const checked=await call(`/api/reports/${id}/evidence?orgId=${org1}`,{},cookie1);
 assert.equal(checked.status,200);
 assert.equal(checked.body.snapshot.reviewHistory.length,1);
 assert.notEqual(checked.body.snapshotSha256,originalDigest);
 assert.equal(checked.body.snapshotSha256,(await import('node:crypto')).createHash('sha256').update(JSON.stringify(checked.body.snapshot)).digest('hex'));
});

// v1.27: exercise all report-scoped routes with a valid foreign tenant session.
test('tenant boundary: foreign report evidence and review history never disclose data',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id,'owner must have a report');
 for(const suffix of ['/evidence','/reviews/history?line=1']){
  const join=suffix.includes('?')?'&':'?';
  const r=await call(`/api/reports/${id}${suffix}${join}orgId=${org2}`,{},cookie2);
  assert.equal(r.status,404,`foreign report route ${suffix}`);
  assert.doesNotMatch(JSON.stringify(r.body),/snapshot|entries|reviewHistory/);
 }
});
test('tenant boundary: foreign review mutation and report deletion are denied',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id);
 const before=db.prepare('SELECT COUNT(*) n FROM reports WHERE id=? AND org_id=?').get(id,org1).n;
 const patch=await call(`/api/reports/${id}/reviews?orgId=${org2}`,{method:'PATCH',body:JSON.stringify({line:1,state:'explained',note:'forged'})},cookie2);
 assert.equal(patch.status,404);
 const del=await call(`/api/reports/${id}?orgId=${org2}`,{method:'DELETE'},cookie2);
 assert.equal(del.status,404);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM reports WHERE id=? AND org_id=?').get(id,org1).n,before);
});
test('tenant boundary: foreign exports and list are inaccessible even with known report ID',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id);
 for(const format of ['csv','xlsx']){
  const r=await call(`/api/reports/${id}/export?orgId=${org2}&format=${format}`,{},cookie2);
  assert.equal(r.status,404);
  assert.equal(r.headers.get('content-type')?.includes('application/json'),true);
 }
 const list=await call(`/api/reports?orgId=${org1}`,{},cookie2);
 assert.equal(list.status,403);
});
test('tenant boundary: account export contains no other tenant organization or report',async()=>{
 const a=await call('/api/account/export',{},cookie1);
 const b=await call('/api/account/export',{},cookie2);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.ok(a.body.organizations.some(x=>x.id===org1));
 assert.ok(b.body.organizations.some(x=>x.id===org2));
 assert.ok(!a.body.organizations.some(x=>x.id===org2));
 assert.ok(!b.body.organizations.some(x=>x.id===org1));
 assert.ok(a.body.reports.every(x=>x.organizationId===org1));
 assert.ok(b.body.reports.every(x=>x.organizationId===org2));
});

// v1.28: concurrent HTTP requests and identifier substitution regression coverage.
test('tenant race: parallel cross-tenant reads and exports remain denied',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id);
 const routes=[`/api/reports/${id}?orgId=${org2}`,`/api/reports/${id}/evidence?orgId=${org2}`,`/api/reports/${id}/reviews/history?line=1&orgId=${org2}`,`/api/reports/${id}/export?format=csv&orgId=${org2}`,`/api/reports/${id}/export?format=xlsx&orgId=${org2}`];
 const results=await Promise.all(Array.from({length:4},()=>routes.map(route=>call(route,{},cookie2))).flat());
 assert.equal(results.length,20);
 for(const r of results){assert.equal(r.status,404);assert.match(r.headers.get('content-type')||'',/application\/json/);assert.doesNotMatch(JSON.stringify(r.body),/snapshotSha256|originalFileSha256|organizationId/);}
 assert.equal((await call(`/api/reports/${id}?orgId=${org1}`,{},cookie1)).status,200);
});
test('tenant ID substitution: owner cookie cannot access another organization',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id);
 const paths=[`/api/reports?orgId=${org2}`,`/api/reports/${id}?orgId=${org2}`,`/api/reports/${id}/evidence?orgId=${org2}`];
 const results=await Promise.all(paths.map(route=>call(route,{},cookie1)));
 assert.deepEqual(results.map(r=>r.status),[403,403,403]);
});
test('tenant race: parallel foreign review edits and deletes never modify owner data',async()=>{
 const id=db.prepare('SELECT id FROM reports WHERE org_id=? ORDER BY created DESC LIMIT 1').get(org1)?.id;
 assert.ok(id);
 const before=db.prepare('SELECT COUNT(*) n FROM report_review_history WHERE report_id=?').get(id).n;
 const attempts=await Promise.all(Array.from({length:8},(_,i)=>i%2===0
  ?call(`/api/reports/${id}/reviews?orgId=${org2}`,{method:'PATCH',body:JSON.stringify({line:1,state:'explained',note:'foreign mutation'})},cookie2)
  :call(`/api/reports/${id}?orgId=${org2}`,{method:'DELETE'},cookie2)));
 assert.ok(attempts.every(r=>r.status===404));
 assert.equal(db.prepare('SELECT COUNT(*) n FROM report_review_history WHERE report_id=?').get(id).n,before);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM reports WHERE id=? AND org_id=?').get(id,org1).n,1);
});
test('delete account requires password and removes active data and sessions',async()=>{
 let r=await call('/api/account/delete',{method:'POST',body:JSON.stringify({confirm:'DELETE_MY_ACCOUNT',password:'incorrect'})},cookie2);assert.equal(r.status,403);
 r=await call('/api/account/delete',{method:'POST',body:JSON.stringify({confirm:'DELETE_MY_ACCOUNT',password:'P@ssw0rd_for_test_2026!'})},cookie2);assert.equal(r.status,200);assert.equal(r.body.deleted,true);
 r=await call('/api/me',{},cookie2);assert.equal(r.status,401);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users WHERE email=?').get('second@example.org').n,0);
});

test('public demo has working analysis powered by the same reconciliation engine, without auth',async()=>{
  const page=await call('/demo');assert.equal(page.status,200);
  assert.match(Buffer.from(page.body).toString(),/Контроль операций/);
  const js=await call('/demo.js');assert.equal(js.status,200);
  let r=await call('/api/demo/operations');assert.equal(r.status,200);
  assert.equal(r.body.synthetic,true);assert.equal(r.body.currency,'RUB');
  assert.ok(r.body.entries.length>=12);assert.ok(r.body.summary.flagged>=2);
  assert.ok(r.body.entries.some(x=>x.possibleDuplicate===true));
  assert.equal(r.body.summary.rows,r.body.entries.length);
  r=await call('/api/demo/payouts');assert.equal(r.status,200);
  assert.equal(r.body.synthetic,true);assert.equal(r.body.summary.different,1);assert.equal(r.body.summary.ambiguous,1);
  assert.equal(r.body.summary.marketplaceOnly,1);
  r=await call('/api/demo/grouped');assert.equal(r.status,200);
  assert.equal(r.body.matchingMode,'grouped');assert.ok(r.body.summary.possiblePartial>=1);
  const secret=await call('/api/reports');assert.equal(secret.status,401);
  const sitemap=await call('/sitemap.xml');assert.match(Buffer.from(sitemap.body).toString(),/\/demo/);
});


test('source-detection API rejects high-confidence marketplace mismatch and persists quality metadata',async()=>{
 const csv='Номер заказа;Обоснование для оплаты;Вайлдберриз реализовал товар (Пр);К перечислению Продавцу за реализованный товар\nW-91;Продажа;100,05;85,03';
 const base={filename:'wb-detail-synthetic.csv',fileType:'csv',csv,platform:'ozon',mode:'marketplace',currency:'RUB'};
 const url=`/api/upload/preview?orgId=${org1}`;
 let response=await call(url,{method:'POST',body:JSON.stringify(base)},cookie1);
 assert.equal(response.status,200);
 assert.equal(response.body.profile.detectedPlatform,'wb');
 assert.equal(response.body.profile.mismatch,true);
 response=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify(base)},cookie1);
 assert.equal(response.status,422);assert.match(response.body.error,/Wildberries/);
 response=await call(url,{method:'POST',body:JSON.stringify({...base,platform:'wb'})},cookie1);
 assert.equal(response.status,200);assert.equal(response.body.profile.mismatch,false);
 response=await call(`/api/reports?orgId=${org1}`,{method:'POST',body:JSON.stringify({...base,platform:'wb'})},cookie1);
 assert.equal(response.status,201);assert.equal(response.body.quality.profileConfidence,'high');
 const id=response.body.id;
 response=await call(`/api/reports/${id}?orgId=${org1}`,{},cookie1);
 assert.equal(response.status,200);assert.equal(response.body.quality.profileConfidence,'high');
 response=await call(`/api/reports/${id}/evidence?orgId=${org1}`,{},cookie1);
 assert.equal(response.status,200);assert.equal(response.body.snapshot.report.quality.profileConfidence,'high');
});


test('API payout import: orphan bank IDs cannot imply a confirmed missing bank transfer',async()=>{
 const marketplace={filename:'registry.csv',fileType:'csv',csv:'ID;Amount\nOK;10\nREVIEW;50'};
 const bank={filename:'bank.csv',fileType:'csv',csv:'ID;Amount\nOK;10\n;50'};
 const payload={marketplace,bank,marketplaceMapping:{id:'ID',amount:'Amount'},bankMapping:{id:'ID',amount:'Amount'},currency:'RUB'};
 const r=await call(`/api/payouts/compare?orgId=${org1}`,{method:'POST',body:JSON.stringify(payload)},cookie1);
 assert.equal(r.status,200);
 assert.equal(r.body.summary.matched,1);
 assert.equal(r.body.summary.marketplaceOnly,0);
 assert.equal(r.body.summary.ambiguous,1);
 assert.equal(r.body.summary.unassignedIdRows.bank,1);
 assert.equal(r.body.results.find(x=>x.id==='REVIEW').status,'ambiguous');
});


