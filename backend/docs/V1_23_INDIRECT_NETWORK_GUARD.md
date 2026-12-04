# SELLERGUARD v1.23 — indirect network guard

The public static export is deliberately self-contained. The fail-closed static auditor now rejects CSS `@import` (including local imports), literal remote JavaScript imports, literal remote `fetch`/`importScripts` calls, and literal remote WebSocket/EventSource endpoints. Eight assertions across seven added Node test cases exercise these checks and permitted local content.

## Security scope

These checks are conservative static patterns, **not a complete JavaScript parser or CSP**. They cannot prove absence of network activity through dynamically constructed URLs, alias calls, minification or runtime eval. Do not treat the static preview as a production SaaS backend. The next release should generate and test a deploy-specific CSP with hashes/nonces, plus browser-level network interception when an approved Chromium runner is available.

No cloud operations, payments, personal data or YDB live connections were performed. Existing YDB fail-closed behavior remains in force. The previously disclosed service-account key must be revoked/rotated by its owner.
