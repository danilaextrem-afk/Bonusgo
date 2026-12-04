# SELLERGUARD AURORA v1.7 — release notes (2026-11-18)

## Actual improvements

1. **Read-only website showcase**: `SHOWCASE_ONLY=1` explicitly disables all authentication, uploads, account data, billable features and private APIs. Public synthetic demo endpoints, editorial SEO pages, calculator and static marketing remain accessible. The homepage and SEO CTAs point to the demo, with a visible notice. `/app` redirects to `/demo`. Never use this mode to collect private customer records.
2. **Evidence protocol**: an owner can download `/api/reports/:id/evidence?orgId=...` JSON for a saved report, containing a SHA-256 hash of the exact original upload bytes (if report created in v1.7), original size, sheet index, source mappings, row evidence, issues, summary, review chronology, analysis version and deterministic snapshot SHA-256. This is an **integrity aid, not a digital signature, accounting audit, or proof of recoverable debt**. Previously saved reports may have no source hash.
3. **Independent verifier**: `node scripts/verify-evidence.mjs evidence.json [original-source.csv|xlsx]`. The first hash verifies the JSON snapshot; the second checks the source file if supplied. **Neither can certify lawful deductions or that a protocol was signed by SELLERGUARD.**
4. **Currency validation**: when imported sheets contain recognizable `Валюта`, `Валюта операции`, `Currency`, `Currency Code`, `CCY` etc. columns, mixed RUB/BYN or unknown currency rows are excluded from the financial totals with explicit issues. In two-source matching, an invalid currency under an otherwise matching ID makes that ID ambiguous instead of creating a false match. If the source lacks a currency column, the response warns/marks currency as unverified. Country and filename do not substitute for currency proof.
5. **SEO/design consistency**: editorial pages now use AURORA styles and adapt CTAs to showcase mode, with their regional hreflang, valid canonical URLs, and sitemap. The homepage canonical uses `PUBLIC_URL` when served by Node.
6. **Tests**: `npm test` confirms 50 automated tests (as of this package), including end-to-end HTTP API and read-only process-level smoke tests. Real Chrome browser navigation was attempted but blocked by the execution policy; do **not** label it browser E2E.

## Run locally

Node.js >=22 (no npm install required). 

```bash
npm test
npm start
```

For an online **demonstration only**, deploy with:

```env
NODE_ENV=production
PUBLIC_URL=https://actual-domain.example
SHOWCASE_ONLY=1
PORT=3000
```

Use TLS termination and verify domain/site config. `SHOWCASE_ONLY=1` disables data upload by design. Do not connect client data or payments. Public hosting may have charges even for a demo; confirm pricing before deployment. For a local simulated public mode, use `SHOWCASE_ONLY=1 npm start`.

## Outstanding critical gates

- No production-ready marketplace-specific reconciliation for all report revisions; needs legally obtained anonymized WB/Ozon statements, independent financial QA, primary-document validation, documented assumptions.
- No approvals for real-person data processing in Russia/Belarus, no finalized contractual/operator details, no localized approved privacy terms.
- No professionally-reviewed pentest, monitored backups and retention deletion, encryption at rest, verified emails/password recovery, production multi-tenant architecture at load.
- No approved real Robokassa or Belarusian merchant onboarding or webhook/billing lifecycle; payment cards are **planning information only**.
- No publicly available URL or validated search indexing in this delivered artifact; code is deployable but hosted service has not been deployed.
- No verified browser E2E in this run; HTTP/integration tests and static audits passed.

## Safe, no-server static website

`npm run build:showcase` generates `static-showcase/`: 12 static pages and a fully offline, embedded synthetic-data demo. Default `noindex` until owner approves the domain and operator/legal texts. To build approved indexable pages: `SITE_URL=https://your-real-domain.example SEO_READY=1 npm run build:showcase`. No server or user data uploads required. Static display is not a fully operational paid SaaS.
