// Isolated Sites Worker draft; not referenced by any deployment manifest.
export const CALLBACK_PATH = '/api/billing/callback';
const UPSTREAM = 'https://sellerguard-p7ud.onrender.com/api/billing/platega/callback';
const MAX_BODY_BYTES = 64 * 1024;
const noStore = { 'cache-control': 'no-store' };
const status = code => new Response(null, { status: code, headers: noStore });

async function readBody(stream) {
  if (!stream) return null;
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      body.set(part, offset);
      offset += part.byteLength;
    }
    return body;
  } finally {
    reader.releaseLock();
  }
}

export function createCallbackHandler(fetchUpstream = globalThis.fetch) {
  return async function handle(request, env) {
    if (new URL(request.url).pathname !== CALLBACK_PATH) return status(404);
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...noStore, allow: 'POST' } });
    }
    if (env?.SELLERGUARD_CALLBACK_RELAY !== 'true') return status(503);
    const contentType = request.headers.get('content-type');
    if (contentType?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return status(415);
    }
    const merchant = request.headers.get('x-merchantid');
    const secret = request.headers.get('x-secret');
    if (!merchant || !secret) return status(400);

    let body;
    try {
      body = await readBody(request.body);
    } catch {
      return status(400);
    }
    if (!body) return status(413);
    if (!body.byteLength) return status(400);

    try {
      const response = await fetchUpstream(UPSTREAM, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
        headers: { 'content-type': contentType, 'x-merchantid': merchant, 'x-secret': secret },
        body,
      });
      if (response.body) await response.body.cancel().catch(() => {});
      if (response.ok) return status(200);
      if (response.status < 400 || response.status > 599) return status(502);
      return status(response.status);
    } catch {
      return status(502);
    }
  };
}

export default { fetch: createCallbackHandler() };
