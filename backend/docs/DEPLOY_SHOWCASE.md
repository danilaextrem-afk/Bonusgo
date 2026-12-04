# Public read-only preview deployment — SAFE MODE ONLY

This project is **not production-ready** for storing personal data or financial files.

1. Deploy source or provided Dockerfile to a suitable hosting provider; **check fees first**. Avoid connecting to the owner's unrelated Railway projects or repositories.
2. Configure `SHOWCASE_ONLY=1`, `NODE_ENV=production`, `PUBLIC_URL=https://<your-real-hostname>`, `PORT` (managed by platform), and secure HTTPS/TLS.
3. In the health endpoint, verify `mode: "showcase"` and current version.
4. Check `/`, `/demo`, `/for-wildberries`, `/for-ozon`, `/tools/margin`, `/ru`, `/by`, `/robots.txt`, `/sitemap.xml`.
5. Confirm `/api/demo/operations` works, and `POST /api/auth/register`, `POST /api/reports`, `POST /api/payouts/compare` return 503.
6. Do not add keys for payments or turn on live account onboarding while legal/security blockers remain.
7. Do not submit site to search consoles until domain ownership and public/legal content are confirmed. Indexing is never guaranteed.

For full account testing on **synthetic data only**, run locally without `SHOWCASE_ONLY`. Do not use this mode on a public domain.
