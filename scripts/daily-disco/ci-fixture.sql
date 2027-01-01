-- CI-only synthetic schema. Never use as a production schema or game solver.
\set ON_ERROR_STOP on
\if :{?dd_real_auth}
-- Actual GoTrue schema, initialized by the isolated Auth container before this file.
DO $$ BEGIN
 IF current_database() <> 'ddtest_auth' OR inet_server_addr() IS NOT NULL
 OR to_regclass('auth.users') IS NULL OR to_regprocedure('auth.uid()') IS NULL
 OR EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('daily_disco_private','fixture'))
 OR EXISTS (SELECT FROM auth.users)
 THEN RAISE EXCEPTION 'Fresh isolated real Auth database required'; END IF;
END $$;
CREATE SCHEMA fixture;
CREATE SCHEMA profile_metrics_private;
CREATE SCHEMA disco_boards_private;
CREATE SCHEMA daily_flags_private;
\else
DO $$ BEGIN
 IF current_database() <> 'ddtest_ci' OR inet_server_addr() IS NOT NULL
 OR EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('auth','daily_disco_private','fixture'))
 THEN RAISE EXCEPTION 'Fresh isolated CI database required'; END IF;
END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA fixture;
CREATE SCHEMA profile_metrics_private;
CREATE SCHEMA disco_boards_private;
CREATE SCHEMA daily_flags_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY, is_anonymous boolean NOT NULL DEFAULT false);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
\endif
CREATE TABLE profile_metrics_private.games(
 game_id text PRIMARY KEY,points_complete_from date,attempts_complete boolean NOT NULL
);
CREATE TABLE profile_metrics_private.earned_points(
 user_id uuid REFERENCES auth.users ON DELETE CASCADE,
 game_id text REFERENCES profile_metrics_private.games,
 award_key jsonb, points int NOT NULL CHECK(points>0), earned_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,game_id,award_key)
);
CREATE VIEW profile_metrics_private.point_events AS
 SELECT user_id,game_id,points,(earned_at AT TIME ZONE 'UTC')::date AS earned_on
 FROM profile_metrics_private.earned_points;
CREATE VIEW daily_flags_private.scores AS
 SELECT user_id,sum(points)::bigint AS score
 FROM profile_metrics_private.earned_points WHERE game_id='daily-flags' GROUP BY user_id;
CREATE TABLE fixture.ordinary_games(game_id text PRIMARY KEY);
INSERT INTO fixture.ordinary_games VALUES ('tango'),('zip'),('minesweeper'),('queens-star-battle'),
 ('hashi'),('skyscrapers'),('akari'),('sudoku-daily'),('killer-sudoku-daily'),('daily-flags');
INSERT INTO fixture.ordinary_games SELECT 'fixture-game-'||n FROM generate_series(1,33)n;
INSERT INTO profile_metrics_private.games SELECT game_id,'-infinity',true FROM fixture.ordinary_games;
DO $$ DECLARE s text; BEGIN
 FOREACH s IN ARRAY ARRAY['tango','tango_hard','queens','queens_hard','zip','minesweeper',
 'hashi','skyscrapers','akari','sudoku_daily','killer_daily'] LOOP
  EXECUTE format('CREATE SCHEMA %I',s||'_private');
  EXECUTE format('CREATE TABLE %I.plays(user_id uuid REFERENCES auth.users ON DELETE CASCADE,
    %I date,hard boolean,solved_at timestamptz,lost_at timestamptz,
    PRIMARY KEY(user_id,%I,hard))',s||'_private',
    CASE WHEN s LIKE '%daily' THEN 'week' ELSE 'day' END,
    CASE WHEN s LIKE '%daily' THEN 'week' ELSE 'day' END);
  EXECUTE format('ALTER TABLE %I.plays ENABLE ROW LEVEL SECURITY',s||'_private');
 END LOOP;
END $$;
CREATE FUNCTION akari_private.day_of(timestamptz) RETURNS date LANGUAGE sql STABLE AS $$
 SELECT ($1 AT TIME ZONE 'Europe/Stockholm')::date
$$;
CREATE FUNCTION queens_private.today() RETURNS date LANGUAGE sql STABLE AS $$
 SELECT akari_private.day_of(statement_timestamp())-1
$$;

-- These seven routines are deliberately synthetic but use the migration's exact
-- patch anchors. No production function bodies, puzzle solutions or credentials.
CREATE FUNCTION public.disco_overall_leaderboard(integer) RETURNS TABLE(user_id uuid,points bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT x.user_id,sum(x.score)::bigint FROM (
 SELECT e.user_id,sum(e.points)::bigint score FROM profile_metrics_private.earned_points e
 WHERE e.game_id IN (SELECT game_id FROM fixture.ordinary_games WHERE game_id<>'daily-flags') GROUP BY e.user_id
 UNION ALL SELECT user_id,score FROM daily_flags_private.scores
 ) x GROUP BY x.user_id ORDER BY 2 DESC LIMIT $1
$$;
CREATE FUNCTION disco_boards_private.overall_totals(text) RETURNS TABLE(user_id uuid,points bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT x.user_id,sum(x.score)::bigint FROM (
 SELECT e.user_id,sum(e.points)::bigint score FROM profile_metrics_private.earned_points e
 WHERE e.game_id IN (SELECT game_id FROM fixture.ordinary_games WHERE game_id<>'daily-flags') GROUP BY e.user_id
 UNION ALL SELECT user_id,score FROM daily_flags_private.scores
 ) x GROUP BY x.user_id
$$;
CREATE FUNCTION public.disco_leaderboard_page(p_game text,p_period text DEFAULT 'all',
 p_country text DEFAULT null,p_limit int DEFAULT 20,p_offset int DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  today date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  start_day date;
  value bigint;
BEGIN
 IF p_period='all' THEN
  SELECT coalesce(sum(x.score),0) INTO value FROM (
   SELECT user_id,sum(points)::bigint score FROM profile_metrics_private.earned_points
   WHERE game_id IN (SELECT game_id FROM fixture.ordinary_games WHERE game_id<>'daily-flags')
    AND (p_game='overall' OR game_id=p_game) GROUP BY user_id
   UNION ALL SELECT user_id,score FROM daily_flags_private.scores WHERE p_game IN ('overall','daily-flags')
  ) x WHERE x.user_id=auth.uid();
 ELSE
  start_day:=date_trunc(p_period,today::timestamp)::date;
  SELECT coalesce(sum(e.points),0) INTO value FROM profile_metrics_private.point_events e
  WHERE e.user_id=auth.uid() AND (p_game='overall' OR e.game_id=p_game)
   AND e.earned_on BETWEEN start_day AND today;
 END IF;
 RETURN jsonb_build_object('status','ok','me',jsonb_build_object('score',value));
END $$;
CREATE FUNCTION disco_boards_private.game_rows(p_game text) RETURNS TABLE(user_id uuid,score bigint)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 CASE p_game
  WHEN 'daily-flags' THEN
   RETURN QUERY SELECT s.user_id,s.score FROM daily_flags_private.scores s;
  WHEN 'queens-star-battle' THEN
   RETURN QUERY SELECT e.user_id,sum(e.points)::bigint FROM profile_metrics_private.earned_points e
    WHERE e.game_id=p_game GROUP BY e.user_id;
  ELSE RETURN;
 END CASE;
END $$;
CREATE FUNCTION public.disco_public_player_card(text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH supported(game) AS (VALUES ('daily-flags'), ('car-plates')), totals AS (
 SELECT 'car-plates'::text game,user_id,sum(points)::bigint score
 FROM profile_metrics_private.earned_points WHERE game_id='car-plates' GROUP BY user_id
 UNION ALL SELECT 'daily-flags',user_id,score FROM daily_flags_private.scores
 )
 SELECT jsonb_build_object('supported',(SELECT jsonb_agg(game) FROM supported),
  'game_ids',ARRAY['daily-flags', 'car-plates'],
  'games',(SELECT jsonb_agg(to_jsonb(t)) FROM totals t WHERE user_id=auth.uid()))
$$;
CREATE FUNCTION public.disco_home_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH scores AS (
 SELECT 'tango'::text game,user_id,sum(points)::bigint score
 FROM profile_metrics_private.earned_points WHERE game_id='tango' GROUP BY user_id
 UNION ALL SELECT 'daily-flags',user_id,score FROM daily_flags_private.scores
 )
 SELECT jsonb_build_object('daily',jsonb_build_object('fixture',true),
  'scores',(SELECT jsonb_agg(to_jsonb(s)) FROM scores s WHERE user_id=auth.uid()))
$$;
CREATE FUNCTION public.disco_profile_activity() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 today date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
 week_start date := date_trunc('week',today::timestamp)::date;
 value bigint;
BEGIN
 SELECT coalesce(sum(e.points),0) INTO value FROM profile_metrics_private.point_events e
 WHERE e.user_id=auth.uid() AND e.earned_on BETWEEN week_start AND today;
 RETURN jsonb_build_object('weekly_points',value);
END $$;

\if :{?dd_real_auth}
-- Real Auth users must be created only through the Auth API, never by SQL fixture inserts.
\else
-- Twice observed production size, with a designed (not copied) skew: 114 accounts,
-- 70 scorers, 10,640 awards, 43 mixed game IDs and two 1,331-award heavy accounts.
INSERT INTO auth.users(id,is_anonymous)
 SELECT md5('ddci-'||cohort||'-'||n)::uuid,n>35
 FROM generate_series(1,2)cohort CROSS JOIN generate_series(1,57)n;
WITH distribution AS (
 SELECT n, (ARRAY[1331,1093,620,520,400,300,230,175,140,105,80,65,55,45,35,25,20,11,10,9,8,7,6,5,4,3,2,2,2,2,2,2,2,2,2])[n] AS awards
 FROM generate_series(1,35)n
), gids AS (
 SELECT game_id,row_number() OVER (ORDER BY game_id) AS n FROM fixture.ordinary_games
)
INSERT INTO profile_metrics_private.earned_points
 SELECT md5('ddci-'||cohort||'-'||d.n)::uuid,g.game_id,jsonb_build_array('synthetic',j),1,
  date_trunc('day',now())-((j+d.n+cohort)%110)*interval '1 day'+(j%24)*interval '1 hour'
 FROM distribution d CROSS JOIN generate_series(1,2)cohort
 CROSS JOIN LATERAL generate_series(1,d.awards)j
 JOIN gids g ON g.n=1+(j+d.n+cohort)%43;

CREATE FUNCTION fixture.ordinary_digest() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT md5(string_agg(jsonb_build_array(user_id,game_id,award_key,points,extract(epoch FROM earned_at))::text,
  '|' ORDER BY user_id,game_id,award_key))
 FROM profile_metrics_private.earned_points WHERE game_id IN (SELECT game_id FROM fixture.ordinary_games)
$$;
CREATE TABLE fixture.baseline AS SELECT fixture.ordinary_digest() digest,
 count(*) AS awards,sum(points) AS points,count(DISTINCT user_id) AS scorers
 FROM profile_metrics_private.earned_points;
DO $$ BEGIN
 IF (SELECT count(*) FROM auth.users)<>114 OR
 (SELECT awards FROM fixture.baseline)<>10640 OR (SELECT scorers FROM fixture.baseline)<>70
 THEN RAISE EXCEPTION 'Synthetic sizing mismatch'; END IF;
END $$;
\endif
CREATE FUNCTION fixture.measure() RETURNS TABLE(metric text,samples bigint,median_ms numeric,p95_ms numeric)
LANGUAGE plpgsql VOLATILE AS $$
DECLARE t timestamptz; i int; p text; timings jsonb:='[]';
BEGIN
 FOR i IN 1..120 LOOP
  PERFORM set_config('request.jwt.claim.sub',md5('ddci-1-'||(1+(i%35)))::uuid::text,true);
  FOREACH p IN ARRAY ARRAY['week','all','snapshot'] LOOP
   t:=clock_timestamp();
   IF p='snapshot' THEN PERFORM public.disco_home_snapshot();
   ELSE PERFORM public.disco_leaderboard_page('overall',p); END IF;
   IF i>20 THEN timings:=timings||jsonb_build_array(jsonb_build_object('metric',p,'ms',extract(epoch FROM clock_timestamp()-t)*1000)); END IF;
  END LOOP;
 END LOOP;
 RETURN QUERY SELECT x.metric,count(*),round(percentile_cont(.5) WITHIN GROUP(ORDER BY x.ms)::numeric,3),
  round(percentile_cont(.95) WITHIN GROUP(ORDER BY x.ms)::numeric,3)
 FROM jsonb_to_recordset(timings) AS x(metric text,ms numeric) GROUP BY x.metric;
END $$;
