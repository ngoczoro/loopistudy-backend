#!/usr/bin/env bash
# Dumps the production database to deploy/backups/, keeping the last 14 dumps.
# Run it daily from cron on the VM (deploy/README.md shows the line).
#
#   ./deploy/backup.sh
#   ./deploy/backup.sh restore deploy/backups/loopi-2026-12-02.sql.gz
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)
DB_NAME=$(grep -E '^DB_NAME=' .env | cut -d= -f2- | tr -d '"\r' || true)
DB_USER=$(grep -E '^DB_USER=' .env | cut -d= -f2- | tr -d '"\r' || true)
DB_NAME=${DB_NAME:-loopi_study}
DB_USER=${DB_USER:-postgres}
DIR=deploy/backups
mkdir -p "$DIR"

if [ "${1:-}" = "restore" ]; then
  file=${2:?Give the dump to restore}
  echo "Restoring $file into $DB_NAME (the current data will be replaced)..."
  gunzip -c "$file" | "${COMPOSE[@]}" exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 >/dev/null
  echo "✓ Restored"
  exit 0
fi

file="$DIR/loopi-$(date +%Y-%m-%d-%H%M).sql.gz"
"${COMPOSE[@]}" exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists | gzip > "$file"
ls -1t "$DIR"/loopi-*.sql.gz | tail -n +15 | xargs -r rm --
echo "✓ $file ($(du -h "$file" | cut -f1))"
