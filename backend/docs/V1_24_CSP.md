# v1.24 CSP for offline public preview

Each generated HTML page now includes a Content-Security-Policy meta element at the start of its head. Inline JavaScript is authorized by exact SHA-256 hashes; scripts do not use `unsafe-inline`. Connections, forms, frames and objects are denied. CSS `unsafe-inline` is temporarily retained because existing legacy pages include inline styles and style attributes. This is a documented compromise, not a claim of strict CSP.

Meta CSP **cannot enforce `frame-ancestors`**; the public host must set an HTTP `Content-Security-Policy` header with `frame-ancestors 'none'` and an `X-Content-Type-Options: nosniff` header. Confirm these headers and actual browser compatibility before publication. No browser E2E is claimed. No cloud credentials or live services used.
