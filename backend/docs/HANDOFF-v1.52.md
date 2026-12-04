# SELLERGUARD v1.52 AURORA — HANDOFF

## Verified changes
- Moved organization creation into `createSqliteRepository().createOrganization()`.
- Uses `BEGIN IMMEDIATE` and enforces one FREE organization per user inside transaction.
- Inserts organization, FREE subscription, and audit event atomically; rollback on failure.
- API now uses repository method instead of direct writes and separate audit.
- Added 5 tests in `tests/organization-create-transaction.test.js`.

## Checks (local, 2026-11-19)
- `npm test`: 265/265 passed.
- `npm run prepare:yandex`: passed; 24 files, 13 HTML SEO pages with 0 issues.
- No live Chromium E2E, YDB connection, deployment, payments or cloud operations performed.

## Security
- Previously disclosed Yandex Cloud key must be revoked and rotated by owner; never use it.
- YDB remains fail-closed; SQLite remains local backend.

## Next
- Move account deletion and password-change transactions into repository, with tests for rollback and session invalidation.
