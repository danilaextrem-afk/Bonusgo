# SELLERGUARD 1.5 — website delivery

## Website surfaces
- `/` — commercial landing page with feature explanations, planned prices and public demo link.
- `/demo` — interactive read-only demonstration, full financial signal register and bank payout matching with strictly synthetic bundled fixtures. Backend engine runs all figures through `src/reconcile.js` and `src/payouts.js`.
- `/app` — authenticated beta workspace. Account creation, 1 organization, 5 reports, import CSV/XLSX, comparison, export and audit case notes.
- `/for-wildberries`, `/for-ozon`, `/ru`, `/by`, `/audit-marketplace`, `/pricing`, `/about`, `/tools/margin` — crawlable editorial and tool pages.
- `/api/demo/operations`, `/api/demo/payouts`, `/api/demo/grouped` — unauthenticated GET, synthetic fixture data only. Read-only and not persisted.

## Three delivery formats
1. `SELLERGUARD-v1.5-FULL-SITE.zip`: runnable server source; Node.js 22 or Docker. Test with `npm test`, launch with `npm start`.
2. `SELLERGUARD-DEMO-OFFLINE.html`: an interactive self-contained mock experience. Calculations are a *snapshot* of server-produced fixture outputs, not a running API. Offline page cannot register a user or upload a real file.
3. `public/demo.html` with `public/demo.css` and `public/demo.js`: the real hosted demo when the server is running.

## Deployment checklist
- Choose a provider able to store SQLite securely on a persistent volume or migrate to managed database.
- Configure HTTPS and `PUBLIC_URL` matching the external domain, `NODE_ENV=production`, persistent private `DB_PATH`.
- Approve privacy documents, hosting jurisdiction, retention policy, backups, secret handling and incident response before real customer files.
- Do not connect live Robokassa or BY payments without KYC/contract, legal review and webhook implementation.
- Do not upload real confidential seller reports while current blockers remain.
- Validate web UI with Chromium/Firefox/Safari and Android devices in an unrestricted environment; this sandbox blocks browser navigation and the automated suite is API/engine focused.
- Verify robots/sitemap/canonical/OG in production using the final public URL. Register it with Yandex Webmaster and Google Search Console only after the owner confirms domain access.

## Explicit limitations
Public demo is real interactive UI powered by real backend accounting functions **on synthetic data**. This does not validate all actual WB/Ozon export variants, nor establish debts. The source package is an executable beta, not a publicly deployed website; no domain or hosting account has been linked.
