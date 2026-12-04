import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const workflow = await readFile(new URL('../../.github/workflows/sellerguard-browser-smoke.yml', import.meta.url), 'utf8');
test('browser smoke runs on push and PR with read-only permissions', () => {
 assert.match(workflow, /push:/);
 assert.match(workflow, /pull_request:/);
 assert.match(workflow, /contents: read/);
 assert.doesNotMatch(workflow, /secrets\.|pull_request_target|continue-on-error:/);
});
test('browser job builds, audits and executes actual Chromium smoke', () => {
 for(const command of ['npm test','npm run prepare:yandex','npm run audit:accessibility','npm run smoke:http','npm run e2e:browser']) assert.ok(workflow.includes(command),command);
 assert.match(workflow,/timeout-minutes:/);
});
