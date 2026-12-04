import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStaticPath,listPages,runSmoke} from '../scripts/smoke-static-http.mjs';
test('static HTTP server rejects traversal and malformed encoding',()=>{assert.equal(resolveStaticPath('/%2e%2e/secret'),null);assert.equal(resolveStaticPath('/%ZZ'),null);assert.equal(resolveStaticPath('/foo%5cbar'),null);});
test('static HTTP resolver maps clean directories to index',()=>{assert.equal(resolveStaticPath('/demo/'),'/demo/index.html');assert.equal(resolveStaticPath('/'),'/index.html');});
test('all exported pages respond over local HTTP with CSP, noindex and working assets',async()=>{const result=await runSmoke();assert.equal(result.ok,true);assert.equal(result.pages,12);assert.ok(result.resourceRequests>0);});
test('page inventory includes home and demo',async()=>{const pages=await listPages();assert.ok(pages.includes('/'));assert.ok(pages.includes('/demo/'));});
