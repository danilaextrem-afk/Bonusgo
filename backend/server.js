import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createBillingRepository,activeEntitlement} from './storage/billing.mjs';
import {createBillingService} from './src/billing-service.js';
import {createPlategaAdapter} from './src/platega.js';
import {openSqliteStorage} from './storage/sqlite.mjs';
import {createSqliteRepository} from './storage/sqlite-repository.mjs';
import {selectStorageProvider} from './storage/contract.mjs';
import {reconcileTable, guessColumns, presets, csvReport, reportHeaders, reportRows} from './src/reconcile.js';
import {parseCSV,decodeCSVWithMeta} from './src/engine.js';
import {parseXLSX,exportXLSX} from './src/xlsx.js';
import {seoHTML,indexedPaths} from './src/seo.js';
import {legalHTML} from './src/legal.js';
import {comparePayoutTables,payoutCSV,payoutHeaders,payoutRows} from './src/payouts.js';
import {inspectSource,reportQuality} from './src/report-profile.js';
import {downloadHeaders} from './src/download-headers.js';

const root=path.dirname(fileURLToPath(import.meta.url));
// Fail closed until the full YDB adapter is implemented and validated.
selectStorageProvider(process.env);
const db=await openSqliteStorage(process.env.DB_PATH||path.join(root,'data','sellerguard.sqlite'));
const repository=createSqliteRepository(db,{trials:process.env.NODE_ENV!=='test'||process.env.SELLERGUARD_TRIAL_ENABLED==='1'});
const billingRepository=createBillingRepository(db);
const billing=createBillingService(billingRepository,createPlategaAdapter());
const PORT=Number(process.env.PORT??3000);
const PUBLIC_URL=(process.env.PUBLIC_URL||`http://localhost:${PORT}`).replace(/\/$/,'');
// Safe public launch mode: only synthetic demo and editorial pages; NO registration, uploads or private data.
// Fail closed on production: publicly display synthetic data until an explicit private-beta opt-in.
const SHOWCASE_ONLY=process.env.SHOWCASE_ONLY==='1'||(process.env.NODE_ENV==='production'&&process.env.ENABLE_PRIVATE_BETA!=='1');
const APP_VERSION=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8','.xml':'application/xml; charset=utf-8'};
const send=(res,status,data,headers={})=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff',...headers});res.end(JSON.stringify(data));};
const err=(status,message)=>Object.assign(new Error(message),{status});
function cookies(req){const out={};for(const pair of String(req.headers.cookie||'').split(';')){const n=pair.indexOf('=');if(n>0)out[pair.slice(0,n).trim()]=pair.slice(n+1).trim();}return out;}
const clearedSessionCookie=()=>`sg_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV==='production'?'; Secure':''}`;
const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
function authUser(req){const token=cookies(req).sg_session;if(!token||!(/^[0-9a-f]{64}$/.test(token)))return null;return repository.authenticatedSession(hash(token));}
const ownedOrg=(u,id)=>repository.organization(u.id,id);
const passwordHash=(password,salt=crypto.randomBytes(16).toString('hex'))=>salt+':'+crypto.scryptSync(password,salt,64).toString('hex');
function passwordMatches(password,stored){try{const [salt,hex]=String(stored).split(':');if(!/^[0-9a-f]{32}$/.test(salt)||!/^[0-9a-f]{128}$/.test(hex))return false;return crypto.timingSafeEqual(Buffer.from(hex,'hex'),crypto.scryptSync(password,salt,64));}catch{return false;}}
async function readJSON(req,maxBytes=9_000_000){
 const mediaType=String(req.headers['content-type']||'').split(';',1)[0].trim().toLowerCase();
 if(mediaType!=='application/json')throw err(415,'Требуется Content-Type: application/json');
 const chunks=[];let total=0;
 for await(const chunk of req){total+=chunk.length;if(total>maxBytes)throw err(413,'Лимит тела запроса 9 МБ');chunks.push(chunk);}
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(Buffer.concat(chunks));}
 catch{throw err(400,'Некорректная кодировка JSON: требуется UTF-8');}
 try{const value=JSON.parse(text);if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}
 catch{throw err(400,'Ожидается JSON-объект');}
}
const rate=new Map();
function checkRate(req,res,group='general'){
 const limit=group==='auth'?12:group==='upload'?25:180,now=Date.now();const key=`${req.socket.remoteAddress||'unknown'}:${group}`,x=rate.get(key)||{hits:0,reset:now+60_000};if(now>x.reset){x.hits=0;x.reset=now+60_000;}x.hits++;rate.set(key,x);
 if(rate.size>5000)for(const [k,v] of rate)if(v.reset<now)rate.delete(k);
 if(x.hits>limit){send(res,429,{error:'Слишком много запросов. Попробуйте позже.'},{'retry-after':String(Math.ceil((x.reset-now)/1000))});return false;}return true;
}
function parseUpload(b,{maxBytes=5_000_000}={}){
 const filename=path.basename(String(b.filename||'report.csv')).slice(0,120);let bytes;
 if(typeof b.content_base64==='string'){
  const encoded=b.content_base64;if(encoded.length>7_200_000||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw err(400,'Неверный формат файла');
  bytes=Buffer.from(encoded,'base64');if(bytes.length>maxBytes)throw err(413,`Файл больше ${Math.round(maxBytes/100000)/10} МБ`);
 }else if(typeof b.csv==='string'){
  bytes=Buffer.from(b.csv,'utf8');if(bytes.length>maxBytes)throw err(413,`Файл больше ${Math.round(maxBytes/100000)/10} МБ`);
 }else throw err(400,'Загрузите CSV или XLSX');
 const ext=String(b.fileType||path.extname(filename).slice(1)).toLowerCase();
 let parsed,sheets=[],encodingUsed=null,encodingWarning=null;
 if(ext==='xlsx'){
  if(!bytes.subarray(0,2).equals(Buffer.from([0x50,0x4b])))throw err(400,'Файл XLSX не является ZIP-контейнером');
  let all;try{all=parseXLSX(bytes)}catch(e){throw err(400,'Не удалось прочитать XLSX: '+e.message)}sheets=all.map((x,i)=>({index:i,name:x.sheet,rows:x.rows.length}));const sheetIndex=b.sheetIndex===undefined?0:Number(b.sheetIndex);
  if(!Number.isInteger(sheetIndex)||sheetIndex<0||sheetIndex>=all.length)throw err(400,'Лист Excel не найден');
  parsed=all[sheetIndex];
 }else if(ext==='csv'){
  try{const decoded=decodeCSVWithMeta(bytes,{encoding:b.encoding||'auto'});encodingUsed=decoded.encoding;encodingWarning=decoded.warning;parsed=parseCSV(decoded.text)}catch(e){throw err(400,'Не удалось прочитать CSV: '+e.message)}sheets=[{index:0,name:'CSV',rows:parsed.rows.length}];
 }else throw err(400,'Поддерживаются только CSV и XLSX');
 return {parsed,sheets,sheetIndex:b.sheetIndex===undefined?0:Number(b.sheetIndex),filename,fileType:ext,sourceHash:hash(bytes),encodingUsed,encodingWarning,legacyUnconfirmed:encodingUsed==='windows-1251'&&b.encoding!=='windows-1251'};
}
function assertOrigin(req){
 if(!['POST','PATCH','PUT','DELETE'].includes(req.method))return;
 // The Host header is supplied by the client and must never authorize a cross-origin request.
 const origin=req.headers.origin;
 const expected=new URL(PUBLIC_URL).origin;
 if(origin){
  const devLocal=process.env.NODE_ENV!=='production'&&/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
  if(origin!==expected&&!devLocal)throw err(403,'Недопустимый источник запроса');
 }else if(process.env.NODE_ENV==='production'&&req.headers.cookie){
  throw err(403,'Для изменения данных требуется Origin');
 }
 if(req.headers['sec-fetch-site']==='cross-site')throw err(403,'Межсайтовый запрос запрещён');
}
function reportJSON(r,full=false,userId=null){const base={id:r.id,platform:r.platform,filename:r.filename,mode:r.mode||'marketplace',currency:r.currency||'RUB',summary:JSON.parse(r.summary),created:r.created,quality:JSON.parse(r.quality||'{}')};if(full)return {...base,entries:JSON.parse(r.entries),issues:JSON.parse(r.issues),warnings:JSON.parse(r.warnings||'[]'),mapping:JSON.parse(r.mapping||'{}'),reviews:repository.reviews(userId,r.org_id,r.id)};return base;}

// Explicit API method policy: reject unsupported verbs before authentication or body parsing.
function apiAllowedMethods(route){
 const exact={
  '/api/demo/operations':['GET'],'/api/demo/payouts':['GET'],'/api/demo/grouped':['GET'],
  '/api/presets':['GET'],'/api/auth/register':['POST'],'/api/auth/login':['POST'],
  '/api/auth/logout':['POST'],'/api/me':['GET'],'/api/security/sessions':['GET'],
  '/api/security/revoke-other-sessions':['POST'],'/api/security/change-password':['POST'],
  '/api/account/export':['GET'],'/api/account/delete':['POST'],
  '/api/organizations':['POST'],'/api/payouts/compare':['POST'],
  '/api/reports':['GET','POST'],'/api/upload/preview':['POST'],
  '/api/billing':['GET'],'/api/billing/checkout':['POST'],'/api/billing/refresh':['POST'],'/api/billing/platega/callback':['POST']
 };
 if(Object.hasOwn(exact,route))return exact[route];
 const match=route.match(/^\/api\/reports\/([a-f0-9-]+)(?:\/(export|evidence|reviews|reviews\/history))?$/);
 if(!match)return null;
 if(!match[2])return ['GET','DELETE'];
 if(match[2]==='reviews')return ['PATCH'];
 return ['GET'];
}

const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');const route=url.pathname;
 res.setHeader('x-frame-options','DENY');res.setHeader('referrer-policy','strict-origin-when-cross-origin');res.setHeader('x-content-type-options','nosniff');res.setHeader('permissions-policy','camera=(), microphone=(), geolocation=()');res.setHeader('content-security-policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
 if(process.env.NODE_ENV==='production')res.setHeader('strict-transport-security','max-age=31536000; includeSubDomains');
 // All API responses, including exports, errors, and redirects, are private by default.
 if(route.startsWith('/api/')||route==='/app'||route==='/privacy'||route==='/terms'){
  res.setHeader('cache-control','private, no-store, no-cache, max-age=0, must-revalidate');
  res.setHeader('pragma','no-cache');
  res.setHeader('expires','0');
  res.setHeader('vary','Cookie');
  res.setHeader('x-robots-tag','noindex, nofollow');
 }
 if(!checkRate(req,res))return;
 if(route==='/health'){send(res,200,{ok:true,version:APP_VERSION,mode:SHOWCASE_ONLY?'showcase':'local-beta'});return;}
 if(route==='/robots.txt'){res.writeHead(200,{'content-type':contentTypes['.txt']});res.end('User-agent: *\nDisallow: /app\nDisallow: /api/\nSitemap: '+PUBLIC_URL+'/sitemap.xml\n');return;}
 if(route==='/sitemap.xml'){const urls=indexedPaths.map(p=>`<url><loc>${PUBLIC_URL.replace(/&/g,'&amp;')}${p}</loc></url>`).join('');res.writeHead(200,{'content-type':contentTypes['.xml']});res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);return;}
 if(route.startsWith('/api/')){
  const allowed=apiAllowedMethods(route);
  if(!allowed)throw err(404,'Неизвестный API');
  if(allowed&&!allowed.includes(req.method))throw Object.assign(err(405,'Метод не поддерживается'),{allow:allowed.join(', ')});
  if(route==='/api/billing/platega/callback'){
   const headers=new Headers(req.headers);
   const body=await readJSON(req,16384);
   await billing.callback(headers,body.id);send(res,200,{ok:true});return;
  }
  assertOrigin(req);
  // Public read-only experience uses only bundled synthetic fixtures.
  // The very same accounting engine powers authenticated analysis.
  if(req.method==='GET'&&['/api/demo/operations','/api/demo/payouts','/api/demo/grouped'].includes(route)){
   res.setHeader('x-demo-data','synthetic');
   if(route==='/api/demo/operations'){
    const text=await readFile(path.join(root,'public','demo-operations.csv'),'utf8');
    const result=reconcileTable(parseCSV(text),{platform:'wb',mode:'marketplace'});
    send(res,200,{...result,synthetic:true,filename:'demo-operations.csv',currency:'RUB'});return;
   }
   const grouped=route==='/api/demo/grouped';
   const leftFile=grouped?'demo-grouped-marketplace.csv':'demo-payout-marketplace.csv';
   const rightFile=grouped?'demo-grouped-bank.csv':'demo-bank.csv';
   const [l,r]=await Promise.all([readFile(path.join(root,'public',leftFile),'utf8'),readFile(path.join(root,'public',rightFile),'utf8')]);
   const left=parseCSV(l),right=parseCSV(r);
   const result=comparePayoutTables(left,right,{
    marketplaceMapping:grouped?{id:'Группа выплаты',amount:'Сумма'}:{id:'ID перевода',amount:'Сумма к выплате'},
    bankMapping:grouped?{id:'Группа выплаты',amount:'Сумма'}:{id:'ID перевода',amount:'Сумма зачисления'},
    currency:'RUB',matchingMode:grouped?'grouped':'exact',confirmGrouping:grouped
   });
   send(res,200,{...result,synthetic:true,sourceFiles:[leftFile,rightFile]});return;
  }
  if(SHOWCASE_ONLY)throw err(503,'Публичный просмотр работает только с вымышленными данными. Загрузка финансовых документов и регистрация отключены.');
  if(route==='/api/presets'&&req.method==='GET'){send(res,200,presets);return;}
  if(route==='/api/auth/register'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;const b=await readJSON(req);const email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');
   if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>200)throw err(400,'Нужен email и пароль длиной 12–200 символов');
   const id=crypto.randomUUID();try{repository.registerAccount({id,email,passwordHash:passwordHash(password),created:new Date().toISOString()});}catch(e){if(e.code==='ERR_SQLITE_CONSTRAINT_UNIQUE'||e.code==='SQLITE_CONSTRAINT_UNIQUE')throw err(409,'Пользователь уже существует');throw e;}
   send(res,201,{created:true});return;
  }
  if(route==='/api/auth/login'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;const b=await readJSON(req),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');if(!email||email.length>254||password.length>200)throw err(401,'Неверный email или пароль');
   const account=repository.accountByEmail(email);if(!account||!passwordMatches(password,account.pass))throw err(401,'Неверный email или пароль');
   const token=crypto.randomBytes(32).toString('hex');repository.createSession(account.id,hash(token),Date.now()+7*864e5);send(res,200,{email:account.email},{'set-cookie':`sg_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`});return;
  }
  if(route==='/api/auth/logout'&&req.method==='POST'){
   const token=cookies(req).sg_session;if(token&&/^[0-9a-f]{64}$/.test(token))repository.logoutSession(hash(token));send(res,200,{ok:true},{'set-cookie':clearedSessionCookie()});return;
  }
  const user=authUser(req);if(!user)throw err(401,'Требуется авторизация');
  if(route==='/api/me'&&req.method==='GET'){
   const organizations=db.prepare('SELECT * FROM organizations WHERE user_id=? ORDER BY created DESC').all(user.id).map(o=>({...o,...activeEntitlement(db,o.id)}));
   send(res,200,{email:user.email,organizations});return;
  }
  if(route==='/api/billing'&&req.method==='GET'){
   const orgId=url.searchParams.get('orgId');
   if(!ownedOrg(user,orgId))throw err(404,'Организация не найдена');
   send(res,200,{available:billing.ready()&&ownedOrg(user,orgId).country==='RU',entitlement:activeEntitlement(db,orgId),orders:billingRepository.list(user.id,orgId)});return;
  }
  if(route==='/api/billing/checkout'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;
   const body=await readJSON(req,4096);
   send(res,200,await billing.checkout(user.id,body.orgId,body.plan));return;
  }
  if(route==='/api/billing/refresh'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;
   const body=await readJSON(req,4096);
   if(typeof body.id!=='string')throw err(400,'Некорректный заказ');
   send(res,200,await billing.refresh(user.id,body.id));return;
  }
  // Session controls are account-scoped and intentionally independent of organization selection.
  if(route==='/api/security/sessions'&&req.method==='GET'){
   const activeCount=repository.activeSessionCount(user.id);
   send(res,200,{activeCount,note:'Количество действующих сеансов аккаунта. Для смены пароля и завершения других сеансов требуется текущий пароль.'});return;
  }
  if(route==='/api/security/revoke-other-sessions'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;
   const b=await readJSON(req),password=b.password;
   if(typeof password!=='string'||password.length>200)throw err(400,'Укажите текущий пароль');
   const credentials={pass:repository.passwordHashForUser(user.id)};
   if(!credentials||!passwordMatches(password,credentials.pass))throw err(403,'Неверный пароль');
   const currentHash=hash(cookies(req).sg_session);
   const removed=repository.revokeOtherSessions(user.id,currentHash);
   if(removed===null)throw err(401,'Сессия недействительна');send(res,200,{revoked:removed});return;
  }
  if(route==='/api/security/change-password'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;
   const b=await readJSON(req),oldPassword=b.currentPassword,newPassword=b.newPassword;
   if(typeof oldPassword!=='string'||typeof newPassword!=='string'||oldPassword.length>200||newPassword.length<12||newPassword.length>200)throw err(400,'Новый пароль должен содержать 12–200 символов');
   const credentials={pass:repository.passwordHashForUser(user.id)};
   if(!credentials||!passwordMatches(oldPassword,credentials.pass))throw err(403,'Неверный текущий пароль');
   if(newPassword===oldPassword)throw err(400,'Новый пароль должен отличаться от предыдущего');
   const changed=repository.changePassword(user.id,passwordHash(newPassword),hash(cookies(req).sg_session));
   if(!changed)throw err(404,'Аккаунт не найден');
   send(res,200,{changed:true,otherSessionsRevoked:true});return;
  }
  if(route==='/api/account/export'&&req.method==='GET'){
   const organizations=repository.organizations(user.id);
   const reports=repository.accountReports(user.id).map(row=>({...reportJSON(row,true,user.id),organizationId:row.org_id}));
   send(res,200,{format:'sellerguard-data-export-v1',exportedAt:new Date().toISOString(),account:{email:user.email},organizations,reports,billingOrders:organizations.flatMap(o=>billingRepository.list(user.id,o.id).map(({redirect,...order})=>({...order,organizationId:o.id}))),reviewHistory:repository.accountReviewHistory(user.id),auditEvents:repository.accountAuditEvents(user.id)},downloadHeaders('sellerguard-account-export.json'));return;
  }
  if(route==='/api/account/delete'&&req.method==='POST'){
   if(!checkRate(req,res,'auth'))return;
   const b=await readJSON(req);if(b.confirm!=='DELETE_MY_ACCOUNT'||typeof b.password!=='string'||b.password.length>200)throw err(400,'Подтвердите удаление и укажите пароль');
   const stored={pass:repository.passwordHashForUser(user.id)};
   if(!stored||!passwordMatches(b.password,stored.pass))throw err(403,'Неверный пароль');
   if(!repository.deleteAccount(user.id))throw err(404,'Аккаунт не найден');
   send(res,200,{deleted:true,notice:'Данные удалены из активных таблиц; физические копии в WAL, снапшотах и резервных копиях требуют отдельной политики удаления.'},{'set-cookie':clearedSessionCookie()});return;
  }
  if(route==='/api/organizations'&&req.method==='POST'){
   const b=await readJSON(req),name=String(b.name||'').trim(),country=b.country;
   if(name.length<2||name.length>100||!['RU','BY'].includes(country))throw err(400,'Укажите название (2–100 символов) и RU/BY');
   const id=crypto.randomUUID();
   const result=repository.createOrganization(user.id,{id,name,country,created:new Date().toISOString()});
   if(result.status==='quota')throw err(403,'Лимит FREE: одна организация');
   send(res,201,{id,name,country,tier:result.tier||'FREE',...(result.trialExpiresAt?{trialExpiresAt:result.trialExpiresAt}:{})});return;
  }
  const orgId=url.searchParams.get('orgId'),org=orgId&&ownedOrg(user,orgId);if(!org)throw err(403,'Организация недоступна');
  if(route==='/api/payouts/compare'&&req.method==='POST'){
   if(!checkRate(req,res,'upload'))return;
   const b=await readJSON(req);
   if(!b.marketplace||!b.bank||typeof b.marketplace!=='object'||typeof b.bank!=='object')throw err(400,'Нужны два файла: реестр выплат и банковская выписка');
   // The input is processed in memory and not written to the database.
   const a=parseUpload(b.marketplace,{maxBytes:2_400_000}),c=parseUpload(b.bank,{maxBytes:2_400_000});
   if(a.legacyUnconfirmed||c.legacyUnconfirmed)throw err(422,'Перед сверкой подтвердите Windows-1251 в настройках кодировки соответствующего CSV');
   let result;try{result=comparePayoutTables(a.parsed,c.parsed,{marketplaceMapping:b.marketplaceMapping,bankMapping:b.bankMapping,currency:b.currency,matchingMode:b.matchingMode,confirmGrouping:b.confirmGrouping})}catch(e){throw err(400,e.message)}
   if(['csv','xlsx'].includes(b.export)){
    const isExcel=b.export==='xlsx',data=isExcel?exportXLSX(payoutHeaders,payoutRows(result)):payoutCSV(result);
    res.writeHead(200,{'content-type':isExcel?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':contentTypes['.csv'],...downloadHeaders(`sellerguard-payout-check.${b.export}`),});
    res.end(data);return;
   }
   send(res,200,result);return;
  }
  if(route==='/api/reports'&&req.method==='GET'){
   const rows=repository.reports(user.id,org.id);
   send(res,200,rows.map(r=>reportJSON(r)));return;
  }
  if(route==='/api/upload/preview'&&req.method==='POST'){
   if(!checkRate(req,res,'upload'))return;const b=await readJSON(req),{parsed,sheets,fileType,sheetIndex,encodingUsed,encodingWarning,legacyUnconfirmed}=parseUpload(b),platform=['wb','ozon'].includes(b.platform)?b.platform:'wb';
   const profile=inspectSource(parsed,platform);
   send(res,200,{fileType,sheets,sheetIndex,encodingUsed,encodingWarning,legacyUnconfirmed,headers:parsed.headers,sample:parsed.rows.slice(0,5).map(r=>r.cells),rowCount:parsed.rows.length,suggestedMapping:profile.suggestedMapping,profile});return;
  }
  if(route==='/api/reports'&&req.method==='POST'){
   if(!checkRate(req,res,'upload'))return;const b=await readJSON(req);if(!['wb','ozon'].includes(b.platform))throw err(400,'Выберите WB или Ozon');
   if(!['marketplace','ledger'].includes(b.mode||'marketplace'))throw err(400,'Неизвестный режим сверки');
   const {parsed,filename,sourceHash,sheetIndex,legacyUnconfirmed}=parseUpload(b);
   if(legacyUnconfirmed)throw err(422,'Перед сохранением подтвердите кодировку Windows-1251, выбрав её в настройках CSV');
   const mode=b.mode||'marketplace';
   const profile=inspectSource(parsed,b.platform);
   if(mode==='marketplace'&&profile.mismatch)throw err(422,profile.warnings[0]);
   const currency=b.currency;if(!['RUB','BYN'].includes(currency))throw err(400,'Подтвердите валюту файла: RUB или BYN');
   const mapped=b.mapping&&Object.keys(b.mapping).length?b.mapping:undefined;
   const result=reconcileTable(parsed,{platform:b.platform,mode,mapping:mapped,threshold:Number(b.threshold??1),currency});
   const quality=reportQuality(profile,result);
   result.quality=quality;result.profile=profile;
   if(result.entries.length>15000)throw err(413,'Максимум 15 000 корректных строк');
   const fingerprint=hash(JSON.stringify({sourceHash,orgId,mode,currency,sheetIndex,platform:b.platform,mapping:result.mapping,threshold:b.threshold??1}));
   const id=crypto.randomUUID();const created=new Date().toISOString();
   const saved=repository.createReport(user.id,org.id,{id,platform:b.platform,filename,summary:JSON.stringify(result.summary),entries:JSON.stringify(result.entries),issues:JSON.stringify(result.issues),created,mode,warnings:JSON.stringify(result.warnings),mapping:JSON.stringify(result.mapping),fingerprint,currency,source_hash:sourceHash,source_bytes:b.content_base64?Buffer.from(b.content_base64,'base64').length:Buffer.byteLength(b.csv||'', 'utf8'),source_sheet:sheetIndex,quality:JSON.stringify(quality)},created);
   if(saved.status==='duplicate')throw err(409,'Такой отчёт с этими настройками уже сохранён');
   if(saved.status==='quota')throw err(403,'Достигнут лимит отчётов текущего тарифа');
   if(saved.status!=='created')throw err(404,'Организация не найдена');
   send(res,201,{id,...result,filename,currency});return;
  }
  const match=route.match(/^\/api\/reports\/([a-f0-9-]+)(?:\/(export|evidence|reviews|reviews\/history))?$/);
  if(match){const row=repository.report(user.id,org.id,match[1]);if(!row)throw err(404,'Отчёт не найден');
   if(req.method==='GET'&&match[2]==='evidence'){
    const entries=JSON.parse(row.entries),issues=JSON.parse(row.issues),warnings=JSON.parse(row.warnings||'[]');
    const reviewHistory=repository.reviewHistory(user.id,org.id,row.id,null,200);
    const snapshot={report:{id:row.id,organizationId:row.org_id,platform:row.platform,mode:row.mode,currency:row.currency,filename:row.filename,createdAt:row.created,
     originalFileSha256:row.source_hash||null,originalFileBytes:row.source_bytes??null,sheetIndex:row.source_sheet??null,mapping:JSON.parse(row.mapping||'{}'),summary:JSON.parse(row.summary),quality:JSON.parse(row.quality||'{}')},entries,issues,warnings,reviewHistory};
    const snapshotSha256=hash(JSON.stringify(snapshot));
    send(res,200,{format:'sellerguard-analysis-evidence-v1',engineVersion:APP_VERSION,generatedAt:new Date().toISOString(),snapshotSha256,snapshot,
     caveats:['Хеш исходного файла подтверждает идентичность байтов при наличии оригинала, но оригинальные файлы сервис не сохраняет.',
     'Хеш протокола — контрольная сумма, а не цифровая подпись и не доказательство долгов маркетплейса.',
     'Сверка требует подтверждения источников, валют, периодов и договорных условий.']},
     downloadHeaders(`sellerguard-evidence-${row.id.slice(0,8)}.json`));return;
   }
   if(req.method==='GET'&&match[2]==='reviews/history'){
    const line=Number(url.searchParams.get('line'));
    if(!Number.isSafeInteger(line)||line<1)throw err(400,'Укажите номер строки');
    const history=repository.reviewHistory(user.id,org.id,row.id,line);
    send(res,200,history);return;
   }
   if(req.method==='PATCH'&&match[2]==='reviews'){
    const b=await readJSON(req),line=Number(b.line),state=b.state,note=String(b.note??'').trim();
    if(!Number.isSafeInteger(line)||line<1||!['open','investigating','explained','disputed'].includes(state)||note.length>2000)throw err(400,'Некорректная карточка проверки');
    const entries=JSON.parse(row.entries);if(!entries.some(e=>e.line===line))throw err(404,'Строка отчёта не найдена');
    const updated=new Date().toISOString();
    const saved=repository.updateReview(user.id,org.id,row.id,{line,state,note,updated});
    if(!saved)throw err(404,'Строка отчёта не найдена');
    send(res,200,{line,state,note,updated});return;
   }
   if(req.method==='DELETE'&&!match[2]){if(!repository.deleteReport(user.id,org.id,match[1]))throw err(404,'Отчёт не найден');send(res,200,{deleted:true});return;}
   if(req.method==='GET'&&match[2]==='export'){
    const format=url.searchParams.get('format')||'csv',entries=JSON.parse(row.entries),reviews=repository.exportReviews(user.id,org.id,row.id);
    if(!['csv','xlsx'].includes(format))throw err(400,'Поддерживаются CSV и XLSX');
    const body=format==='xlsx'?exportXLSX(reportHeaders,reportRows(entries,reviews)):Buffer.from(csvReport(entries,reviews),'utf8');
    res.writeHead(200,{'content-type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':contentTypes['.csv'],...downloadHeaders(`sellerguard-review.${format}`),});res.end(body);return;
   }
   if(req.method==='GET'&&!match[2]){send(res,200,reportJSON(row,true,user.id));return;}
  }
  throw err(404,'Неизвестный API');
 }
 if(!['GET','HEAD'].includes(req.method))throw err(405,'Метод не поддерживается');
 if(['/privacy','/terms'].includes(route)){
  res.setHeader('x-robots-tag','noindex,nofollow');
  res.writeHead(200,{'content-type':contentTypes['.html'],'cache-control':'private, no-store, no-cache, max-age=0, must-revalidate'});
  if(req.method==='GET')res.end(legalHTML(route));else res.end();return;
 }
 if(route!=='/'&&route!=='/demo'&&indexedPaths.includes(route)){
  const html=seoHTML(route,PUBLIC_URL,SHOWCASE_ONLY);res.writeHead(200,{'content-type':contentTypes['.html'],'cache-control':'public, max-age=300'});if(req.method==='GET')res.end(html);else res.end();return;
 }
 if(route==='/app'){res.setHeader('x-robots-tag','noindex,nofollow');if(SHOWCASE_ONLY){res.writeHead(302,{'location':'/demo','cache-control':'private, no-store, no-cache, max-age=0, must-revalidate'});res.end();return;}}
  const alias=new Map([['/','/index.html'],['/app','/index.html'],['/demo','/demo.html']]);const filepath=path.resolve(root,'public','.'+(alias.get(route)||route));
 if(!filepath.startsWith(path.join(root,'public')+path.sep))throw err(403,'Недоступно');
 if(!/\.(?:html|js|css|svg|png|ico|csv|txt)$/i.test(filepath))throw err(404,'Страница не найдена');
 try{const s=await stat(filepath);if(!s.isFile())throw Error();let content=await readFile(filepath);
  if(route==='/'){
   let html=content.toString('utf8');
   html=html.replace('<link rel="canonical" href="/" />',`<link rel="canonical" href="${PUBLIC_URL}/" />`);
   if(SHOWCASE_ONLY)html=html.replace(/<button([^>]*)id="(?:openAuth|start)"([^>]*)>[\s\S]*?<\/button>/g,'<a class="primary" href="/demo">Открыть демо ↗</a>')
     .replace(/<button([^>]*)data-start([^>]*)>[\s\S]*?<\/button>/g,'<a class="outline" href="/demo">Попробовать демо ↗</a>');
   if(SHOWCASE_ONLY)html=html.replace('</header>','</header><div class="publicBetaBanner" role="status"><strong>Публичный просмотр.</strong> Пока только демонстрационные данные: регистрация, платежи и загрузка реальных отчётов отключены.</div>');
   content=Buffer.from(html,'utf8');
  }
  res.writeHead(200,{'content-type':contentTypes[path.extname(filepath)]||'application/octet-stream','cache-control':filepath.endsWith('.html')?'private, no-store, no-cache, max-age=0, must-revalidate':'public, max-age=3600'});if(req.method==='GET')res.end(content);else res.end();}catch{throw err(404,'Страница не найдена');}
 }catch(e){if(!res.headersSent){const status=e.status||500;if(status===500)console.error('SELLERGUARD internal error:',e);send(res,status,{error:status===500?'Ошибка сервера':String(e.message||'Ошибка')},e.allow?{allow:e.allow}:{});}else res.end();}});
if(process.env.NODE_ENV!=='test')server.listen(PORT,()=>console.log(`SELLERGUARD http://localhost:${server.address().port}`));
export {server,db};
