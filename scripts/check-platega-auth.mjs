import { pathToFileURL } from "node:url";

// https://docs.platega.com/получение-балансов-33582950e0
const URL = "https://app.platega.io/balance/all";
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_RESPONSE = 16_384;

function isBalanceRow(value) {
  return value !== null && typeof value === "object" &&
    typeof value.currency === "string" && /^[A-Z0-9]{2,12}$/.test(value.currency) &&
    Number.isFinite(value.amount) &&
    (!("frozenBalance" in value) || Number.isFinite(value.frozenBalance));
}

async function parseResponse(res) {
  if (!/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")) return false;
  const reader = res.body?.getReader();
  if (!reader) return false;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let data = "", size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) return false;
      data += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(data + decoder.decode());
    // The provider page illustrates both response shapes; an empty response
    // provides no evidence and is deliberately treated as inconclusive.
    return Array.isArray(value) ? value.length > 0 && value.every(isBalanceRow) : isBalanceRow(value);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function checkPlategaAuth(env = process.env, request = globalThis.fetch) {
  const merchant = env.PLATEGA_MERCHANT_ID ?? "";
  const secret = env.PLATEGA_SECRET ?? "";
  if (!UUID.test(merchant) || !secret.trim() || /[^\x21-\x7e]/.test(secret)) return "not_configured";
  try {
    const res = await request(URL, {
      method: "GET",
      headers: { Accept: "application/json", "X-MerchantId": merchant, "X-Secret": secret },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    try {
      if (res.status === 401) return "rejected";
      if (res.status !== 200 || !await parseResponse(res)) return "inconclusive";
      return "verified";
    } finally {
      if (!res.bodyUsed) await res.body?.cancel().catch(() => {});
    }
  } catch {
    // Network errors, thrown values and response bodies may contain private data.
    return "inconclusive";
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkPlategaAuth();
  console.log(result);
  process.exitCode = { verified: 0, rejected: 2, not_configured: 3, inconclusive: 4 }[result];
}
