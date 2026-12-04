import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
test('browser E2E requires bounded Chromium preflight before route assertions',async()=>{
 const source=await readFile(path.join(root,'scripts/browser-e2e.mjs'),'utf8');
 assert.match(source,/Chromium preflight failed/);
 assert.match(source,/about:blank/);
 assert.match(source,/SELLERGUARD_BROWSER_TIMEOUT_MS/);
 assert.match(source,/browserTimeout<1000\|\|browserTimeout>120000/);
 assert.ok(source.indexOf('Chromium preflight failed')<source.indexOf('for(const route of routes)'));
});
