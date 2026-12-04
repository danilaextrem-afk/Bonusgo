> Current release: v1.18 AURORA. See `docs/V1_18_STATIC_BINARY_SAFETY.md` and `HANDOFF-FOR-CODEX.md`.

# SELLERGUARD v1.16 AURORA

Защита деплоя: отдельный бакет `sellerguard-*`, отказ от лишних аргументов, 4 новых теста. Подробнее: `docs/V1_16_DEPLOY_GUARD.md`. Публикация не выполнялась.

# SELLERGUARD v1.15 AURORA

**YDB Serverless**: added safe connection diagnostics and fail-closed storage check; production YDB persistence is **not implemented**. See [`docs/V1_15_YDB_SERVS.md`](docs/V1_15_YDB_SERVS.md). Do not upload real reports or use a previously exposed SA private key.

Run `npm test` and `npm run prepare:yandex`. `npm run check:ydb` validates YDB connection settings offline; `npm run check:ydb -- --live` is an explicit opt-in and requires a separately configured authenticated YDB CLI.

---

# SELLERGUARD v1.14 AURORA — Yandex Cloud deployment preparation

**Status:** static public showcase ready for owner-controlled publication in Yandex Object Storage (not deployed). Backend and real uploads remain private and disabled in the public release.

- `npm run prepare:yandex`: regenerate public site and run content/link checks.
- `bash scripts/deploy-yandex-static.sh BUCKET`: dry run (requires configured AWS-compatible CLI).
- `SELLERGUARD_PUBLISH_CONFIRM=BUCKET bash scripts/deploy-yandex-static.sh BUCKET --publish`: explicit opt-in upload of *only* the static showcase.
- `docs/V1_14_YANDEX_FREE_TIER.md`: Yandex account setup, free tier constraints and HTTPS checklist.
- 404 root link corrected for Yandex `website.yandexcloud.net/<bucket>/...` URLs.

Do not publish the source ZIP in Object Storage, activate payment services, or collect real reports.

---

# SELLERGUARD v1.11 AURORA Beta — актуальная проверенная сборка

**Статус:** локальная тестовая версия, не готова к загрузке конфиденциальных отчётов клиентов и реальным платежам.

В новой версии улучшена целостность CSV и проверка валюты сумм:

- CSV с NUL и управляющими символами отклоняются, а не очищаются с риском подмены ID.
- Декодирование UTF-8 строгое (без невидимой подмены повреждённых байтов), поддержаны UTF-16LE и Windows-1251.
- В интерфейсе импорта доступен выбор кодировки и отображается фактически применённая кодировка.
- При автоматическом распознавании Windows-1251 требуется вручную подтвердить его перед сохранением/сверкой.
- Обозначения RUB/BYN/₽/Br в финансовых ячейках проверяются относительно валюты выбранного отчёта; чужая валюта исключается из расчётов.
- Ложные суммы вида `1RUB2` и значения с несколькими обозначениями валют отклоняются.
- Добавлены независимые API-тесты для кодировок, защищающие действующий rate limit.

**Проверки:** `npm test` — 80/80; `npm run build:showcase` — 12 статических страниц, noindex; `node --check` — сервер, приложение и движок.
Браузерный Playwright E2E в текущей среде заблокирован политикой доступа к localhost, его успешность **не подтверждена**.

Полный список изменений: `docs/V1_11_RELEASE.md`. План следующих работ: `HANDOFF-FOR-CODEX.md`.

---

# SELLERGUARD v1.10 AURORA Beta — latest verified source

This update makes transfer reconciliation more conservative in the presence of incomplete or malformed bank/marketplace exports.

- Records with missing/overlong transfer IDs are tracked as **unassigned**.
- An apparently one-sided transfer becomes **ambiguous**, not "absent in bank/registry", when the opposite file contains unassigned-ID rows that could correspond to it.
- A transfer row with extra populated columns is rejected as structurally shifted; its known ID is marked ambiguous and excluded from automatic paired totals.
- UI now shows unassigned-ID counts and a warning, including original CSV line numbers in the issue list.
- Financially matched rows unaffected by malformed unrelated rows remain matched.
- New regression and API tests added. 69/69 passing on Node 22 in the authoring environment.
- Commercial launch blockers remain: real anonymized WB/Ozon export format validation, review of legal/privacy terms and hosting, payments integration/approval, independent security assessment.

Read `docs/V1_10_RELEASE.md` and `HANDOFF-FOR-CODEX.md` for continuation instructions.

---

# SELLERGUARD v1.9 Beta — latest release

The full web SaaS beta (Node.js 22+, built-in SQLite, CSV/XLSX, deterministic reconciliation) now includes account session security and safer production defaults. Read **docs/V1_9_RELEASE.md** before starting.

- `npm test` — all 63 automated tests passed at packaging time.
- `npm start` — local beta; `http://localhost:3000` (unless `PORT` is configured).
- `NODE_ENV=production npm start` — read-only synthetic public showcase by default.
- `npm run build:showcase` — static SEO preview, kept `noindex` until a domain and legal details are approved.

**Do not upload real bank statements or launch commercial billing yet.** The active database is not encrypted; email verification, payment contracts and independent security audit remain outstanding.

---

# SELLERGUARD AURORA v1.8 (beta)

## Что нового в v1.8 — осторожное распознавание форматов WB/Ozon

- `src/report-profile.js`: отдельная проверка характерных заголовков отчётов Wildberries и Ozon, с оценкой `high` / `weak` / `mixed` / `unknown`. Для высокой уверенности нужны минимум два характерных признака; это **не доказательство подлинности документа**.
- `/api/upload/preview` возвращает `profile`: распознанную площадку, факторы, предупреждения и предложенные поля.
- Загрузка в режиме анализа операций блокируется кодом HTTP 422 при уверенном противоречии между шаблоном и площадкой, выбранной пользователем. Универсальная ручная сверка `ledger` по-прежнему возможна.
- В кабинете отображаются признаки формата, предупреждения и качество импортированных данных. В `reports.quality` и доказательном JSON-протоколе сохраняются полнота импорта и причины для ручной проверки.
- Проверено **56 автоматических тестов из 56** (Node.js 22). Chromium/Playwright блокирован политикой среды для localhost и `file://`, поэтому полноценный браузерный E2E не засчитан.

**Критически важно:** новые правила определяют лишь *похожесть заголовков*. Они не заменяют независимые сверки с официальными отчётами и банковскими выписками. Хранение реальных коммерческих и персональных данных в этой бета-версии запрещено до завершения аудита безопасности и законности.


**Previously added in v1.7:** read-only public showcase mode; SHA-256 evidence packets and independent verification; currency checks; safe static site. See [v1.7 release notes](docs/V1_7_RELEASE.md) and [safe showcase deployment](docs/DEPLOY_SHOWCASE.md).

**No public site or paid subscriptions have been activated; no real client financial reports should be uploaded yet.**

**Дизайн AURORA:** собственная палитра с фиолетовым и синим акцентами, обновлённый сайт и интерфейс демо. Не связано с Wildberries или Ozon официальным партнёрством.

# Исходный проект — серверная бета с финансовым движком

A runnable, dependency-free (Node.js 22+) website + API + seller financial-report analysis engine for Wildberries and Ozon merchants. Russian UI, market-facing content for Russia and Belarus, CSV/XLSX imports and exports, tenant-isolated report history. Version 1.6 introduces the Aurora visual redesign inspired by the violet and cobalt color families, with updated branding and a one-file offline demo preview.

**Status: functional beta — NOT cleared for publicly collecting real financial, confidential, or personal data, nor for accepting payments.** See [production blockers](docs/PRODUCTION_BLOCKERS.md). Do not present this as a certified audit, official Wildberries/Ozon integration, or proven marketplace debt recovery solution.


## Безопасная статическая версия сайта

В каталоге `static-showcase/` находится готовая статическая витрина с 12 страницами, собственным дизайном AURORA, SEO-текстами, калькулятором и демо с **встроенными вымышленными данными**. Она не требует Node.js или БД, не принимает пользовательские файлы и не проводит платежи. Можно открыть `static-showcase/index.html` локально после распаковки ZIP.

Пересборка: `npm run build:showcase`. По умолчанию статические страницы защищены `noindex` и `robots.txt Disallow: /`, поскольку домен, юридические сведения и готовность реальной публикации не подтверждены. Только после необходимых проверок можно задать `SITE_URL=https://ВАШ-ДОМЕН` и `SEO_READY=1` при сборке, после чего появятся sitemap и канонические URL. Никакие позиции в поиске не гарантируются.

При проверке в этом окружении Chromium заблокировал обращения к localhost (`ERR_BLOCKED_BY_ADMINISTRATOR`); наличие 50 успешных тестов **не означает**, что проведены полноценные браузерные E2E.

## Local launch

1. Install Node.js 22 or newer.
2. Extract the ZIP into a folder.
3. Execute `npm test` to run automated checks.
4. Execute `npm start`.
5. Open `http://localhost:3000`. Visit `http://localhost:3000/demo` for a working, no-login public demo based solely on synthetic data.
6. Register with an email and password of at least 12 characters; create a RU/BY organization.
7. Choose **Импорт отчёта → Попробовать демонстрационный CSV**.

No `npm install` required: there are no external runtime packages. `node:sqlite` is available on Node 22+, but is experimental on some Node versions. Data is persisted in `data/sellerguard.sqlite` locally. Do **not** commit this database to a public repository.

## Configuration

Copy `.env.example` settings into your server environment (Node does not automatically read `.env` files). Variables:

- `PORT`: HTTP port (default 3000)
- `DB_PATH`: path to private SQLite file, preferably on persistent secured disk
- `PUBLIC_URL`: canonical public origin, e.g. `https://example.com`
- `NODE_ENV`: use `production` only behind correctly configured HTTPS/TLS reverse proxy

In production, cookies use `Secure`. HTTP-only deployments therefore cannot support working sessions with `NODE_ENV=production`. Configure a real HTTPS domain, appropriate reverse proxy and backups first.

## Website preview and deployment

The self-contained `SELLERGUARD-DEMO-OFFLINE.html` (delivered separately alongside the ZIP) provides a clickable demo without any local server. It contains a snapshot of synthetic analytics, not live processing or account signup.

The runnable website includes `/demo` with data calculated server-side and `/app` for authenticated workflows. See [site release details](docs/SITE_RELEASE.md). A `Dockerfile` is included as a deployment starting point; it is **not** proof of production readiness.

## Working functionality

- Public marketing website, with an explicitly illustrative design preview (fake demo numbers are labeled)
- Independent server-rendered SEO pages for Wildberries/Ozon, Russia/Belarus, tariffs, background and a free unit margin calculator
- Registration, login/logout, scrypt password hashes, HttpOnly same-site session tokens hashed in the database
- One FREE tenant per account, protected tenant ownership verification
- CSV import (UTF-8, CP1251 and UTF-16 LE detection), XLSX import (ordinary unencrypted OOXML)
- Column mapping preview and sheet selection; 5MB file and 20k-row engine caps
- Marketplace operation *classification and review signals*, without inventing debt from unrelated accounting figures
- Ledger mode: literal `expected - actual` difference, using integer kopecks
- Duplicate-file detection, explicit possible-duplicate row warnings, row-level errors, audit events and report deletion
- CSV/XLSX export and browser print/PDF dialog
- Review notes for flagged rows with tamper-evident chronological activity records (not cryptographically signed) and per-report history view
- Account JSON export (including review history), password-confirmed removal of live database records
- Separate noindex legal information pages expressly marked as drafts; NOT approved legal documentation
- Stricter cross-origin mutation protection without trusting user-supplied Host for authorization
- RUB/BYN separate currency labels and report storage (currency must be manually verified by the user)
- Responsive dashboard and built-in free plan: five saved reports
- Server-side CSP / no-sniff / frame restrictions, rudimentary rate limiting, unsafe CSV formula mitigation

## Intentional limitations

- This **does not** perform contractual debt reconciliation for all actual WB/Ozon report schemas or across bank statements.
- Uploaded report data is stored in SQLite as application JSON, **not independently encrypted at rest**. Never upload real customer PII or commercially sensitive files until the compliance/security work is done.
- No confirmed payment provider accounts or billing webhooks; PRO / BUSINESS are previews only.
- No password reset, email verification, team roles, async job queue, monitoring or scheduled backups.
- No official live marketplace API access.
- Printing a report uses the browser's Print / Save as PDF; it does not directly generate a server-side PDF download.
- Production load/performance, browser UI E2E and legal readiness remain unverified. The tests are not a guarantee of zero bugs.

Read the [financial methodology](docs/FINANCIAL_METHOD.md), [security and deployment blockers](docs/PRODUCTION_BLOCKERS.md), and [test report](docs/QA_REPORT.md).

## Files

- `server.js` — HTTP API, secure HTTP headers, session auth, SQLite storage
- `src/engine.js` — delimited CSV and money parser
- `src/xlsx.js` — OOXML spreadsheet support
- `src/reconcile.js` — financial engine, mapping, flags, export
- `src/payouts.js` — exact/grouped payout matching with evidence and caution flags
- `src/seo.js` — independently rendered search pages
- `src/legal.js` — draft legal disclosures (noindex)
- `public/index.html`, `public/style.css`, `public/app.js` — marketing site and interactive workspace
- `public/calculator.js` — client-side unit margin calculator
- `tests/` — calculations and API integration tests

## Product plan

1. Validate separate real WB weekly / detail, Ozon accrual / realization files using **owner-supplied, anonymized historical samples**; implement versioned source-specific schemas, reconciliation to payout statements and provenance.
2. Production-grade data security, password recovery, email verification, retention/deletion tooling, encryption/backup strategy, localized personal-data rules and contracts.
3. Approved merchant billing (Robokassa or suitable equivalent for RU; separately verify BY receiving capability), no real billing until provider KYC passes.
4. Hosted service (TLS, domain, monitoring, scaling and recovery), verify browser E2E on desktop/Android.
5. Yandex Webmaster / Google Search Console verification, indexability and eventual traffic/conversion measurement.

Useful official documentation: [Wildberries detail report](https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-fimancial-reports-detalization), [WB general report](https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-general-financial-report).

## Новое в v1.2 (для Дюбы / Codex / владельца)

1. У спорных операций можно вести хронологию ручной проверки с комментариями; изменения сохраняются в отдельной таблице `report_review_history`.
2. Защита CSRF больше не принимает пользовательский HTTP Host как доверенную альтернативу `PUBLIC_URL`.
3. Юридические страницы `/privacy` и `/terms` доступны отдельно; это **черновики**, а не готовая оферта.
4. Возможные повторы строк помечаются явно и остаются в суммах до подтверждения человеком: автоматически отбрасывать их было бы опасно.
5. Экспорт аккаунта включает историю разборов. Удаление требует пароль и стирает активные записи; для резервных копий нужна отдельная политика.

**Перед передачей клиентам** обязательно провести юридическую проверку, валидацию финансового движка на реальных обезличенных отчётах WB/Ozon и полноценный браузерный E2E. Провести эти проверки только на демонстрационных данных недостаточно.

## Новое в v1.3 (предыдущая версия) — сверка банковских выплат

- В рабочем пространстве появилось **«Сверка выплат с банком»** — двухфайловый анализ реестра переводов маркетплейса и банковской выписки.
- Обрабатываются CSV или XLSX. Пользователь самостоятельно выбирает **ID перевода** и **сумму** для каждого файла, а также общую валюту RUB/BYN.
- Поиск совпадений — только по одинаковому ID в двух файлах. Идентификаторы с повторами в любой стороне получают статус `ambiguous`: никаких автоматических пар и искусственно завышенных «долгов».
- Из общей разницы учитываются **только однозначно спаренные** операции. Отдельно выводятся отсутствующие с каждой стороны, ошибки сумм и неоднозначности.
- Экспорт результата доступен в CSV и XLSX; в ZIP включена демонстрационная пара файлов в `public/demo-payout-marketplace.csv` и `public/demo-bank.csv`.
- Для текущей бета-версии API принимает **не более 5000 строк и 2,4 МБ на каждый файл**, два файла суммарно укладываются в лимит JSON-запроса.
- Это **однократная сверка в памяти**. Банковские файлы и результаты не сохраняются в SQLite; пользователь сам может выгрузить результат. При этом инфраструктура сервера, сеть и логи требуют отдельной проверки перед обработкой реальных данных.
- Исправлен учёт номеров физических строк для CSV с переносами внутри кавычек; ошибки привязываются к корректной строке источника.
- **33 автоматических теста** в v1.3 прошли, включая новый модуль, API, доступы организаций, выгрузку и корректность копеек. Браузерный E2E не заявляется (Chromium в окружении блокирует навигацию).

### Важные ограничения

Идентификаторы должны относиться к **одним и тем же переводам**. Если банк не выводит общие ID с маркетплейсом, алгоритм **не может корректно сопоставить операции**. Строгий режим v1.3 не учитывал частичные платежи; в v1.4 добавлена явно подтверждаемая группировка по общему ID, но несвязанные периоды, комиссии банков и распределение выплат по заказам без общего ID по-прежнему не устанавливаются автоматически. Это инструмент предварительного контроля, а не бухгалтерское заключение. Реальные клиентские выписки пока не загружайте.

## v1.4 Beta — grouped and partial payout review

A new **opt-in** reconciliation mode is available under «Сверка выплат с банком → Режим сопоставления → По общему ID расчётной пачки». One marketplace settlement can map to two or more bank credit rows (or several explicitly named marketplace statement lines can map to a single bank row) as long as both sides contain the same truthful batch identifier. The default unique-ID mode is preserved unchanged. Group mode requires an explicit on-screen acknowledgement.

- Integer-kopek/byr-cent totals; no approximation or implicit date/amount matching.
- Repeated equal amounts within one source group and invalid monetary lines produce **ambiguous** results excluded from paired totals. Those might still be legitimate separate payments; they require manual review.
- A smaller positive bank total can produce `possible_partial`, a hypothesis that **never means proven debt**.
- CSV and XLSX exports include raw source line numbers and each source's group line counts.
- Demonstration files `public/demo-grouped-marketplace.csv` and `public/demo-grouped-bank.csv` exercise split payments and ambiguity without using anyone's data.
- Maximum **2.4 MB per source** for the two-file payout comparison is enforced in the API; 5 MB remains the limit of ordinary report imports.

### Current verification and blockers

Run `npm test` after extraction to see the actual test count and failures, if any. Browser-based E2E was attempted but blocked by sandbox policy. Payment checkout, real publisher-hosted deployment, independent security review, legal review, personal data handling clearance and real WB/Ozon historical samples remain outstanding. Do **not** upload identifiable client reports or run commercial subscriptions on this beta.

JSON evidence export (v1.4) includes the source file names, reconciliation method, computed summary, all pairing results, input line references, malformed-row issues, and limitations. It does **not** include the original raw bank statements. Preserve source documents privately if they are needed for external audit.

## New in 1.5

- Public read-only multi-panel website at `/demo`: financial overview, operation reviews, payout matching.
- Actual backend demo endpoints use only synthetic CSV fixtures; no passwords or financial files required.
- Search/filter operations, expandable evidence rows, exact/grouped payout mode, JSON evidence and CSV export.
- Marketing website CTA and SEO content link to interactive demo; the public sitemap includes it.
- Standalone offline HTML preview generated from the same synthetic fixtures, plus Dockerfile and deployment handoff.
- Public payment processing and full production security review are NOT complete.

## v1.13 — Yandex Cloud preview readiness

The Yandex Object Storage preview deployment guide is in `docs/V1_13_YANDEX_CLOUD.md`. Run `npm run build:showcase && npm run audit:yandex` before publishing. This does **not** deploy the backend or enable payments, user accounts or real financial uploads.


## v1.17 static URL safety

Static link audit now rejects JavaScript/data/blob/file URLs, protocol-relative and backslash URLs, and unsupported custom schemes. The preview favicon uses a local SVG asset instead of an embedded data URL. Five regression tests added. No cloud account accessed.


## v1.19 remote stale-object guard
Publication checks for obsolete files with read-only `aws s3 sync --dryrun --delete` and refuses to publish until manually reviewed. No delete is executed. See `docs/V1_19_REMOTE_STALE_GUARD.md`.

## v1.23 AURORA security update

Static preview indirect-network audit: see `docs/V1_23_INDIRECT_NETWORK_GUARD.md` and `HANDOFF-v1.23.md`. This is an offline safety check, not a deployed CSP or a substitute for a security review.

## v1.24 security stage
Static preview now generates per-page CSP with hashed inline scripts; see docs/V1_24_CSP.md and HANDOFF-v1.24.md. Browser and HTTP-header validation remain outstanding.

## v1.25 security headers
Offline HTTP header reference: `docs/SECURITY_HEADERS_REFERENCE.json`; see `docs/V1_25_SECURITY_HEADERS.md`. This is not deployed.

## v1.26 — strict JSON boundary
The server requires `Content-Type: application/json` for JSON API writes and rejects malformed UTF-8 bytes without replacement. See `HANDOFF-v1.26.md` for security scope and verification.


## v1.27 — Tenant isolation regression
Добавлены четыре HTTP-интеграционных теста доступа между двумя организациями. Подробнее: `HANDOFF-v1.27.md`.

### v1.28 AURORA
Four new concurrent API regression tests, including isolated simultaneous duplicate-import testing. See `HANDOFF-v1.28.md`. No live YDB or public deployment.

## v1.32 — local HTTP smoke

After `npm run prepare:yandex`, run `npm run smoke:http`. This launches a temporary localhost-only server and checks exported index routes, local assets, CSP and noindex over HTTP. This is **not** Chromium/Playwright E2E; browser testing remains unverified in the restricted environment. See `HANDOFF-v1.32.md`.
