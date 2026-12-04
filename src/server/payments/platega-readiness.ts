/** Reports presence/format only, never environment values or merchant credentials. */
export function plategaReadiness(env: Record<string, string | undefined>) {
  const email = env.CONTACT_EMAIL?.trim() ?? "";
  const checks = {
    merchantCredentials: Boolean(env.PLATEGA_MERCHANT_ID && env.PLATEGA_SECRET),
    liveEnabled: env.PLATEGA_LIVE_ENABLED === "true",
    paymentTestModeOff: env.PAYMENTS_TEST_MODE !== "true",
    demoModeOff: env.DEMO_MODE === "false",
    supportContact: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith(".example"),
    ownerDetails: Boolean(env.OWNER_NAME?.trim() && env.OWNER_TAX_ID?.trim() && env.OWNER_ADDRESS?.trim()),
  };
  return { checks, ready: Object.values(checks).every(Boolean) };
}
