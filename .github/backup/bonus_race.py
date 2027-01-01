"""Two real PostgreSQL sessions exercise the installed Daily Disco trigger."""
from concurrent.futures import ThreadPoolExecutor

# This runs inside a clone of the disposable restore. Only the source game
# events are fixture rows. No scoring function or trigger is replaced.
START = b"""
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='10s';
DO $$ BEGIN
 IF current_database()<>'ddtest_race' OR inet_server_addr() IS NOT NULL
    OR current_setting('listen_addresses')<>'' OR NOT EXISTS(SELECT FROM fixture.baseline WHERE awards=10640)
 THEN RAISE EXCEPTION 'Isolated clone required'; END IF;
 PERFORM set_config('request.jwt.claim.sub',md5('ddci-2-2')::uuid::text,true);
END $$;
"""

PREPARE = b"""
DO $$ DECLARE s record; d date:=akari_private.day_of(now()); BEGIN
 FOR s IN SELECT * FROM daily_disco_private.sources WHERE position<=5 ORDER BY position LOOP
   EXECUTE format('INSERT INTO %I.plays VALUES($1,$2,false,now(),null)',s.source)
     USING auth.uid(),d-CASE WHEN s.game='queens-star-battle' THEN 1 ELSE 0 END;
 END LOOP;
END $$;
COMMIT;
"""

SIXTH = b"""
INSERT INTO skyscrapers_private.plays VALUES(auth.uid(),akari_private.day_of(now()),false,now(),null);
DO $$ DECLARE deadline timestamptz:=clock_timestamp()+interval '8 seconds'; BEGIN
 IF EXISTS(SELECT FROM daily_disco_private.scores WHERE user_id=auth.uid())
 THEN RAISE EXCEPTION 'Early bonus'; END IF;
 -- Signal that the sixth event is pending. Require an actual lock wait.
 PERFORM pg_advisory_xact_lock(617,6);
 WHILE NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database()
        AND application_name='bonus_seventh' AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) LOOP
   IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'No overlap'; END IF;
   PERFORM pg_stat_clear_snapshot();
   PERFORM pg_sleep(0.02);
 END LOOP;
END $$;
COMMIT;
"""

SEVENTH = b"""
SET LOCAL application_name='bonus_seventh';
DO $$ DECLARE deadline timestamptz:=clock_timestamp()+interval '8 seconds'; BEGIN
 WHILE NOT EXISTS(SELECT FROM pg_locks WHERE locktype='advisory'
              AND classid=617 AND objid=6 AND granted) LOOP
   IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'Missing sixth event'; END IF;
   PERFORM pg_sleep(0.02);
 END LOOP;
END $$;
INSERT INTO akari_private.plays VALUES(auth.uid(),akari_private.day_of(now()),false,now(),null);
COMMIT;
"""

VERIFY = b"""
UPDATE akari_private.plays SET solved_at=solved_at WHERE user_id=auth.uid();
DO $$ BEGIN
 IF (SELECT cardinality(normal) FROM daily_disco_private.rounds WHERE user_id=auth.uid()) IS DISTINCT FROM 7
    OR (SELECT points FROM profile_metrics_private.earned_points
        WHERE user_id=auth.uid() AND game_id='daily-disco') IS DISTINCT FROM 1
    OR (public.disco_leaderboard_page('daily-disco','all')#>>'{me,score}') IS DISTINCT FROM '1'
    OR (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')<>3
    OR fixture.ordinary_digest() IS DISTINCT FROM (SELECT digest FROM fixture.baseline)
 THEN RAISE EXCEPTION 'Bonus or history mismatch'; END IF;
END $$;
ROLLBACK;
"""


def exercise_bonus(sql):
    def session(body):
        sql('ddtest_race', START + body)
    session(PREPARE)
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(session, [SIXTH, SEVENTH]))
    session(VERIFY)
