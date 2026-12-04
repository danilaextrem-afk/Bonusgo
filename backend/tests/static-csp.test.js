import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {withCsp,getCsp,cspPolicy,scriptHashes} from '../scripts/static-csp.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
test('CSP hashes inline script exactly and does not permit unsafe-inline scripts',()=>{
 const html=withCsp('<html><head></head><body><script>window.x=1;</script></body></html>');
 assert.equal(getCsp(html),cspPolicy(html));
 assert.equal(scriptHashes(html).length,1);
 assert.match(getCsp(html),/script-src 'self' 'sha256-/);
 assert.doesNotMatch(getCsp(html),/script-src[^;]*'unsafe-inline'/);
});
test('CSP disables remote connections, frames, forms and objects',()=>{
 const policy=getCsp(withCsp('<head></head>'));
 for(const item of ["connect-src 'none'","frame-src 'none'","form-action 'none'","object-src 'none'"])assert.ok(policy.includes(item));
});
test('CSP refuses duplicate policy and missing head',()=>{
 assert.throws(()=>withCsp('no head'),/head required/);
 assert.throws(()=>withCsp(withCsp('<head></head>')),/Duplicate CSP/);
});
test('all generated HTML pages have correct CSP script hashes',async()=>{
 const {readdir}=await import('node:fs/promises');
 async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){
  const p=path.join(dir,e.name);
  if(e.isDirectory())await walk(p);
  else if(p.endsWith('.html')){
   const html=await readFile(p,'utf8');
   assert.ok(getCsp(html),p);
   assert.equal(getCsp(html),cspPolicy(html),p);
  }
 }}
 await walk(path.join(root,'static-showcase'));
});
