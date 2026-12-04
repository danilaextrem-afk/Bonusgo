import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-private-page-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true})});
function privateHeaders(r){assert.match(r.headers.get('cache-control')||'',/no-store/);assert.match(r.headers.get('cache-control')||'',/private/);assert.equal(r.headers.get('vary'),'Cookie');assert.match(r.headers.get('x-robots-tag')||'',/noindex/)}
test('app route never cacheable even when redirected',async()=>{const r=await fetch(base+'/app',{redirect:'manual'});privateHeaders(r);assert.ok([200,302].includes(r.status));});
test('legal pages never cacheable',async()=>{for(const route of ['/privacy','/terms']){const r=await fetch(base+route);assert.equal(r.status,200);privateHeaders(r);}});
test('private API errors retain no-store headers',async()=>{const r=await fetch(base+'/api/account/export');assert.ok(r.status>=400);privateHeaders(r);});
