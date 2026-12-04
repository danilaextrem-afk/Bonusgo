import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir=await mkdtemp(path.join(os.tmpdir(),'sg-identity-api-'));
process.env.DB_PATH=path.join(dir,'id.sqlite');
process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
const call=async(route,body,cookie)=>{
 const response=await fetch(url+route,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{} )},body:JSON.stringify(body)});
 return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
};
const creds={email:'strict-id@example.test',password:'test password 2026! long'};
const registered=await call('/api/auth/register',creds);
assert.equal(registered.status,201);
const logged=await call('/api/auth/login',creds);
assert.equal(logged.status,200);
const cookie=logged.cookie;
const org=await call('/api/organizations',{name:'Изолированный тест',country:'RU'},cookie);
assert.equal(org.status,201);
const route=`/api/payouts/compare?orgId=${org.body.id}`;
const payload=(left,right,opts={})=>({
 marketplace:{filename:'registry.csv',fileType:'csv',csv:'ID;Amount\n'+left},
 bank:{filename:'bank.csv',fileType:'csv',csv:'ID;Amount\n'+right},
 marketplaceMapping:{id:'ID',amount:'Amount'},bankMapping:{id:'ID',amount:'Amount'},
 currency:'RUB',...opts
});

test('API matching preserves original transfer ID spelling and never joins visually similar identifiers',async()=>{
 const response=await call(route,payload('PAY-aa;100\nOK;25','PAY-AA;100\nOK;25'),cookie);
 assert.equal(response.status,200);
 const {summary,results,idMatching}=response.body;
 assert.equal(idMatching,'exact-codepoint-case-sensitive');
 assert.equal(summary.matched,1);
 assert.equal(summary.ambiguous,2);
 assert.equal(summary.similarIdWarnings,2);
 assert.equal(summary.marketplaceMatched,25);
 assert.equal(summary.bankMatched,25);
 assert.ok(results.filter(r=>r.status==='ambiguous').every(r=>r.difference===null));
});

test('API group matching rejects case-folded references, including otherwise matching partial amounts',async()=>{
 const response=await call(route,payload('batch-A;60\nbatch-a;40\nOK;12','batch-A;100\nOK;12',{matchingMode:'grouped',confirmGrouping:true}),cookie);
 assert.equal(response.status,200);
 assert.equal(response.body.summary.matched,1);
 assert.equal(response.body.summary.ambiguous,2);
 assert.equal(response.body.summary.marketplaceMatched,12);
});
