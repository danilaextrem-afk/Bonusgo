# Release gate: outstanding blockers

## Must resolve before public customer-data upload

- [ ] Obtain professional legal review for Russia (including personal-data localization) and Belarus; approve actual privacy, processing and contractual documents. The pages now contain **informational drafts**, but not approved legal policies. Contact information and operator identity remain unresolved.
- [ ] Choose storage region, access retention rules and encryption strategy. Data currently resides in plain SQLite on server disk; do not accept sensitive customer uploads.
- [ ] Email ownership verification and secure password recovery, credential abuse protection, device/session management.
- [ ] Validate real anonymized marketplace report fixtures and produce market/version-specific accounting rules and error-budget acceptance criteria.
- [ ] Security threat model, pentest, dependency/runtime check, secure reverse proxy/TLS, production domain, monitoring, error reports, backup and disaster-recovery drills.
- [ ] Production-ready persistence and queue strategy with documented scaling limits; Node `DatabaseSync` is synchronous and Node22 experimental API.
- [ ] End-to-end browser/device tests, accessibility review, load tests and user acceptance tests. Local browser navigation is blocked by the execution environment.
- [ ] Confirm trusted public `PUBLIC_URL` and reverse-proxy configuration; do not bypass Origin verification.

## Must resolve before charging subscriptions

- [ ] Obtain payment provider merchant approval for Russian/Belarusian citizenship and legal status; verify who may accept BYN payments and what legal entity is required.
- [ ] Add server-side checkout orders, signed webhooks, replay protection, cancellations/refunds, reconciliation, receipts where legally required, subscription lifecycle, failed recurring payments, secure price configuration and transaction auditing.
- [ ] Verify tax regime, thresholds, invoicing and applicable consumer/commercial laws before enabling plans. Current pricing cards cannot accept payments.

## SEO / distribution

- [ ] Buy/assign and validate a real domain (not invented here); set `PUBLIC_URL` to the public HTTPS origin.
- [ ] Submit sitemap via Yandex Webmaster / Google Search Console after domain ownership is verified.
- [ ] Review sitemap, canonical/hreflang, indexing exclusion, editorial accuracy and actual query demand.
- [ ] Measure organic visits and paid conversion; publishing optimized pages does not guarantee search ranking or leads.

## Deployment expectations

The currently provided archive is complete runnable source and a functional beta for local testing. **It is not a live website** and cannot be represented as a commercially launched SaaS. It must not be silently deployed under a connected payment/account owner's credentials or into a paid service.


## Bank payout matching v1.3 — additional risk gate

- [ ] Confirm the source pays and bank statement share a **truly common transfer ID**. Matching on order IDs, dates or coincidentally equal amounts is explicitly disallowed.
- [ ] Add validation fixtures with anonymized bank statements and market settlement statements for specific document schema versions and periods.
- [x] Added opt-in explicit grouped-transfer arithmetic for files sharing a real settlement ID (v1.4).
- [ ] Validate actual partial-payment semantics, timing offsets, refunds, withholding and bank-processing fees against official statement samples; v1.4 does **not** infer these from amounts.
- [ ] Enforce same currency by independent source-data verification. Currently the currency is selected by the user for both files and is NOT inferred or validated against each row.
- [ ] Complete compliance and independent security review before transferring confidential bank details.

## Grouped reconciliation v1.4: still required before real-customer use

- [x] Explicitly confirmed, non-fuzzy grouping by a common batch identifier is implemented.
- [x] Possible duplicated money lines and malformed amount rows invalidate the entire affected group rather than silently inflating/understating paired totals.
- [ ] Validate the common group identifier and each business rule on **real anonymized and legally obtained WB/Ozon settlement statements plus bank evidence**. The synthetic fixtures do not certify accuracy for current official exports.
- [ ] Record and verify bank charges, split transfers crossing reporting periods, reversals and refund semantics under the source schema's version. Currently `possible_partial` is a signal only, not an accounting determination.
- [ ] Confirm currency, account identity, periods and gross/net semantics independently rather than trusting the user's manual selections.
- [ ] Independent UI E2E and accessibility testing; this environment still blocks Chromium navigation to localhost.


## 1.8 import recognition limitations

- [x] Advisory WB/Ozon header signature detection and mismatch protection in marketplace analysis mode.
- [ ] Verify rules against legally obtained, anonymized current exports of both marketplace systems, including alternate language / seller locations and new column revisions.
- [ ] Independently validate each accounting field's semantics (tax, payment commission, returns, calendar split, carryovers) before making any definitive payout claims.
- [ ] Complete browser UX test with the new import notice in an unrestricted Chrome/Android environment.
