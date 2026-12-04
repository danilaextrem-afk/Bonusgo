#!/usr/bin/env bash
# Safe, opt-in deployment of the *static-only* SELLERGUARD showcase.
# Usage: bash scripts/deploy-yandex-static.sh <dedicated-bucket> [--publish]
# Without --publish: AWS CLI dry-run. Publishing additionally requires an exact confirmation env var.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUCKET="${1:-}"
MODE="${2:-}"
if [[ ! "$BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || [[ "$BUCKET" == *..* ]] || [[ "$BUCKET" == *.-* ]] || [[ "$BUCKET" == *-.* ]]; then
 echo "Ошибка: передайте DNS-совместимое имя отдельного бакета SELLERGUARD (3–63 символа)." >&2; exit 2
fi
if [[ -n "$MODE" && "$MODE" != "--publish" ]]; then echo "Режим: без второго аргумента (dry-run) или --publish." >&2; exit 2; fi
# Never allow a generic bucket name: an accidental target could expose or overwrite
# unrelated customer content. This script is reserved for a dedicated showcase bucket.
if [[ "$BUCKET" != sellerguard-* ]]; then
 echo "Ошибка: бакет должен начинаться с sellerguard- и быть выделен только для публичного демо." >&2
 exit 2
fi
# Reject unexpected arguments instead of silently ignoring them.
if (( $# > 2 )); then echo "Ошибка: слишком много аргументов." >&2; exit 2; fi
cd "$ROOT"
node scripts/verify-yandex-static.mjs
node scripts/audit-static-links.mjs
if ! command -v aws >/dev/null; then
 echo "AWS CLI не установлен. Установите awscli и задайте учётные данные через AWS_PROFILE или окружение (не в исходном коде)." >&2
 exit 3
fi
ARGS=(--endpoint-url https://storage.yandexcloud.net s3 sync "$ROOT/static-showcase/" "s3://$BUCKET/"
  --no-progress --exclude '*' --include '*.html' --include '*.css' --include '*.js'
  --include '*.svg' --include '*.csv' --include '*.txt' --include '*.xml')
# Read-only remote inventory: --delete is used ONLY with --dryrun.
# This detects stale objects without ever granting this script a delete operation.
if [[ "$MODE" == "--publish" ]]; then
 if [[ "${SELLERGUARD_PUBLISH_CONFIRM:-}" != "$BUCKET" ]]; then
  echo "Публикация запрещена: задайте SELLERGUARD_PUBLISH_CONFIRM равным точному имени бакета." >&2
  exit 4
 fi
 echo "Проверяю устаревшие файлы в бакете без изменений..."
 PREFLIGHT="$(aws "${ARGS[@]}" --dryrun --delete)" || { echo "Не удалось проверить содержимое бакета; публикация отменена." >&2; exit 5; }
 if printf '%s\n' "$PREFLIGHT" | grep -Eiq '^[[:space:]]*\(dryrun\)[[:space:]]+delete:[[:space:]]+s3://'; then
  echo "Публикация остановлена: в бакете есть устаревшие объекты. Удалите их вручную после проверки:" >&2
  printf '%s\n' "$PREFLIGHT" | grep -Ei '^[[:space:]]*\(dryrun\)[[:space:]]+delete:[[:space:]]+s3://' >&2
  exit 5
 fi
fi
if [[ "$MODE" != "--publish" ]]; then
 echo "Пробный запуск: изменений в Yandex Object Storage не будет."
 ARGS+=(--dryrun)
else
 if [[ "${SELLERGUARD_PUBLISH_CONFIRM:-}" != "$BUCKET" ]]; then
  echo "Публикация запрещена: задайте SELLERGUARD_PUBLISH_CONFIRM равным точному имени бакета." >&2
  exit 4
 fi
 echo "Публикую ТОЛЬКО публичные файлы static-showcase в бакет $BUCKET."
fi
aws "${ARGS[@]}"
echo "Готово. Настройка статического хостинга, public-read, HTTPS и проверка URL выполняются отдельно в Yandex Cloud."
