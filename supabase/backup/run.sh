#!/usr/bin/env bash
# Saves the whole database into one file, restores it into an empty test database and compares every table.
# The file only counts as a backup when all row counts match.
#   SOURCE_URL=<owner connection> TEST_URL=<superuser of an empty PostgreSQL 17> supabase/backup/run.sh backup.dump
set -euo pipefail
file=${1:?name of the backup file}; : "${SOURCE_URL:?}" "${TEST_URL:?}"
[[ $TEST_URL =~ @(localhost|127\.0\.0\.1)[:/] ]] || { echo "TEST_URL must point at this machine"; exit 1; }
schemas=(core b0_console b1_leads b2_outreach b3_creative b4_inbound)

pg_dump "$SOURCE_URL" --format=custom --no-owner --no-privileges "${schemas[@]/#/--schema=}" --file="$file"

# The access rules name these logins, so an empty server needs them first.
for role in builds builds_contacts "${schemas[@]:1}"; do
  psql "$TEST_URL" -Xqc "do \$\$ begin if to_regrole('$role') is null then create role $role nologin; end if; end \$\$"
done
pg_restore --dbname="$TEST_URL" --no-owner --no-privileges --exit-on-error "$file"

counts() {
  psql "$1" -XAtqc "select format('select %L, count(*) from %I.%I;', schemaname || '.' || tablename, schemaname, tablename)
    from pg_tables where schemaname in ('core','b0_console','b1_leads','b2_outreach','b3_creative','b4_inbound') order by 1" | psql "$1" -XAtq
}
# Rows written while the backup ran would show up as a difference, so it runs at night.
diff <(counts "$SOURCE_URL") <(counts "$TEST_URL") || { echo "The restored copy differs from the database"; exit 1; }
echo "Backup restored and checked: $(counts "$TEST_URL" | wc -l) tables, $(counts "$TEST_URL" | awk -F'|' '{ n += $2 } END { print n }') rows"
