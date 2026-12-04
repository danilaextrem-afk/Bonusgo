# SellerGuard Sites callback seam (offline draft)

The existing Platega callback is `https://sellerguard-review.cubicdotterel32.chatgpt.site/api/billing/callback`.
Public Sites v8 ships a static bundle, whereas the backend implements `POST /api/billing/platega/callback`.
This isolated Worker module bridges those paths without moving the public URL or storing merchant credentials.
It is intentionally excluded from every deployment manifest and disabled unless `SELLERGUARD_CALLBACK_RELAY=true`.
Tests use only synthetic requests and never contact Render or Platega.

## Deployment prerequisites, not completed by this draft

1. Confirm the publicly addressable Render target is the intended authorized SellerGuard backend, runs the payment-capable revision, and has approved merchant configuration plus durable storage. The pinned host in this draft is the known review-service URL, not a proof of production authorization. Do not send live callback material to it until this is verified.
2. In an isolated checkout of the existing Sites project, migrate static hosting to Worker ESM while preserving its project ID, content, audience and bindings. Mount this handler only for its exact callback path, retaining every current page and asset. Check secure user authentication and billing API as a separate task; the callback does not enable them.
3. Check provider compatibility (including success response and retry behavior) plus delivered POSTs, exact bytes and backend persistence in a non-billable test context. Keep the relay and live mode off until verification, terms approval and webhook reachability are recorded.
4. Production verification and release must not create or refund real payments without the owner's separate approval.
