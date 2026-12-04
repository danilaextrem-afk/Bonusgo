# v1.19 — Remote stale-object guard

The Yandex static deploy helper now performs an AWS CLI S3 sync `--dryrun --delete` *preflight* before an explicitly confirmed publication. This read-only comparison identifies remote objects that would otherwise survive a normal upload and keep obsolete content publicly accessible. If any such object is found, the helper aborts and prints the stale object paths for **manual review**. The actual publication command does **not** contain `--delete` and cannot delete remote content.

This preflight needs read/list permissions on the dedicated `sellerguard-*` bucket and fails closed on CLI errors. The helper is not a transaction: concurrent changes after preflight remain possible. Never reuse a bucket containing unrelated content. No live cloud access was attempted; previously exposed service-account private key must be revoked.
