#!/usr/bin/env bash
# Full-schema retest using an already restored, EMPTY, disposable local clone.
# Never connect to a hosted database or run tests in a database containing real users.
# The container may hold a separate private backup database: every test targets dd229.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

if [[ $# -lt 1 || $# -gt 2 || ! "$1" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ || ( $# -eq 2 && "${2:-}" != --resume-restore ) ]]; then
  echo "Usage: bash rehearse-local.sh LOCAL_DISPOSABLE_CONTAINER [--resume-restore]" >&2
  exit 2
fi
container="$1"
resume="${2:-}"
for cmd in docker python3; do command -v "$cmd" >/dev/null; done
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$container")" == none ]] \
  || { echo "Refusing container with any external network access" >&2; exit 1; }
[[ "$(docker inspect --format '{{.State.Running}}' "$container")" == true ]] \
  || { echo "The isolated container must already be running" >&2; exit 1; }

# The restored cluster uses a Unix socket in /tmp. Run synthetic fixture setup
# as local admin, but run deployment SQL as the real function owner (postgres).
pg() {
  docker exec -i -u postgres "$container" psql -X -w -h /tmp -U supabase_admin -d dd229 \
    -v ON_ERROR_STOP=1 "$@"
}
owner_pg() {
  docker exec -i -u postgres "$container" psql -X -w -h /tmp -U postgres -d dd229 \
    -v ON_ERROR_STOP=1 "$@"
}
if [[ "$resume" != --resume-restore ]]; then
pg <<'SQL'
DO $$ BEGIN
 IF current_database()<>'dd229' OR inet_server_addr() IS NOT NULL
 OR current_setting('server_version_num')::integer/10000<>17
 OR current_setting('cron.launch_active_jobs',true)='on'
 OR to_regnamespace('daily_disco_private') IS NOT NULL
 OR to_regprocedure('public.disco_home_snapshot()') IS NULL
 OR to_regprocedure('public.disco_tango_write(date,integer,text,text[],boolean)') IS NULL
 THEN RAISE EXCEPTION 'Fresh isolated PostgreSQL 17 full-schema clone required'; END IF;
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.profiles)
 OR EXISTS(SELECT FROM profile_metrics_private.earned_points)
 THEN RAISE EXCEPTION 'Only an empty, sanitized clone is accepted'; END IF;
 IF queens_private.today() IS DISTINCT FROM akari_private.day_of(statement_timestamp())-1
 THEN RAISE EXCEPTION 'Unexpected Queens calendar'; END IF;
END $$;
SELECT version();
SQL

# The existing real-RPC fixtures are strictly guarded to dd229 and roll back.
# Stream prepare.sql plus the rest of the test as one psql session to preserve
# temporary functions/tables without copying puzzle solutions outside Docker.
prepared_test() {
  local f="$1"
  [[ "$(head -n 1 "$f")" == '\ir prepare.sql' ]]
  { cat prepare.sql; printf '\n'; tail -n +2 "$f"; } | pg
}

echo '=== Full-schema baseline benchmark ==='
pg < benchmark.sql
echo '=== Install disabled ==='
owner_pg < install.sql
pg <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM daily_disco_private.release WHERE NOT enabled AND first_day='infinity')
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='O')<>11
 THEN RAISE EXCEPTION 'Installation invariants failed'; END IF;
END $$;
SQL
owner_pg < schedule.sql
# Artificial activation for today's tests, exclusively on this isolated clone.
pg <<'SQL'
UPDATE daily_disco_private.release SET first_day=akari_private.day_of(statement_timestamp());
SQL
echo '=== All 18 real game RPC paths ==='
prepared_test flows.sql
echo '=== Rejections and invalid results ==='
prepared_test rejections.sql
echo '=== Calendar boundaries ==='
prepared_test boundaries.sql
echo '=== Parallel saves and customization ==='
python3 parallel_flows.py "$container"
echo '=== Full-schema active benchmark ==='
pg < benchmark.sql

# Create one genuinely completed synthetic round through real solver RPCs.
# The clone is disposable. This is intentionally committed for backup validation.
{ cat prepare.sql; printf '\n'; cat <<'SQL'
SELECT pg_temp.prepare_moves(akari_private.day_of(now()));
INSERT INTO auth.users(id,is_anonymous)
 VALUES('00000000-0000-0000-0000-000000000231',false);
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000231';
SET LOCAL ROLE authenticated;
DO $$ DECLARE g text; h boolean; BEGIN
 FOREACH h IN ARRAY ARRAY[false,true] LOOP
  FOR g IN SELECT game FROM cases WHERE hard=h ORDER BY game LOOP
   PERFORM pg_temp.play(g,h);
  END LOOP;
 END LOOP;
 ASSERT public.disco_mumla_snapshot()#>>'{daily_disco,stats,points}'='2';
END $$;
RESET ROLE;
COMMIT;
SQL
} | pg
fi

# Resume is allowed only after the committed synthetic round, never on a live
# backup or a partly installed/paused database. The same guard runs normally.
echo '=== Verify committed synthetic round ==='
pg <<'SQL'
SET search_path=pg_catalog;
DO $$ BEGIN
 IF current_database()<>'dd229' OR inet_server_addr() IS NOT NULL
 OR current_setting('server_version_num')::integer/10000<>17
 OR current_setting('cron.launch_active_jobs',true)='on'
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id='00000000-0000-0000-0000-000000000231')
 OR EXISTS(SELECT FROM public.profiles WHERE user_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000231'::uuid)
 OR EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE user_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000231'::uuid)
 OR (SELECT count(*) FROM profile_metrics_private.earned_points WHERE game_id<>'daily-disco')<>18
 OR (SELECT count(*) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')<>2
 OR (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco') IS DISTINCT FROM 2
 OR NOT EXISTS(SELECT FROM daily_disco_private.rounds WHERE user_id='00000000-0000-0000-0000-000000000231' AND cardinality(normal)=7 AND cardinality(hard)=7)
 OR NOT EXISTS(SELECT FROM daily_disco_private.release WHERE enabled)
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR EXISTS(SELECT FROM daily_disco_private.originals WHERE pg_get_functiondef(signature)<>installed)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='O')<>11
 THEN RAISE EXCEPTION 'Expected committed synthetic round in an isolated active clone'; END IF;
END $$;
SQL
echo '=== Restore synthetic full-schema backup ==='

# Restore a logical copy of the complete *test* schema and synthetic results.
# No production backup is read or written. Keep the dump local and mode 0600.
tmp="$(mktemp -d)"
restore_db="dd229_restore_$$_$(date +%s)"
created=false
cleanup() {
  if [[ "$created" == true ]]; then
    docker exec -u postgres "$container" dropdb -h /tmp -w -U supabase_admin --if-exists "$restore_db" >/dev/null 2>&1 || true
  fi
  rm -f -- "$tmp/fixture.dump"
  rmdir -- "$tmp" 2>/dev/null || true
}
trap cleanup EXIT
docker exec -u postgres "$container" pg_dump -h /tmp -w -U supabase_admin -d dd229 -Fc > "$tmp/fixture.dump"
test -s "$tmp/fixture.dump"
docker exec -u postgres "$container" createdb -h /tmp -w -U supabase_admin -T template0 "$restore_db"
created=true
docker exec -i -u postgres "$container" pg_restore -h /tmp -w -U supabase_admin -d "$restore_db" --exit-on-error < "$tmp/fixture.dump"
docker exec -i -u postgres "$container" psql -X -w -h /tmp -U supabase_admin -d "$restore_db" -v ON_ERROR_STOP=1 <<'SQL'
SET search_path=pg_catalog;
DO $$ BEGIN
 IF current_database() NOT LIKE 'dd229_restore_%' OR inet_server_addr() IS NOT NULL
 OR (SELECT count(*) FROM auth.users)<>1
 OR (SELECT count(*) FROM profile_metrics_private.earned_points WHERE game_id<>'daily-disco')<>18
 OR (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco') IS DISTINCT FROM 2
 OR NOT EXISTS(SELECT FROM daily_disco_private.rounds WHERE cardinality(normal)=7 AND cardinality(hard)=7)
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR EXISTS(SELECT FROM daily_disco_private.originals WHERE pg_get_functiondef(signature)<>installed)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='O')<>11
 OR has_schema_privilege('authenticated','daily_disco_private','USAGE')
 THEN RAISE EXCEPTION 'Full-schema test restore failed invariants'; END IF;
END $$;
SQL
echo '=== Verify pause and trigger isolation ==='
owner_pg < pause.sql
owner_pg < isolate-triggers.sql
pg <<'SQL'
DO $$ BEGIN
 IF EXISTS(SELECT FROM daily_disco_private.release WHERE enabled)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='D')<>11
 OR (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')<>2
 THEN RAISE EXCEPTION 'Pause/isolation invariant failed'; END IF;
END $$;
SQL
if [[ "$resume" == --resume-restore ]]; then
  echo 'PASS: resumed synthetic backup restore and rollback controls.'
else
  echo 'PASS: full-schema RPC rehearsal, test backup restore and rollback controls.'
fi
echo 'This verifies only the disposable clone. Google OAuth and real production backup are separate checks.'
