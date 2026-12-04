import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {auditStatic} from '../scripts/verify-yandex-static.mjs';
async function fixture(fn){const dir=await mkdtemp(path.join(os.tmpdir(),'sg-yc-'));try{await mkdir(path.join(dir,'demo'));for(const f of ['index.html','demo/index.html','404.html'])await writeFile(path.join(dir,f),'<html>demo</html>');await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nDisallow: /\n');await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('Yandex static preview allows only safe static files',async()=>fixture(async dir=>assert.equal((await auditStatic(dir)).ok,true)));
test('Yandex static preview rejects secret material',async()=>fixture(async dir=>{await writeFile(path.join(dir,'oops.js'),'const x="-----BEGIN PRIVATE KEY-----"');assert.equal((await auditStatic(dir)).ok,false)}));
test('Yandex static preview rejects accidental backend export',async()=>fixture(async dir=>{await writeFile(path.join(dir,'server.js'),'console.log(1)');assert.equal((await auditStatic(dir)).ok,false)}));
test('Yandex static preview requires robots noindex',async()=>fixture(async dir=>{await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nAllow: /\n');assert.equal((await auditStatic(dir)).ok,false)}));

test('Yandex static preview blocks accidentally exposed YDB database identifiers',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'metadata.txt'),'grpcs://ydb.serverless.yandexcloud.net:2135/?database=/ru-central1/b1gfoobar1234/etnfoobar1234');
 assert.equal((await auditStatic(dir)).ok,false);
}));

test('Yandex public bundle rejects malformed UTF-8 even in allowed extensions',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'binary.js'),Buffer.from([0x63,0x6f,0x6e,0x73,0x74,0x20,0xff]));
 const report=await auditStatic(dir);
 assert.equal(report.ok,false);
 assert.ok(report.issues.some(x=>x.includes('Invalid UTF-8')));
}));
test('Yandex public bundle rejects NUL and other binary controls',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'payload.txt'),'visible\0hidden');
 const report=await auditStatic(dir);
 assert.equal(report.ok,false);
 assert.ok(report.issues.some(x=>x.includes('Control characters')));
}));
test('Yandex public bundle allows valid UTF-8 Cyrillic content',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'readme.txt'),'Проверка публичной витрины SELLERGUARD');
 assert.equal((await auditStatic(dir)).ok,true);
}));

test('Yandex bundle rejects hidden files even with allowed extension',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'.secrets.js'),'nothing sensitive');
 assert.ok((await auditStatic(dir)).issues.some(x=>x.includes('Hidden path forbidden')));
}));
test('Yandex bundle rejects hidden directories',async()=>fixture(async dir=>{
 await mkdir(path.join(dir,'.backup'));
 await writeFile(path.join(dir,'.backup','index.html'),'old');
 assert.ok((await auditStatic(dir)).issues.some(x=>x.includes('Hidden path forbidden')));
}));
test('Yandex bundle rejects case-insensitive collisions',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'Logo.svg'),'<svg/>');
 await writeFile(path.join(dir,'logo.svg'),'<svg/>');
 assert.ok((await auditStatic(dir)).issues.some(x=>x.includes('Case-insensitive path collision')));
}));
