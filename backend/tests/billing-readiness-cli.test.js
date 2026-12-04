import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const args = [new URL('../scripts/check-billing-readiness.mjs', import.meta.url)];
const run = env => spawnSync(process.execPath, args.map(url => url.pathname), { env, encoding: 'utf8' });
const readyEnv = {
  PLATEGA_MERCHANT_ID: 'fixture-merchant', PLATEGA_SECRET: 'fixture-secret',
  PLATEGA_LIVE_ENABLED: 'true', ENABLE_PRIVATE_BETA: '1',
  SELLERGUARD_LEGAL_APPROVED: 'true', SELLERGUARD_STORAGE_VERIFIED: 'true',
  SELLERGUARD_PAID_PLANS_RELEASED: 'true', PUBLIC_URL: 'https://sellerguard.example',
};
test('offline preflight fails closed when provider configuration is absent', () => {
  const result = run({});
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ready, false);
  assert.equal(Object.keys(report.checks).length, 7);
  assert.ok(Object.values(report.checks).every(value => value === false));
});
test('offline preflight reports ready for complete fake configuration without printing values', () => {
  const result = run(readyEnv);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.ok(report.ready);
  assert.ok(Object.values(report.checks).every(value => value === true));
  assert.doesNotMatch(result.stdout + result.stderr, /fixture-merchant|fixture-secret|sellerguard\.example/);
});
test('provider configuration does not override showcase-only mode', () => {
  const result = run({ ...readyEnv, SHOWCASE_ONLY: '1' });
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ready, false);
  assert.equal(report.checks.credentials, true);
  assert.equal(report.checks.privateBeta, false);
});
