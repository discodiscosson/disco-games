#!/usr/bin/env bash
# Local-only performance rehearsal: two times the archived aggregate game/date mix,
# invented identities and skew, real solver calls, no production user rows copied.
# Requires the successful paused dd229 rehearsal in an offline Docker container.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
[[ $# == 1 && "$1" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || { echo "Usage: bash history-benchmark.sh LOCAL_OFFLINE_CONTAINER" >&2; exit 2; }
container="$1"
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$container")" == none ]]
[[ "$(docker inspect -f '{{.State.Running}}' "$container")" == true ]]
pg() { docker exec -i -u postgres "$container" psql -X -w -h /tmp -U supabase_admin -d dd229 -v ON_ERROR_STOP=1 "$@"; }

# Only aggregate game IDs, date bands and counts are read from the private backup.
# The COPY stream never contains a user ID, username, token, or an award key.
{
cat <<'SQL'
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL statement_timeout='240s';
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_database()<>'dd229' OR inet_server_addr() IS NOT NULL
 OR current_setting('server_version_num')::int/10000<>17
 OR current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id='00000000-0000-0000-0000-000000000231')
 OR EXISTS(SELECT FROM public.profiles WHERE user_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000231'::uuid)
 OR EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE user_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000231'::uuid)
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR EXISTS(SELECT FROM daily_disco_private.originals WHERE pg_get_functiondef(signature)<>installed)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='D')<>11
 OR NOT EXISTS(SELECT FROM daily_disco_private.release WHERE NOT enabled AND first_day='infinity')
 THEN RAISE EXCEPTION 'Expected the isolated, paused synthetic rehearsal database'; END IF;
END $$;
CREATE TEMP TABLE history_shape(game_id text, age_band int, awards bigint,
 PRIMARY KEY(game_id,age_band), CHECK(age_band IN (0,1,2)), CHECK(awards>0));
COPY history_shape FROM STDIN WITH (FORMAT csv);
SQL
docker exec -u postgres "$container" psql -X -w -q -h /tmp -U supabase_admin -d postgres \
 -v ON_ERROR_STOP=1 -c "COPY (
 SELECT game_id,CASE WHEN earned_at>=now()-interval '7 days' THEN 0
 WHEN earned_at>=now()-interval '30 days' THEN 1 ELSE 2 END AS age_band,count(*)
 FROM profile_metrics_private.earned_points WHERE game_id<>'daily-disco'
 GROUP BY 1,2 ORDER BY 1,2) TO STDOUT WITH (FORMAT csv);"
printf '\\.\n'
cat <<'SQL'
DO $$ BEGIN
 IF (SELECT count(DISTINCT game_id) FROM history_shape)<30
 OR (SELECT sum(awards) FROM history_shape) NOT BETWEEN 4000 AND 100000
 OR EXISTS(SELECT FROM history_shape s WHERE NOT EXISTS(
 SELECT FROM profile_metrics_private.games g WHERE g.game_id=s.game_id))
 THEN RAISE EXCEPTION 'Unexpected archived aggregate or game registry'; END IF;
END $$;

-- Remove the prior test identity only inside this transaction.
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000231';
SET LOCAL ROLE authenticated;
SELECT public.delete_my_account();
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM profile_metrics_private.earned_points)
 OR EXISTS(SELECT FROM public.profiles) THEN RAISE EXCEPTION 'Expected empty synthetic database'; END IF;
END $$;
CREATE TEMP TABLE load_users AS
 SELECT c,n,md5('dd-load229:'||c||':'||n)::uuid AS id,
 (ARRAY[1331,1093,620,520,400,300,230,175,140,105,80,65,55,45,35,25,20,11,10,9,8,7,6,5,4,3,2,2,2,2,2,2,2,2,2])[n] AS weight
 FROM generate_series(1,2)c CROSS JOIN generate_series(1,57)n;
INSERT INTO auth.users(id,is_anonymous)
 SELECT id,false FROM load_users;
INSERT INTO public.profiles(user_id,username,country_code)
 SELECT id,'Load229'||c||lpad(n::text,2,'0'),'SE' FROM load_users WHERE n<=35
 ON CONFLICT(user_id) DO NOTHING;
-- Double every archive aggregate bucket; distribute among invented skewed users.
WITH hist AS (
 SELECT game_id,age_band,row_number() OVER(ORDER BY md5(game_id||':'||age_band||':'||j)) AS rn
 FROM history_shape CROSS JOIN LATERAL generate_series(1,2*awards)j
), weights AS (
 SELECT id,weight,sum(weight) OVER(ORDER BY c,n) AS upper_weight,
 sum(weight) OVER() AS total_weight FROM load_users WHERE n<=35
), limits AS (
 SELECT id,floor((SELECT count(*) FROM hist)::numeric*(upper_weight-weight)/total_weight) AS lo,
 floor((SELECT count(*) FROM hist)::numeric*upper_weight/total_weight) AS hi FROM weights
)
INSERT INTO profile_metrics_private.earned_points(user_id,game_id,points,award_key,earned_at)
 SELECT l.id,h.game_id,1,jsonb_build_array('synthetic-load229',h.rn),
 now()-make_interval(days=>CASE h.age_band WHEN 0 THEN (h.rn%7)::int
 WHEN 1 THEN 7+(h.rn%23)::int ELSE 30+(h.rn%80)::int END)
 FROM hist h JOIN limits l ON h.rn>l.lo AND h.rn<=l.hi;
DO $$ BEGIN
 IF (SELECT count(*) FROM auth.users)<>114
 OR (SELECT count(DISTINCT user_id) FROM profile_metrics_private.earned_points)<>70
 OR (SELECT count(*) FROM profile_metrics_private.earned_points)<>(SELECT 2*sum(awards) FROM history_shape)
 THEN RAISE EXCEPTION 'Synthetic load shape mismatch'; END IF;
END $$;
SQL
# Use the actual, previously verified game RPC fixture helpers. Skip their empty
# database check and BEGIN because this transaction has its own stronger guard.
sed -n '/^create temp table cases/,$p' prepare.sql
cat <<'SQL'
SELECT pg_temp.prepare_moves(akari_private.day_of(now()));
DO $$ DECLARE who uuid; g text; h boolean; BEGIN
 FOR who IN SELECT id FROM load_users WHERE n<=35 ORDER BY c,n LOOP
  PERFORM set_config('request.jwt.claim.sub',who::text,true);
  SET LOCAL ROLE authenticated;
  FOREACH h IN ARRAY ARRAY[false,true] LOOP
   FOR g IN SELECT game FROM cases WHERE hard=h ORDER BY game LOOP
    PERFORM pg_temp.play(g,h);
   END LOOP;
  END LOOP;
  RESET ROLE;
 END LOOP;
END $$;
DO $$ BEGIN
 IF (SELECT count(*) FROM profile_metrics_private.earned_points)<>(SELECT 2*sum(awards)+70*18 FROM history_shape)
 OR EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')
 THEN RAISE EXCEPTION 'Real solver fixture failed or unexpectedly awarded bonus'; END IF;
END $$;
SELECT 'LOAD_SHAPE' AS marker,
 (SELECT count(*) FROM auth.users) AS accounts,
 (SELECT count(DISTINCT user_id) FROM profile_metrics_private.earned_points) AS scorers,
 (SELECT count(DISTINCT game_id) FROM history_shape) AS archived_games,
 (SELECT 2*sum(awards) FROM history_shape) AS generated_history,
 (SELECT count(*) FROM profile_metrics_private.earned_points) AS ordinary_awards;
ANALYZE profile_metrics_private.earned_points;
ANALYZE public.profiles;
CREATE TEMP TABLE load_timings(metric text, sample int, ms numeric);
-- Preserve the actual coverage contract before modelling a complete month.
-- The archive can have incomplete total history (e.g. since Dec 19), so an
-- unavailable month is a valid response, not a query failure.
CREATE FUNCTION pg_temp.check_load_coverage() RETURNS void LANGUAGE plpgsql AS $$
DECLARE who uuid; covered date; today date:=(now() AT TIME ZONE 'UTC')::date;
 p text; expected text; actual text;
BEGIN
 SELECT id INTO STRICT who FROM load_users WHERE c=1 AND n=1;
 SELECT points_complete_from INTO STRICT covered FROM profile_metrics_private.coverage;
 PERFORM set_config('request.jwt.claim.sub',who::text,true);
 FOREACH p IN ARRAY ARRAY['day','week','month'] LOOP
  expected:=CASE WHEN covered IS NULL OR covered>date_trunc(p,today::timestamp)::date
                 THEN 'unavailable' ELSE 'ok' END;
  SET LOCAL ROLE authenticated;
  actual:=public.disco_leaderboard_page('overall',p)->>'status';
  RESET ROLE;
  IF actual IS DISTINCT FROM expected THEN
   RAISE EXCEPTION 'Coverage mismatch: % expected % got %',p,expected,actual;
  END IF;
  RAISE NOTICE 'Actual coverage: % = % (complete from %)',p,actual,covered;
 END LOOP;
 -- Only the synthetic benchmark transaction claims full monthly coverage.
 -- This exercises the full SQL path rather than measuring a fast rejection.
 UPDATE profile_metrics_private.games
 SET points_complete_from=least(points_complete_from,date_trunc('month',today::timestamp)::date)
 WHERE points_complete_from IS NULL OR points_complete_from>date_trunc('month',today::timestamp)::date;
 IF NOT EXISTS(SELECT FROM profile_metrics_private.coverage
 WHERE points_complete_from<=date_trunc('month',today::timestamp)::date)
 THEN RAISE EXCEPTION 'Synthetic monthly coverage setup failed'; END IF;
END $$;
CREATE FUNCTION pg_temp.measure_load() RETURNS void LANGUAGE plpgsql AS $$
DECLARE who uuid; d date:=tango_private.today(); draft text; res jsonb; t timestamptz;
 p text; i int; r int; elapsed numeric;
BEGIN
 SELECT givens INTO STRICT draft FROM tango_private.schedule WHERE day=d;
 FOR i IN 1..120 LOOP
  SELECT id INTO STRICT who FROM load_users WHERE c=1+(i%2) AND n=1+(i%35);
  PERFORM set_config('request.jwt.claim.sub',who::text,true);
  FOREACH p IN ARRAY ARRAY['day','week','month','all','snapshot','profile'] LOOP
   SET LOCAL ROLE authenticated;
   t:=clock_timestamp();
   IF p='snapshot' THEN res:=public.disco_mumla_snapshot();
   ELSIF p='profile' THEN res:=public.disco_profile_activity();
   ELSE res:=public.disco_leaderboard_page('overall',p);
    ASSERT res->>'status'='ok',p;
   END IF;
   elapsed:=extract(epoch FROM clock_timestamp()-t)*1000;
   RESET ROLE;
   ASSERT res IS NOT NULL,p;
   IF i>20 THEN INSERT INTO load_timings VALUES(CASE WHEN p='month' THEN 'month-modeled-coverage' ELSE p END,i,elapsed); END IF;
  END LOOP;
 END LOOP;
 i:=0;
 FOR who IN SELECT id FROM load_users WHERE n>35 ORDER BY c,n LOOP
  i:=i+1;
  PERFORM set_config('request.jwt.claim.sub',who::text,true);
  FOR r IN 0..1 LOOP
   SET LOCAL ROLE authenticated;
   t:=clock_timestamp();
   res:=public.disco_tango_write(d,r,draft,'{}',false);
   elapsed:=extract(epoch FROM clock_timestamp()-t)*1000;
   RESET ROLE;
   ASSERT res->>'status'='saved','ordinary save';
   IF i>4 THEN INSERT INTO load_timings VALUES('save-'||r,i,elapsed); END IF;
  END LOOP;
 END LOOP;
END $$;

-- Baseline: restore exactly the seven original read routines and keep bonus off.
-- The savepoint rolls back both the temporary DDL and all measured writes.
SAVEPOINT before_measure;
SET LOCAL ROLE postgres;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT original FROM daily_disco_private.originals ORDER BY signature LOOP EXECUTE f.original; END LOOP;
END $$;
RESET ROLE;
SELECT pg_temp.check_load_coverage();
SELECT pg_temp.measure_load();
SELECT 'LOAD_BASELINE' AS phase,metric,count(*) AS samples,
 round(percentile_cont(.5) WITHIN GROUP(ORDER BY ms)::numeric,3) AS median_ms,
 round(percentile_cont(.95) WITHIN GROUP(ORDER BY ms)::numeric,3) AS p95_ms
 FROM load_timings GROUP BY metric ORDER BY metric;
ROLLBACK TO before_measure;
RELEASE before_measure;

-- Active: 14 synthetic perfect days for every scoring account, in addition to
-- the exact same ordinary history. These are explicit load fixtures, not proof
-- of solved past games. Today's actual plays were completed while paused.
INSERT INTO daily_disco_private.preferences(user_id,games)
 SELECT id,daily_disco_private.defaults() FROM load_users WHERE n<=35;
INSERT INTO daily_disco_private.rounds(user_id,day,games,normal,hard)
 SELECT id,akari_private.day_of(now())-i,daily_disco_private.defaults(),
 daily_disco_private.defaults(),daily_disco_private.defaults()
 FROM load_users CROSS JOIN generate_series(1,14)i WHERE n<=35;
INSERT INTO profile_metrics_private.earned_points(user_id,game_id,award_key,points,earned_at)
 SELECT id,'daily-disco',jsonb_build_array(akari_private.day_of(now())-i,h),1,
 (akari_private.day_of(now())-i)::timestamp AT TIME ZONE 'UTC'
 FROM load_users CROSS JOIN generate_series(1,14)i CROSS JOIN (VALUES(false),(true))m(h) WHERE n<=35;
DO $$ DECLARE src name; BEGIN
 IF (SELECT count(*) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')<>1960
 OR EXISTS(SELECT FROM daily_disco_private.originals WHERE pg_get_functiondef(signature)<>installed)
 THEN RAISE EXCEPTION 'Active synthetic history or definitions mismatch'; END IF;
 FOR src IN SELECT source FROM daily_disco_private.sources UNION ALL
 SELECT hard_source FROM daily_disco_private.sources WHERE hard_source IS NOT NULL LOOP
  EXECUTE format('ALTER TABLE %I.plays ENABLE TRIGGER daily_disco',src);
 END LOOP;
END $$;
UPDATE daily_disco_private.release SET enabled=true,first_day=akari_private.day_of(now())-14;
ANALYZE profile_metrics_private.earned_points;
SELECT pg_temp.check_load_coverage();
SELECT pg_temp.measure_load();
SELECT 'LOAD_ACTIVE' AS phase,metric,count(*) AS samples,
 round(percentile_cont(.5) WITHIN GROUP(ORDER BY ms)::numeric,3) AS median_ms,
 round(percentile_cont(.95) WITHIN GROUP(ORDER BY ms)::numeric,3) AS p95_ms
 FROM load_timings GROUP BY metric ORDER BY metric;
ROLLBACK;
-- No synthetic load, active release or restored DDL may survive the transaction.
DO $$ BEGIN
 IF current_database()<>'dd229' OR inet_server_addr() IS NOT NULL
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id='00000000-0000-0000-0000-000000000231')
 OR (SELECT count(*) FROM profile_metrics_private.earned_points)<>20
 OR EXISTS(SELECT FROM daily_disco_private.release WHERE enabled)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='D')<>11
 THEN RAISE EXCEPTION 'Rollback verification failed'; END IF;
END $$;
SQL
} | pg
echo 'PASS: representative synthetic full-schema load and rollback'
