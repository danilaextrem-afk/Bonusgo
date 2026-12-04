# v1.49 — transactional report creation

`createSqliteRepository.createReport` owns report creation, organization ownership validation, duplicate fingerprint lookup, FREE quota (5), and audit insertion under `BEGIN IMMEDIATE`. Errors roll back all writes. The HTTP endpoint still validates and reconciles uploaded content before handing normalized fields to the repository.

Duplicate detection remains application-level and transaction-serialized within one SQLite database. For future YDB/multi-process migration, enforce `(org_id,fingerprint)` uniqueness in the storage schema and provide a transactionally consistent quota strategy; do not treat this implementation as a YDB adapter. No payments, publication, cloud credentials or live YDB were used.
