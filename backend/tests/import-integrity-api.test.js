import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temp=await mkdtemp(path.join(os.tmpdir(),'sellerguard-import-integrity-'));
process.env.DB_PATH=path.join(temp,'integrity.sqlite');
process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(temp,{recursive:true,force:true})});
const call=async(route,options={},cookie='')=>{
 const res=await fetch(base+route,{redirect:'manual',...options,headers:{...(cookie?{cookie}:{}),...(options.body?{'content-type':'application/json'}:{}),...options.headers}});
 const type=res.headers.get('content-type')||'';return {status:res.status,headers:res.headers,body:type.includes('application/json')?await res.json():await res.text()};
};
let org,cookie;
test('prepare tenant for independent integrity checks',async()=>{
 let r=await call('/api/auth/register',{method:'POST',body:JSON.stringify({email:'integrity@example.org',password:'P@ssw0rd_test_only_2026'})});assert.equal(r.status,201);
 r=await call('/api/auth/login',{method:'POST',body:JSON.stringify({email:'integrity@example.org',password:'P@ssw0rd_test_only_2026'})});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];
 r=await call('/api/organizations',{method:'POST',body:JSON.stringify({name:'Тестовая организация',country:'RU'})},cookie);assert.equal(r.status,201);org=r.body.id;
});
test('preview identifies legacy CP1251, lets user choose encoding, rejects invalid UTF-8',async()=>{
 const route=`/api/upload/preview?orgId=${org}`;
 const bytes=Buffer.from([0xcf,0xf0,0xe8,0xe2,0xe5,0xf2,0x3b,0xd1,0xf3,0xec,0xec,0xe0,0x0a,0x41,0x3b,0x31,0x30]);
 const payload={filename:'legacy.csv',fileType:'csv',content_base64:bytes.toString('base64'),platform:'wb'};
 let r=await call(route,{method:'POST',body:JSON.stringify(payload)},cookie);
 assert.equal(r.status,200);assert.equal(r.body.encodingUsed,'windows-1251');assert.equal(r.body.legacyUnconfirmed,true);assert.equal(r.body.headers[0],'Привет');assert.match(r.body.encodingWarning,/Windows-1251/);
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,encoding:'utf-8'})},cookie);
 assert.equal(r.status,400);assert.match(r.body.error,/кодировк|последовательност/);
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,encoding:'windows-1251'})},cookie);assert.equal(r.status,200);assert.equal(r.body.legacyUnconfirmed,false);
 r=await call(route,{method:'POST',body:JSON.stringify({...payload,encoding:'garbage'})},cookie);assert.equal(r.status,400);
});
test('NUL in CSV cannot silently change the transfer identifier',async()=>{
 const r=await call(`/api/upload/preview?orgId=${org}`,{method:'POST',body:JSON.stringify({filename:'nul.csv',fileType:'csv',csv:'ID;Сумма\nA\u0000B;10',platform:'wb'})},cookie);
 assert.equal(r.status,400);assert.match(r.body.error,/NUL|управляющие символы/);
});
test('server ledger refuses BYN-labelled money inside RUB file without a currency column',async()=>{
 const r=await call(`/api/reports?orgId=${org}`,{method:'POST',body:JSON.stringify({filename:'mixed-amount-currencies.csv',fileType:'csv',platform:'ozon',currency:'RUB',mode:'ledger',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт'},csv:'ID;Ожидалось;Факт\nTEST1;100 RUB;90 RUB\nTEST2;500 BYN;480 BYN'})},cookie);
 assert.equal(r.status,201);assert.equal(r.body.summary.rows,1);assert.equal(r.body.summary.difference,10);assert.equal(r.body.summary.skipped,1);assert.match(r.body.issues[0].reason,/BYN/);
});
test('bank payout API excludes opposite-currency amounts and reports ambiguous result',async()=>{
 const payload={marketplace:{filename:'market.csv',fileType:'csv',csv:'ID;Сумма\nREF;100 RUB\nOK;10 RUB'},bank:{filename:'bank.csv',fileType:'csv',csv:'ID;Сумма\nREF;100 BYN\nOK;10 RUB'},marketplaceMapping:{id:'ID',amount:'Сумма'},bankMapping:{id:'ID',amount:'Сумма'},currency:'RUB'};
 const r=await call(`/api/payouts/compare?orgId=${org}`,{method:'POST',body:JSON.stringify(payload)},cookie);
 assert.equal(r.status,200);assert.equal(r.body.summary.matched,1);assert.equal(r.body.summary.ambiguous,1);assert.equal(r.body.summary.marketplaceMatched,10);
 assert.equal(r.body.results.find(x=>x.id==='REF').difference,null);
});

test('automatic legacy encoding must be confirmed before saving or comparing',async()=>{
 const cp=Buffer.from([0xcf,0xf0,0xe8,0xe2,0xe5,0xf2,0x3b,0xd1,0xf3,0xec,0xec,0xe0,0x0a,0x41,0x3b,0x31,0x30]);
 const file={filename:'legacy.csv',fileType:'csv',content_base64:cp.toString('base64')};
 let r=await call(`/api/reports?orgId=${org}`,{method:'POST',body:JSON.stringify({...file,platform:'wb',currency:'RUB',mode:'marketplace',mapping:{gross:'Сумма'}})},cookie);
 assert.equal(r.status,422);assert.match(r.body.error,/Windows-1251/);
 const payout={marketplace:{...file},bank:{filename:'bank.csv',fileType:'csv',csv:'Привет;Сумма\nA;10'},marketplaceMapping:{id:'Привет',amount:'Сумма'},bankMapping:{id:'Привет',amount:'Сумма'},currency:'RUB'};
 r=await call(`/api/payouts/compare?orgId=${org}`,{method:'POST',body:JSON.stringify(payout)},cookie);
 assert.equal(r.status,422);
 r=await call(`/api/payouts/compare?orgId=${org}`,{method:'POST',body:JSON.stringify({...payout,marketplace:{...file,encoding:'windows-1251'}})},cookie);
 assert.equal(r.status,200);assert.equal(r.body.summary.matched,1);
});
