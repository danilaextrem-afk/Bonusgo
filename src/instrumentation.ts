/**
 * Opt-in, read-only production authentication probe. Never creates an invoice,
 * consumes a payment, logs balances or credentials, or follows redirects.
 * Leave PLATEGA_AUTH_CHECK_ON_START unset except during an operator diagnostic.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" ||
      process.env.PLATEGA_AUTH_CHECK_ON_START !== "true") return;

  const merchant = process.env.PLATEGA_MERCHANT_ID;
  const secret = process.env.PLATEGA_SECRET;
  if (!merchant || !secret) {
    console.info("[platega-auth-check] credentials missing");
    return;
  }

  try {
    const response = await fetch("https://api.eu.payplatform.cc/balance/all", {
      method: "GET",
      headers: { accept: "application/json", "X-MerchantId": merchant, "X-Secret": secret },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    // Never read or serialize the financial response body.
    console.info("[platega-auth-check] HTTP " + response.status);
    await response.body?.cancel();
  } catch {
    console.info("[platega-auth-check] network or provider unavailable");
  }
}
