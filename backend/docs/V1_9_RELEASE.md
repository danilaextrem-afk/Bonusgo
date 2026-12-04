# SELLERGUARD v1.9 — QA and release notes

Date: 2026-11-18

## Completed in this iteration

- XLSX reader now reports **physical worksheet row numbers** rather than reconstructing them from accepted rows; important when blank rows or header preambles exist.
- Sparse OOXML rows now materialize missing cells as `''` instead of sparse JavaScript array holes; this prevents hidden gaps in headers and prevents financial-column shift.
- XLSX malformed duplicate cell coordinates, mismatched row references, descending row references, spreadsheet error cells (`t=e`) and invalid shared-string indices are rejected with an explanation.
- Account settings include authenticated password change and revocation of other active sessions, with server tests.
- Production starts in a **read-only showcase** state unless explicitly opted into private beta, not into real-payments mode. This is not a substitute for a production security review.

## Tests actually run

- `npm test`: **63/63 passed**, Node.js 22.16.0.
- `npm run build:showcase`: exported 12 static pages (explicitly `noindex` by design).
- `node --check` on server.js, src/xlsx.js, public/app.js, public/demo.js: passed.
- Newly added XLSX fidelity tests cover sparse rows, physical line numbers, malformed headers, repeated/out-of-order coordinates, Excel errors and standard exported workbook roundtrip.

## Important limitations

- Not verified against comprehensive authentic anonymized WB/Ozon accounting report samples.
- No production payment processor or legal review.
- No public commercial launch, public custom domain or search-engine indexing.
- No browser E2E verification for this release.
- The built-in XLSX reader handles a limited OOXML subset; Excel features such as formulas are refused instead of evaluated.
- A passing test suite cannot guarantee zero bugs.

## Next recommended phase

Acquire synthetic and legally shareable anonymized variations of real WB/Ozon report schemas; build a versioned adapter and row-level golden fixtures with precise money/period/fee semantics before enabling onboarding for real sellers.
