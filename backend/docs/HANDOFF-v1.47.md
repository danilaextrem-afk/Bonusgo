# SELLERGUARD v1.47 AURORA — handoff

Base: verified v1.46 source archive. No cloud access or deployment.

## Changes
- `storage/sqlite-repository.mjs`: owner-scoped `accountReports`, `accountReviewHistory`, `exportReviews`.
- `server.js`: account export and CSV/XLSX report export now read through repository.
- `tests/export-repository.test.js`: five regression tests, including forged history actor ID.
- `package.json`: v1.47.0-beta.1.

## Verification
- `npm test`: 241/241 passed.
- `npm run prepare:yandex`: passed; preview SEO audit 13 pages, zero issues.
- Browser Chromium E2E not run; YDB not connected; site not published.

## Blockers
- Rotate previously exposed Yandex Cloud service-account key (owner action).
- No real YDB adapter or verified live connection.
- Chromium E2E not confirmed.

## Next
Move report writes/deletes to tenant-scoped repository with transactional audit logging; test rollback and unauthorized access. Preserve existing UI, no payments or personal-data collection.
