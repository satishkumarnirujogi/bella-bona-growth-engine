#!/usr/bin/env bash
# Builds a fresh scratch database on this machine: schema, sample data and one login per build.
# Usage: npm run db:local     (needs PostgreSQL 16+; deletes the scratch database and build roles first)
# ADMIN_URL is a local superuser. The schema itself is applied by a plain owner, as on Supabase.
set -euo pipefail; cd "$(dirname "$0")/.."
ADMIN_URL=${ADMIN_URL:-postgresql://postgres:postgres@localhost:5432/postgres}
[[ $ADMIN_URL =~ ^postgres(ql)?://[^@/]+@(localhost|127\.0\.0\.1)(:([0-9]+))?/[a-z_]+$ ]] || { echo "ADMIN_URL must point at this machine"; exit 1; }
host="localhost:${BASH_REMATCH[4]:-5432}"
run() { psql "$1" -Xq -v ON_ERROR_STOP=1 "${@:2}"; }

run "$ADMIN_URL" -c "drop database if exists bb_scratch with (force)" 2>/dev/null
for r in $(run "$ADMIN_URL" -Atc "select rolname from pg_roles where rolname ~ '^b[0-9]+_[a-z_]+$' or rolname in ('builds','builds_contacts','bb_owner') order by rolname = 'bb_owner'"); do
  run "$ADMIN_URL" -c "drop role $r"
done
run "$ADMIN_URL" -c "create role bb_owner login createrole password 'local'" -c "create database bb_scratch owner bb_owner"

owner="postgresql://bb_owner:local@$host/bb_scratch"
for f in supabase/migrations/*.sql supabase/sample_data.sql; do run "$owner" -1 -f "$f" >/dev/null; done

echo "# Local logins, ready for .env.local:"
for b in $(run "$owner" -Atc "select key from core.vocab where kind = 'build' order by key"); do
  run "$owner" -c "alter role $b login password 'local'"
  echo "DATABASE_URL_${b^^}=postgresql://$b:local@$host/bb_scratch"
done
echo "# Then run: DATABASE_URL=$owner tests/check.sh"
