-- CI-only: run against both the original and the restored synthetic database.
\set ON_ERROR_STOP on
DO $$ DECLARE who uuid:=md5('ddci-1-1')::uuid; BEGIN
 IF current_database() NOT IN ('ddtest_ci','ddtest_restore') OR inet_server_addr() IS NOT NULL
 OR NOT EXISTS(SELECT FROM fixture.baseline WHERE awards=10640) THEN
  RAISE EXCEPTION 'Isolated CI fixture required';
 END IF;
 IF (SELECT count(*) FROM auth.users)<>114
 OR (SELECT count(*) FROM profile_metrics_private.earned_points)<>10642
 OR fixture.ordinary_digest() IS DISTINCT FROM (SELECT digest FROM fixture.baseline)
 OR (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE game_id='daily-disco')<>2
 OR NOT EXISTS(SELECT FROM daily_disco_private.rounds WHERE user_id=who
  AND games=daily_disco_private.defaults() AND cardinality(normal)=7 AND cardinality(hard)=7)
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR EXISTS(SELECT FROM daily_disco_private.originals WHERE pg_get_functiondef(signature)<>installed)
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='O')<>11
 OR NOT EXISTS(SELECT FROM daily_disco_private.release WHERE enabled)
 OR has_schema_privilege('authenticated','daily_disco_private','USAGE')
 OR NOT has_function_privilege('authenticated','public.disco_daily_customize(text[])','EXECUTE')
 OR has_function_privilege('anon','public.disco_daily_customize(text[])','EXECUTE')
 THEN RAISE EXCEPTION 'Restore verification failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',who::text,true);
 IF (public.disco_leaderboard_page('daily-disco','all')#>>'{me,score}')::bigint<>2
 OR public.disco_home_snapshot()#>>'{daily_disco,stats,points}'<>'2'
 THEN RAISE EXCEPTION 'Restored read integration failed'; END IF;
END $$;
SELECT current_database() AS database,'PASS: ordinary history, awards, rounds, functions, grants and triggers' AS result;
