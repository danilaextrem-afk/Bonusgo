# SellerGuard billing backend — 2026-12-04

Implemented: persisted checkout orders, server prices (PRO 1,990 RUB, BUSINESS 4,990 RUB), single one-month purchases, 10,000 RUB transaction cap, owner checks, independent status verification, webhook authentication, duplicate protection, recovery from ambiguous network errors, suspension on disputes and refunds, expiration to FREE, and 7-day BUSINESS trial without card or automatic subscriptions. A paid period starts after an active trial. No provider requests were sent in tests.

HTTP: authenticated GET /api/billing?orgId=..., POST /api/billing/checkout, POST /api/billing/refresh; authenticated provider callback POST /api/billing/platega/callback. The cabinet exposes checkout when all readiness gates are satisfied. Callback and browser return never trust browser/webhook amount or status.

## Deliberate launch gates
- Dedicated operator-approved storage with durable disk and a tested backup/restore process (do not use transient disk).
- Approved legal/operator details, data region and real-data security; independent production review; receipts and refund/retention policies.
- Platega merchant credentials for this project in hosting secrets; approved SBP method and matching callback URL.
- Explicit activation flags: ENABLE_PRIVATE_BETA=1, PLATEGA_LIVE_ENABLED=true, SELLERGUARD_LEGAL_APPROVED=true, SELLERGUARD_STORAGE_VERIFIED=true, SELLERGUARD_PAID_PLANS_RELEASED=true; HTTPS PUBLIC_URL. Never set these merely to bypass a missing gate.
- Never send secrets in chat, commit them, or print them. Keep review-only deployment unchanged until production is verified.
- Real charges, merchant configuration, data hosting, receipt issuance and full refund operations were NOT verified by tests.

## Validation
362/362 tests passed including full HTTP flow using a strict mocked provider, accounting/reconciliation, sandbox fixtures, and security.

## Offline configuration preflight

From `backend`, run `npm run check:billing-readiness` in the secured backend environment. The output contains only gate names and booleans. Exit `0` means all seven configuration gates pass; exit `1` means one or more gates are closed. The check makes no network requests and never creates orders, sets release flags, or prints variable values.

This does not validate merchant credentials, provider capabilities, authorized site routing, durable storage, receipts, or actual callbacks/refunds. Keep production off until those independent gates have been verified. The published Sites showcase and the Render review service are separate delivery targets; run this on the intended backend only, not against the static showcase.
