import { describe, expect, it } from "vitest";
import { plategaReadiness } from "@/server/payments/platega-readiness";
const ready = {
  PLATEGA_MERCHANT_ID: "synthetic-id", PLATEGA_SECRET: "synthetic-secret",
  PLATEGA_LIVE_ENABLED: "true", PAYMENTS_TEST_MODE: "false", DEMO_MODE: "false",
  CONTACT_EMAIL: "test@example.test", OWNER_NAME: "Synthetic", OWNER_TAX_ID: "000", OWNER_ADDRESS: "Synthetic address",
};
describe("Platega readiness diagnostics", () => {
  it("reports only booleans, not credentials or personal data", () => {
    const result = plategaReadiness(ready);
    expect(result.ready).toBe(true);
    expect(Object.values(result.checks)).toEqual(Array(6).fill(true));
    const serialized = JSON.stringify(result);
    for (const value of ["synthetic-id", "synthetic-secret", "test@example.test", "Synthetic address"]) expect(serialized).not.toContain(value);
  });
  it.each([
    ["PLATEGA_MERCHANT_ID", "", "merchantCredentials"],
    ["PLATEGA_SECRET", "", "merchantCredentials"],
    ["PLATEGA_LIVE_ENABLED", "false", "liveEnabled"],
    ["PAYMENTS_TEST_MODE", "true", "paymentTestModeOff"],
    ["DEMO_MODE", "true", "demoModeOff"],
    ["CONTACT_EMAIL", "invalid", "supportContact"],
    ["OWNER_NAME", "", "ownerDetails"],
    ["OWNER_TAX_ID", "", "ownerDetails"],
    ["OWNER_ADDRESS", " ", "ownerDetails"],
  ] as const)("blocks when %s is not ready", (key, value, check) => {
    const result = plategaReadiness({ ...ready, [key]: value });
    expect(result.ready).toBe(false);
    expect(result.checks[check]).toBe(false);
  });
  it("fails closed for missing demonstration and live flags", () => expect(plategaReadiness({}).ready).toBe(false));
});
