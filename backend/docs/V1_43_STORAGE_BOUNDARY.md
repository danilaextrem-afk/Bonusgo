# SELLERGUARD v1.43 — Offline storage boundary

This release introduces a **contract only**, not a YDB adapter or live connection.

- `storage/contract.mjs` enumerates operations required to replace SQLite and documents isolation, atomicity, deduplication, deletion, pagination, and credential requirements.
- `server.js` invokes the shared fail-closed provider selector before opening SQLite. `STORAGE_PROVIDER=ydb` remains **unsupported** and must never silently fall back to SQLite.
- No YDB SDK, credentials, billable service, or database migration is used.

## Migration plan (not implemented)
1. Extract existing SQLite queries into a `sqlite` adapter without changing API behavior; retain tenant negative tests.
2. Design YDB schema and transaction boundaries, including uniqueness and report fingerprint behavior.
3. Implement YDB adapter behind the same contract; test with isolated fixtures and explicit opt-in.
4. Require authenticated staging validation and owner approval before any production cutover.

Never use the previously exposed service-account key. Owner must revoke/rotate it in Yandex Cloud.
