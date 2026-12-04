# v1.45 SQLite repository

The new `storage/sqlite-repository.mjs` owns organization and report read queries. Every report read joins organizations and checks authenticated `userId` as well as `orgId`; raw IDs are validated before SQL execution. The HTTP routes call this repository for organization lookup, report lookup, listing and organization limits. Other SQL writes and audit/history reads remain in server.js and are a future extraction target. No YDB connectivity is claimed.
