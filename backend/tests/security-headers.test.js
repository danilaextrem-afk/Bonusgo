import test from 'node:test';
import assert from 'node:assert/strict';
import {headers,validateHeaders,buildHeaderManifest} from '../scripts/security-headers.mjs';
test('security header baseline is explicit',()=>{assert.equal(headers['X-Content-Type-Options'],'nosniff');assert.equal(headers['X-Frame-Options'],'DENY')});
test('CSP must include HTTP-only frame protection',()=>assert.throws(()=>validateHeaders({...headers,'Content-Security-Policy':"connect-src 'none'"}),/frame-ancestors/));
test('CSP rejects unsafe inline script permissions',()=>assert.throws(()=>validateHeaders({...headers,'Content-Security-Policy':"frame-ancestors 'none'; connect-src 'none'; script-src 'unsafe-inline'"}),/Unsafe inline/));
test('safe proxy headers validate',()=>assert.equal(validateHeaders({...headers,'Content-Security-Policy':"frame-ancestors 'none'; connect-src 'none'; script-src 'self'"}),true));
test('offline manifest does not claim deployed proxy headers',async()=>{const m=await buildHeaderManifest();assert.match(m.scope,/not deployed/);assert.match(m.cspDelivery,/per-page/)});
