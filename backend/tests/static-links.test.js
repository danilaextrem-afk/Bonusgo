import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {auditStaticLinks} from '../scripts/audit-static-links.mjs';
async function withSite(fn){const dir=await mkdtemp(path.join(os.tmpdir(),'sg-links-'));try{await mkdir(path.join(dir,'demo'));await writeFile(path.join(dir,'index.html'),'<a href="demo/">Демо</a>');await writeFile(path.join(dir,'demo','index.html'),'<a href="../#features">Главная</a>');await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('all static site internal routes and assets resolve',async()=>assert.equal((await auditStaticLinks()).ok,true));
test('bucket-prefix deployment supports relative page links',async()=>withSite(async dir=>assert.deepEqual((await auditStaticLinks(dir)).issues,[])));
test('missing asset is caught before publication',async()=>withSite(async dir=>{await writeFile(path.join(dir,'index.html'),'<script src="absent.js"></script>');const r=await auditStaticLinks(dir);assert.equal(r.ok,false);assert.match(r.issues.join(' '),/missing target/)}));
test('root absolute paths are refused because bucket endpoint has a prefix',async()=>withSite(async dir=>{await writeFile(path.join(dir,'index.html'),'<a href="/demo/">bad</a>');const r=await auditStaticLinks(dir);assert.equal(r.ok,false);assert.match(r.issues.join(' '),/root-absolute/)}));
test('escaping outside bucket prefix is refused',async()=>withSite(async dir=>{await writeFile(path.join(dir,'index.html'),'<a href="../../escape">bad</a>');const r=await auditStaticLinks(dir);assert.equal(r.ok,false);assert.match(r.issues.join(' '),/escaping deployment root/)}));

for(const [label,url,expected] of [
 ['script execution','javascript:alert(1)',/unsafe URL scheme/],
 ['embedded data','data:text/html,evil',/unsafe URL scheme/],
 ['protocol-relative remote','//evil.example/track.js',/protocol-relative/],
 ['backslash remote','\\evil.example\\track.js',/backslash/],
 ['unsupported custom scheme','custom:payload',/unsupported URL scheme/],
])test(`public link audit rejects ${label}`,async()=>withSite(async dir=>{
 await writeFile(path.join(dir,'index.html'),`<a href="${url}">bad</a>`);
 const report=await auditStaticLinks(dir);
 assert.equal(report.ok,false);
 assert.match(report.issues.join(' '),expected);
}));

for(const [label,markup,expected] of [
 ['unquoted missing resource','<img src=missing.png>',/missing target/],
 ['unquoted scriptable URL','<a href=javascript:alert(1)>bad</a>',/unsafe URL scheme/],
 ['entity-encoded scriptable URL','<a href="&#x6a;avascript:alert(1)">bad</a>',/unsafe URL scheme/],
 ['entity-encoded root path','<a href="&#47;demo/">bad</a>',/root-absolute/],
 ['unquoted valid relative URL','<a href=demo/>ok</a>',null],
])test(`link audit handles ${label}`,async()=>withSite(async dir=>{
 await writeFile(path.join(dir,'index.html'),markup);
 const report=await auditStaticLinks(dir);
 if(expected){assert.equal(report.ok,false);assert.match(report.issues.join(' '),expected);}
 else assert.equal(report.ok,true);
}));
