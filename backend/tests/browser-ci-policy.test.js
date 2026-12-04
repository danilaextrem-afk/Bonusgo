import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const workflow=readFileSync(new URL('../../.github/workflows/sellerguard-browser-smoke.yml',import.meta.url),'utf8');
test('browser CI runs on pull requests and has read-only permissions',()=>{
 assert.match(workflow,/pull_request:/);
 assert.match(workflow,/permissions:\s*\n\s*contents: read/);
});
test('browser CI does not mask Chromium installation failures',()=>{
 assert.match(workflow,/apt-get install -y chromium/);
 assert.doesNotMatch(workflow,/chromium-browser \|\|/);
 assert.match(workflow,/test -x "\$CHROMIUM_BIN"/);
});
test('browser CI enforces a hard timeout and preserves failure logs',()=>{
 assert.match(workflow,/timeout --signal=TERM --kill-after=10s 180s/);
 assert.match(workflow,/set -o pipefail/);
 assert.match(workflow,/if: failure\(\)/);
 assert.match(workflow,/browser-e2e\.log/);
});
