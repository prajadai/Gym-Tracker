#!/usr/bin/env bash
# The PostgreSQL service in the recovery workflow is an isolated, empty database.
set -euo pipefail
: "${BACKUP_DATABASE_URL:?Missing backup source}" "${AGE_RECIPIENT:?Missing public encryption key}"
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [[ $(psql --no-psqlrc -At -v ON_ERROR_STOP=1 -d nextrep_drill -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')") != 0 ]]; then
  echo 'Restore destination must be empty' >&2
  exit 1
fi
pg_dump --dbname="$BACKUP_DATABASE_URL" --no-owner --no-acl -Fc -f "$tmp/snapshot"
age-keygen -o "$tmp/drill-identity" 2>"$tmp/keygen.log"
drill_recipient=$(age-keygen -y "$tmp/drill-identity")
age -r "$AGE_RECIPIENT" -r "$drill_recipient" -o nextrep.dump.age "$tmp/snapshot"
age --decrypt -i "$tmp/drill-identity" nextrep.dump.age |
  pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname=nextrep_drill
# Force reads of restored data and reject orphaned records.
psql --no-psqlrc -v ON_ERROR_STOP=1 -d nextrep_drill <<'SQL'
SELECT count(*) AS sessions FROM workoutsession;
SELECT count(*) AS sets FROM workoutset;
SELECT count(*) AS meals FROM meal;
DO $$ BEGIN
 IF EXISTS (SELECT FROM workoutset s LEFT JOIN workoutsession w ON w.id=s.session_id WHERE w.id IS NULL)
 OR EXISTS (SELECT FROM meal m LEFT JOIN "user" u ON u.id=m.user_id WHERE u.id IS NULL)
 THEN RAISE EXCEPTION 'Restored records failed ownership checks'; END IF;
END $$;
SQL
