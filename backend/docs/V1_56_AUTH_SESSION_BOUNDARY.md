# SELLERGUARD v1.56 — authenticated session repository

Authentication session lookup is now centralized in `storage/sqlite-repository.mjs` and uses a parameterized query joining the user record. Expiration uses strict `expires > now`; invalid token hashes fail closed. This does not enable YDB or production deployment.
