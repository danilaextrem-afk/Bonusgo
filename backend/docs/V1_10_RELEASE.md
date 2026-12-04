# SELLERGUARD v1.10 AURORA Beta — release evidence

Date: 2026-11-19
Source base: SELLERGUARD v1.9 AURORA (local source archive)

## Problem solved

In previous payout-to-bank reconciliation a bank record with missing transfer ID was simply discarded and the marketplace ID could be incorrectly labelled "marketplace_only", even though that bank row might be its actual payment.

A row with more non-empty CSV columns than declared headers could similarly be accepted by extracting only its first two plausible columns, producing a false exact match.

## Changes

- Keep `unknownIdLines` per file and show `summary.unassignedIdRows`.
- When a one-sided result has a counterparty file containing unassigned-ID rows, use `ambiguous`, not `marketplace_only` / `bank_only`.
- Reject rows with non-empty extra columns, marking a known ID as invalid for automatic matching.
- Retain exact/explicit grouped comparisons, evidence lines, and matched summaries for unrelated valid rows.
- Show explicit warning and counts in `public/app.js`.
- Version the API, package and client evidence as 1.10 beta.

## Commands run

- `npm test`: 69 passed, 0 failed (Node.js 22).
- `npm run build:showcase`: static public showcase built.
- The delivered ZIP is re-extracted and tested independently before reporting completion.

## Known limitations

- Unknown IDs create uncertainty but this does NOT resolve which payment matches them; reconciliation still requires human investigation.
- Real bank and marketplace exports, legal compliance, production safety, subscriptions/payments and hosted browser E2E are **not** certified by this release.
- Static showcase is synthetic/noindex by default; it is **not** an authenticated production deployment.
