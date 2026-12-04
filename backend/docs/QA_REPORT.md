# QA report — v1.4.0-beta.1

Test command: `npm test` (Node.js built-in `node:test`).

Automated coverage includes:
- Financial mapping/alias recognition, independent operation categories and informative review-only status.
- Exact minor-unit ledger differences and threshold logic.
- Invalid amount rejection, duplicate rows and missing fields.
- UTF-8 and Windows-1251 CSV and quoted multi-line field handling.
- CSV delimiter detection with quoted commas and decimal commas.
- Reject duplicate headers and unrepresentable fractional cents.
- Formula-injection defense for text fields, preserving true negative numeric fields.
- Public SEO page canonical elements and nonduplicated titles.
- Account registration/login, session cookie and organization creation.
- Same-user data persistence, exact source duplicate detection and report deletion.
- Cross-organization access denial for both report listing and report details.
- XLSX import preview, XLSX download, CSV download.
- Reject cross-origin mutation, invalid currency and malformed XLSX input.

Historical v1.3 result: 33 passed / 0 failed. Latest v1.4 result: **43 passed / 0 failed**, verified by `npm test`.

Additional v1.2 automated tests:
- Standalone noindex legal pages have distinct content.
- Forged `Host` + hostile `Origin` cannot bypass CSRF origin verification.
- Review history tracks two revisions and cannot be read by another tenant.
- Export includes review history, deleting a report cascades history deletion.
- Account deletion fails on wrong password and revokes the session.
- Duplicate warning discloses that candidates remain included in financial totals.

Attempted Chromium/Playwright visual navigation in this environment, but browser navigation to localhost returned `ERR_BLOCKED_BY_ADMINISTRATOR` (environment restriction). No browser E2E is claimed.

Limitations: No live marketplace golden fixture, UI browser E2E and production load tests have been completed. A local Chromium environment blocked navigation, so a visual browser pass could not be completed here. **Do not say UI E2E passed.**

### Дополнительные проверки v1.3

- Анализ двух выгрузок по точному ID переводов, включая разные значения в копейках, отсутствующие переводы, дубли и некорректные строки.
- Дубли одного ID не смешиваются с однозначными совпадениями и не попадают в итог сопоставленных сумм.
- Подтверждена защита API сверки от неавторизованных запросов, чужой организации и постороннего Origin.
- Проверены CSV и XLSX-выгрузки новой сверки; данные такой сверки не сохраняются в таблице отчётов.
- Тест верной исходной строки CSV после многострочного поля.
- `npm test`: 33 passed, 0 failed.
- `node --check public/app.js` выполнен, но **браузерный E2E по-прежнему отсутствует**, навигация Chromium блокируется политикой песочницы (`ERR_BLOCKED_BY_ADMINISTRATOR`).

### v1.4 — grouped payouts and invalid-row safety

Regression coverage added for an explicitly confirmed common batch/settlement ID, one-to-many bank installments, many-to-one marketplace adjustments, potential partial settlements (warning-only), duplicate equal amount ambiguity, incomplete/malformed group rows, integer overflow, line provenance, exports, authorization and required explicit group acknowledgement. Payout file input is now enforced server-side at 2.4 MB per source; ordinary report imports remain capped at 5 MB.

The recorded package run passed **43 / 43** tests; rerun `npm test` after making any changes. Chromium browser navigation was attempted again in this environment and failed with `net::ERR_BLOCKED_BY_ADMINISTRATOR` at localhost. A real UI E2E remains **unverified**.
