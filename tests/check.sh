#!/usr/bin/env bash
# Run before every merge:  DATABASE_URL=<owner connection, scratch database> tests/check.sh
# Add --accept-core after an approved, additive core change to record the new baseline.
set -euo pipefail; cd "$(dirname "$0")/.."; export LC_ALL=C
fail() { echo "FAIL $*"; exit 1; }

# 1. Build migrations run with only that build's rights
for f in supabase/migrations/*.sql; do
  n=$(basename "$f" .sql); n=${n#*_}
  case $n in
    core_*|core) ;;
    b[0-9]*) b=$(sed '/^ *--/d;/^ *$/d' "$f" | head -1 | sed -nE 's/^set role (b[0-9]+_[a-z_]+);$/\1/p')
      [ -n "$b" ] && [[ $n == "$b"_* ]] || fail "$f must start with: set role <its build>;"
      [ "$(grep -ciE '\b(re)?set +(local +|session +)?(role|session)' "$f")" = 2 ] && [ "$(sed '/^ *$/d' "$f" | tail -1)" = "reset role;" ] || fail "$f must end with reset role; and not switch roles in between" ;;
    *) fail "$f: name must be <timestamp>_core_<what>.sql or <timestamp>_<build>_<what>.sql" ;;
  esac
done
echo "ok   migrations stay inside their build"

# 2. On a branch named b3_creative/anything, only that build's files may change
branch=${BRANCH:-$(git branch --show-current 2>/dev/null || true)}
if [[ $branch =~ ^(b[0-9]+_[a-z_]+)/ ]]; then b=${BASH_REMATCH[1]}
  bad=$(git diff --name-only "${BASE:-main}...HEAD" | grep -vE "^(builds/$b/|app/$b/|supabase/migrations/[0-9]+_${b}_|package-lock\.json$)" || true)
  [ -z "$bad" ] || fail "branch $branch changes files outside $b:"$'\n'"$bad"
  echo "ok   branch only touches $b"
fi

# 3. No build imports another build's code
for d in builds/b[0-9]*/ app/b[0-9]*/; do b=$(basename "$d")
  bad=$(grep -rnE "(from|import|require)[ (]*['\"][^'\"]*b[0-9]+_[a-z_]+" "$d" --include='*.ts' --include='*.tsx' --include='*.js' --include='*.mjs' --exclude-dir=node_modules | grep -vE "['\"][^'\"]*(builds|app)/$b(/|['\"])" || true)
  [ -z "$bad" ] || fail "$b imports another build:"$'\n'"$bad"
done
echo "ok   builds do not import each other"

# 4. Core only ever grows
q() { psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
cur=$(q "select table_name||'.'||column_name||' '||udt_name||case when is_nullable='NO' then ' not null' else '' end||case when column_default is not null or is_identity='YES' then ' default' else '' end from information_schema.columns where table_schema='core'" | sort)
if [ "${1:-}" = --accept-core ]; then
  [ ! -f tests/core_baseline.txt ] || { gone=$(comm -23 tests/core_baseline.txt <(echo "$cur")); [ -z "$gone" ] || fail "not additive:"$'\n'"$gone"; }
  echo "$cur" > tests/core_baseline.txt; echo "ok   baseline recorded"
fi
gone=$(comm -23 tests/core_baseline.txt <(echo "$cur")); [ -z "$gone" ] || fail "core columns were removed or changed:"$'\n'"$gone"
new=$(comm -13 tests/core_baseline.txt <(echo "$cur"))
risky=$(echo "$new" | grep ' not null$' | grep -vF -f <(comm -13 <(cut -d. -f1 tests/core_baseline.txt | sort -u) <(echo "$new" | cut -d. -f1 | sort -u) | sed 's/$/./') || true)
[ -z "$risky" ] || fail "a new required column needs a default, or older builds break:"$'\n'"$risky"
[ -z "$new" ] || fail "new core columns are not in the baseline yet; run with --accept-core:"$'\n'"$new"
echo "ok   core matches the baseline"

# 5. Behaviour (rolled back afterwards)
psql "$DATABASE_URL" -Xq -f tests/behaviour.sql 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR): +/\1 /; s/^NOTICE //' | grep -E '^(ok|FAIL|ERROR)|FAIL' 
[ "${PIPESTATUS[0]}" = 0 ] || fail "behaviour tests"
echo "ALL CHECKS PASSED"
