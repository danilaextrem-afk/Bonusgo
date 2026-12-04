# SELLERGUARD v1.13 — Yandex Cloud static preview deployment

Only `static-showcase/` is permitted for public hosting. Never upload project root, `data/`, `server.js`, `.env`, or the financial API. Static preview uses synthetic data and does not accept real reports.

## Preflight

```bash
npm test
npm run build:showcase
npm run audit:yandex
```

Create a separate Object Storage bucket with a unique DNS-compatible name in your own Yandex Cloud account. Keep access keys out of git and terminal history; use short-lived credentials where supported. Set website index to `index.html` and error document to `404.html`. Only the preview objects should be publicly readable; do not grant public write or bucket listing. Configure HTTPS via an appropriate domain/CDN or supported endpoint and verify TLS before advertising the site. Object Storage, traffic and CDN may incur charges.

After configuring a CLI with a restricted account and reviewing bucket policy, upload ONLY the `static-showcase` directory. Example with an S3-compatible CLI configured for `https://storage.yandexcloud.net`:

```bash
aws --endpoint-url https://storage.yandexcloud.net s3 sync ./static-showcase/ s3://YOUR-UNIQUE-BUCKET/ --exclude '*' --include '*.html' --include '*.css' --include '*.js' --include '*.svg' --include '*.csv' --include '*.txt' --include '*.xml'
```

Do not use `--delete` until the target bucket is confirmed to be dedicated to SELLERGUARD. Confirm `/`, `/demo/`, `/privacy/`, `/terms/` and `/robots.txt` in a browser. The preview's `robots.txt` blocks indexing. SEO indexing must only be enabled after domain, legal, operator and security checks. Backend deployment is a separate gated project, not covered by this release.

**Not deployed**: no authenticated Yandex Cloud access or approved billing resources were available in this run.
