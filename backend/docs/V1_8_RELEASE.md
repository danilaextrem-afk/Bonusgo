# SELLERGUARD AURORA v1.8 — release notes

## Implemented
- Safe, advisory classification of input headers as Wildberries / Ozon / generic ledger / unknown.
- Import-preview panel showing recognition evidence and warnings in premium AURORA styling.
- Save-time validation of high-confidence marketplace mismatch in operations mode; returns 422 without persistence.
- Persisted import-quality metadata (accepted/excluded rows, ratio, caveats) and inclusion in evidence export.
- Six extra automated tests; 56/56 pass in Node.js 22.

## Verified
- `npm test` 56 passes; `npm run build:showcase` success.
- `node --check` for frontend and backend.
- Chromium cannot navigate `localhost` or `file://` (`ERR_BLOCKED_BY_ADMINISTRATOR`); browser E2E is **not** completed.

## Not implemented / not cleared
- Automated contractual accounting validation against real WB/Ozon release versions.
- Approved merchant payments, commercial data ingestion, production privacy/security readiness.
- A deployed public domain and indexable organic SEO.

## Independent reference documents used for conservative terminology
- Wildberries detail: https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-fimancial-reports-detalization
- Wildberries weekly report: https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-general-financial-report

These sources are used for column vocabulary only; no official integration or certification is claimed.
