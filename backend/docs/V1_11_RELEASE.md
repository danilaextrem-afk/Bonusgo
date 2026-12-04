# SELLERGUARD v1.11 — CSV/financial import integrity

Date: 2026-11-19. Parent: v1.10 AURORA.

## Risk addressed

The previous CSV parser silently removed NUL bytes, which could mutate a transfer identifier (`A\0B` to `AB`). The decoder silently replaced some invalid UTF-8 sequences. Money parsing stripped `BYN`, `RUB`, `Br` and `₽` tokens from *anywhere* in a field, allowing erroneous values such as `1RUB2` -> `12` and allowing explicitly BYN-labelled amounts in reports selected as RUB.

## Changes

- Reject NUL and restricted control characters instead of silently changing imported content.
- Strict UTF-8 with legacy Windows-1251 fallback exposed in preview; supports explicit UTF-8, Windows-1251 and UTF-16LE selection.
- Unconfirmed automatic legacy fallback blocks persistence and payout reconciliation with an actionable error, while preview remains possible. Select Windows-1251 explicitly to confirm.
- Currency tokens recognized only at one boundary of a monetary value; embedded or multiple tokens are invalid.
- Compare any explicit currency token in amount cells with chosen currency before accepting financial rows.
- UI controls for CSV import and both sides of payout-to-bank comparison; show encoding and warnings.
- Separate API test environment avoids bypassing or weakening production rate limits.
- Preserve exact-ID and opt-in grouped payout behavior and prior v1.10 missing-ID safeguards.

## Verified checks

- Node.js 22: `npm test` **80 passed, 0 failed**.
- `npm run build:showcase`: 12 static pages built; noindex by default.
- `node --check` for server.js, public/app.js, src/engine.js passed.
- Playwright Chromium was attempted; navigating to localhost failed with `net::ERR_BLOCKED_BY_ADMINISTRATOR`, so full browser E2E is not claimed.

## Not yet done

Actual marketplace format validation with approved genuine sanitized files, penetration/security audit, real billing, domain/hosting publication, approved RU/BY legal notices, live browser E2E and production customer-data handling.

Use synthetic test statements only in this beta.
