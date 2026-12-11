#!/usr/bin/env bash
# scripts/db-backup.sh            D1 production → $BACKUP_DIR/d1-<giờ>.sql.gz → Postgres $PGDATABASE, rồi chép sang $PG_DEV_DATABASE
# scripts/db-backup.sh --local    như trên nhưng lấy D1 local (.wrangler/state)
# scripts/db-backup.sh <file.sql[.gz]>   nạp một bản export có sẵn
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
die() { echo "db-backup: $*" >&2; exit 1; }

[ -f .env ] || die "thiếu $root/.env (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE, PG_DEV_DATABASE, BACKUP_DIR)"
set -a; . ./.env; set +a
: "${PGDATABASE:?}" "${PG_DEV_DATABASE:?}" "${BACKUP_DIR:?}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
dump=$tmp/d1.sql

case "${1:-}" in
  "")
    env_file="${SPAMCHECK_ENV_FILE:-$HOME/.config/spamcheck/.env.deploy}"
    [ -f "$env_file" ] || die "thiếu $env_file"
    set -a; . "$env_file"; set +a
    name=${D1_DATABASE_NAME:-spamcheck}
    id=${D1_DATABASE_ID:-$(npx wrangler d1 list --json | jq -r --arg n "$name" '.[] | select(.name == $n) | .uuid' | head -1)}
    [ -n "$id" ] || die "không thấy D1 '$name' trên Cloudflare"
    jq -n --arg n "$name" --arg id "$id" '{name: "spamcheck-backup", d1_databases: [{binding: "DB", database_name: $n, database_id: $id}]}' >"$tmp/wrangler.json"
    npx wrangler d1 export DB --remote --config "$tmp/wrangler.json" --output "$dump" >/dev/null
    label=prod
    ;;
  --local)
    npx wrangler d1 export DB --local --output "$dump" >/dev/null
    label=local
    ;;
  *)
    [ -f "$1" ] || die "không thấy file $1"
    case "$1" in *.gz) gzip -dc "$1" >"$dump" ;; *) cp "$1" "$dump" ;; esac
    label=""
    ;;
esac

if [ -n "$label" ]; then
  out="$BACKUP_DIR/d1-$label-$(date +%Y%m%d-%H%M%S).sql.gz"
  gzip -c "$dump" >"$out"
  chmod 600 "$out"
  find "$BACKUP_DIR" -name "d1-$label-*.sql.gz" -mtime +30 -delete
  echo "export: $out"
fi

ensure_db() {
  [ "$(psql -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = '$1'")" = 1 ] || createdb "$1"
}

ensure_db "$PGDATABASE"
python3 "$root/scripts/d1_to_pg.py" "$dump" | psql -q -d "$PGDATABASE" >/dev/null
psql -q -d postgres -c "DROP DATABASE IF EXISTS \"$PG_DEV_DATABASE\" WITH (FORCE)" -c "CREATE DATABASE \"$PG_DEV_DATABASE\" TEMPLATE \"$PGDATABASE\""
echo "postgres: $PGDATABASE + $PG_DEV_DATABASE @ $PGHOST:$PGPORT"
