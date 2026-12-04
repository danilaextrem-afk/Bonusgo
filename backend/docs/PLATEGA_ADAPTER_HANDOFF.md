# Platega adapter checkpoint — 2026-12-04

`src/platega.js` implements the server-side transport with fixed provider hosts, server-calculated monthly PRO/BUSINESS prices, 10,000 RUB ceiling, safe redirect validation, callback authentication and independent transaction verification (ID, order payload, currency, amount and status). No external requests were sent by tests; transport is mocked.

The public review service remains a synthetic checkout. This adapter is **not** wired to HTTP checkout or fulfilment. Do not sell the planned features as delivered. Before enabling it, implement persistent order and subscription settlement (atomic and idempotent), approved real entitlements, dispute/refund lifecycle, receipts, and operator approval; configure approved durable hosting and private-data security. Keep all merchant credentials in the hosting secret store.

The readiness result contains booleans only. All switches must remain off until the corresponding checks are genuinely satisfied. No real charge, subscription renewal or provider configuration changes have occurred.

Validation: 355/355 test cases passed, including the one-time BUSINESS trial and seven adapter tests.

Follow-up: checkout and fulfilment are now integrated into the full Node backend and SQLite ledger; see PLATEGA_BILLING_RELEASE.md. Public review service is still synthetic and production readiness switches remain gated.
