import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveStaticPath} from '../scripts/smoke-static-http.mjs';

const cases = [
 ['/', '/index.html'],
 ['/ru/', '/ru/index.html'],
 ['/pricing/', '/pricing/index.html'],
 ['/assets/app.css', '/assets/app.css'],
 ['/a/%2e%2e/secret', null],
 ['/%2e%2e/secret', null],
 ['/a/%5csecret', null],
 ['/a/%00secret', null],
 ['/a/%ZZ', null],
];
for (const [input, expected] of cases) {
 test(`static browser server path ${JSON.stringify(input)}`, () => {
  assert.equal(resolveStaticPath(input), expected);
 });
}
test('browser smoke reuses hardened static path resolver', async () => {
 const script = await readFile(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
 assert.match(script, /import \{resolveStaticPath\} from '\.\/smoke-static-http\.mjs'/);
 assert.match(script, /resolveStaticPath\(new URL\(req\.url/);
 assert.match(script, /path\.join\(dist,p\.slice\(1\)\)/);
});
