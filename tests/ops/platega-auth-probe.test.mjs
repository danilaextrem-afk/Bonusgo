import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPlategaAuth } from "../../scripts/check-platega-auth.mjs";

const env = { PLATEGA_MERCHANT_ID: "a1b2c3d4-e5f6-4f70-a0bb-000000000001", PLATEGA_SECRET: "synthetic-only" };
const ok = { amount: 10, currency: "RUB" };

test("reads only the pinned merchant endpoint and returns a status, never balances", async () => {
  for (const body of [ok, [ok, { amount: 0, frozenBalance: 0, currency: "USDT" }]]) {
    assert.equal(await checkPlategaAuth(env, async (url, opts) => {
      assert.equal(url, "https://app.platega.io/balance/all");
      assert.equal(opts.method, "GET");
      assert.equal(opts.redirect, "error");
      assert.equal(opts.cache, "no-store");
      assert.equal(opts.headers["X-MerchantId"], env.PLATEGA_MERCHANT_ID);
      assert.equal(opts.headers["X-Secret"], env.PLATEGA_SECRET);
      assert.equal(opts.body, undefined);
      return Response.json(body);
    }), "verified");
  }
});

test("missing or malformed credentials never make an HTTP call", async () => {
  for (const value of [{}, { ...env, PLATEGA_SECRET: "\n" }, { ...env, PLATEGA_MERCHANT_ID: "x" }]) {
    let calls = 0;
    assert.equal(await checkPlategaAuth(value, async () => { calls++; }), "not_configured");
    assert.equal(calls, 0);
  }
});

test("only documented 401 is rejected; other statuses and transport errors are inconclusive", async () => {
  for (const status of [301, 401, 403, 404, 429, 500]) {
    assert.equal(await checkPlategaAuth(env, async () => Response.json(ok, { status })), status === 401 ? "rejected" : "inconclusive");
  }
  assert.equal(await checkPlategaAuth(env, async () => { throw new Error(env.PLATEGA_SECRET); }), "inconclusive");
});

test("does not mistake malformed, empty, non-JSON, or oversize responses for success", async () => {
  for (const response of [
    Response.json([]), Response.json({ accepted: true }), Response.json([{ ...ok, amount: "10" }]),
    new Response(JSON.stringify(ok)), Response.json({ ...ok, fluff: "x".repeat(17_000) }),
    new Response("{", { headers: { "content-type": "application/json" } }),
  ]) {
    assert.equal(await checkPlategaAuth(env, async () => response), "inconclusive");
  }
});
