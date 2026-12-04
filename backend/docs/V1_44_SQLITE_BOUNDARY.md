# v1.44 SQLite boundary

SQLite connection, schema creation, and additive migrations now live in `storage/sqlite.mjs`. `server.js` calls `openSqliteStorage()` and retains existing SQL queries and tenant checks. This is **not** a complete storage abstraction or YDB adapter. `STORAGE_PROVIDER=ydb` continues to fail closed. No cloud connection or credential use.

Next: progressively extract organization-scoped queries into repository methods, retaining transaction semantics and tenant isolation.
