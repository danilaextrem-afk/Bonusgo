# SELLERGUARD v1.20 — static path safety

The public Object Storage preflight now rejects dot-prefixed files/directories, case-insensitive key collisions, and public bundles larger than 20 MiB. Existing per-file 3 MiB checks, UTF-8 checks, private-path checks, YDB leak checks and URL audits remain enabled. Three regression tests cover the new path checks.

This is offline hardening only. No live Yandex Cloud access or YDB storage adapter is claimed. Previously exposed service-account keys must be revoked by the owner. No credentials are included.

Run: `npm test && npm run prepare:yandex`. Publishing remains opt-in and requires separate credentials and confirmation.
