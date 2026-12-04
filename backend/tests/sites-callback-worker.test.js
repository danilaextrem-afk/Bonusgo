import assert from 'node:assert/strict';
import test from 'node:test';
import { CALLBACK_PATH, createCallbackHandler } from '../integrations/sites-callback/worker.mjs';

const env = { SELLERGUARD_CALLBACK_RELAY: 'true' };
const body = '{\n  "status": "CONFIRMED", "payload": "пример"\n}';
const request = () => new Request('https://sellerguard-review.cubicdotterel32.chatgpt.site' + CALLBACK_PATH, {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8', 'x-merchantid': 'fixture-merchant', 'x-secret': 'fixture-secret' },
  body,
});
test('cash-disabled draft returns 503 without reaching any upstream', async () => {
  const calls = [];
  const handle = createCallbackHandler((...args) => { calls.push(args); });
  assert.equal((await handle(request(), {})).status, 503);
  assert.deepEqual(calls, []);
});
test('relays one exact callback body and required headers to the fixed backend', async () => {
  const calls = [];
  const handle = createCallbackHandler((...args) => {
    calls.push(args);
    return new Response('provider detail', { status: 200 });
  });
  const result = await handle(request(), env);
  assert.equal(result.status, 200);
  assert.equal(await result.text(), '');
  assert.equal(calls.length, 1);
  const [[url, options]] = calls;
  assert.equal(url, 'https://sellerguard-p7ud.onrender.com/api/billing/platega/callback');
  assert.equal(new TextDecoder().decode(options.body), body);
  assert.deepEqual(options.headers, { 'content-type': 'application/json; charset=utf-8', 'x-merchantid': 'fixture-merchant', 'x-secret': 'fixture-secret' });
  assert.equal(options.redirect, 'manual');
});
test('does not acknowledge backend refusal, redirect or temporary failure as delivered', async () => {
  for (const [upstream, expect] of [[401, 401], [302, 502], [503, 503]]) {
    const handle = createCallbackHandler(() => new Response(null, { status: upstream }));
    assert.equal((await handle(request(), env)).status, expect);
  }
  const offline = createCallbackHandler(() => { throw new Error('fixture offline'); });
  assert.equal((await offline(request(), env)).status, 502);
});
