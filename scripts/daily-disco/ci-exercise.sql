-- CI-only: exercises the actual migration against the synthetic schema.
\set ON_ERROR_STOP on
DO $$ DECLARE d date:=akari_private.day_of(statement_timestamp()); BEGIN
 IF current_database()<>'ddtest_ci' OR inet_server_addr() IS NOT NULL
 OR NOT EXISTS(SELECT FROM fixture.baseline WHERE awards=10640) THEN
  RAISE EXCEPTION 'Isolated CI fixture required';
 END IF;
 IF NOT EXISTS(SELECT FROM daily_disco_private.release WHERE enabled AND first_day=d+1)
 OR (SELECT count(*) FROM daily_disco_private.originals)<>7
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='O')<>11
 OR fixture.ordinary_digest() IS DISTINCT FROM (SELECT digest FROM fixture.baseline)
 THEN RAISE EXCEPTION 'Installation or scheduling invariant failed'; END IF;
 IF EXISTS(SELECT FROM daily_disco_private.rounds)
 OR EXISTS(SELECT FROM daily_disco_private.scores) THEN
  RAISE EXCEPTION 'Unexpected retroactive awards';
 END IF;
END $$;
SELECT set_config('request.jwt.claim.sub',md5('ddci-1-1')::uuid::text,false);
-- Scheduled for tomorrow: today's game must not produce a round or bonus.
INSERT INTO tango_private.plays VALUES(auth.uid(),akari_private.day_of(statement_timestamp()),false,now(),null);
DO $$ BEGIN
 IF EXISTS(SELECT FROM daily_disco_private.rounds) THEN RAISE EXCEPTION 'Early activation'; END IF;
END $$;
DELETE FROM tango_private.plays WHERE user_id=auth.uid();
-- Only the isolated fixture is advanced to the active date.
UPDATE daily_disco_private.release SET first_day=akari_private.day_of(statement_timestamp());
SET ROLE authenticated;
SELECT public.disco_daily_customize(ARRAY['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari']);
RESET ROLE;

DO $$
DECLARE d date:=akari_private.day_of(statement_timestamp());
 s record; h boolean; src name; k date; before_points bigint; r jsonb; p text;
BEGIN
 SELECT coalesce(sum(points),0) INTO before_points FROM profile_metrics_private.earned_points WHERE user_id=auth.uid();
 -- Verify registry/shape validation survives moving eligibility out of CHECK constraints.
 BEGIN
  UPDATE daily_disco_private.preferences SET games=ARRAY['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','unknown-game']
   WHERE user_id=auth.uid();
  RAISE EXCEPTION 'Unknown game accepted on direct write';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  UPDATE daily_disco_private.preferences SET games=ARRAY['tango','tango','minesweeper','queens-star-battle','hashi','skyscrapers','akari']
   WHERE user_id=auth.uid();
  RAISE EXCEPTION 'Duplicate game accepted on direct write';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

 -- An unselected puzzle locks the day but cannot contribute to completion.
 INSERT INTO sudoku_daily_private.plays VALUES(auth.uid(),d,false,now(),null);
 IF daily_disco_private.status()->'normal'<>'[]'::jsonb THEN RAISE EXCEPTION 'Unselected game credited'; END IF;
 PERFORM public.disco_daily_customize(ARRAY['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','sudoku-daily']);
 IF daily_disco_private.status()->'games'<>to_jsonb(daily_disco_private.defaults()) THEN
  RAISE EXCEPTION 'Locked day changed';
 END IF;
 FOREACH h IN ARRAY ARRAY[false,true] LOOP
  FOR s IN SELECT * FROM daily_disco_private.sources WHERE position<=7 ORDER BY position LOOP
   src:=CASE WHEN h THEN coalesce(s.hard_source,s.source) ELSE s.source END;
   k:=d-CASE WHEN s.game='queens-star-battle' THEN 1 ELSE 0 END;
   -- Source rows stand in for solver-verified writes in this CI-only schema.
   EXECUTE format('INSERT INTO %I.plays VALUES($1,$2,$3,now(),null)',src) USING auth.uid(),k,h;
   IF s.position<7 AND (SELECT coalesce(sum(points),0) FROM profile_metrics_private.earned_points
      WHERE user_id=auth.uid() AND game_id='daily-disco')<>(CASE WHEN h THEN 1 ELSE 0 END)
   THEN RAISE EXCEPTION 'Bonus awarded before all seven'; END IF;
  END LOOP;
  IF (SELECT score FROM daily_disco_private.scores WHERE user_id=auth.uid())<>(CASE WHEN h THEN 2 ELSE 1 END)
  THEN RAISE EXCEPTION 'Incorrect mode bonus'; END IF;
 END LOOP;
 -- Retry a solved write, which must not award again.
 UPDATE tango_private.plays SET solved_at=solved_at WHERE user_id=auth.uid();
 r:=public.disco_home_snapshot()->'daily_disco';
 IF r#>>'{stats,points}'<>'2' OR r#>>'{stats,perfects}'<>'1'
 OR jsonb_array_length(r->'normal')<>7 OR jsonb_array_length(r->'hard')<>7
 OR r->'games'<>to_jsonb(daily_disco_private.defaults())
 THEN RAISE EXCEPTION 'Snapshot invariant failed'; END IF;
 FOREACH p IN ARRAY ARRAY['all','day','week','month'] LOOP
  IF (public.disco_leaderboard_page('daily-disco',p)#>>'{me,score}')::bigint<>2
  THEN RAISE EXCEPTION 'Wrong daily disco period total: %',p; END IF;
 END LOOP;
 IF (public.disco_leaderboard_page('overall','all')#>>'{me,score}')::bigint<>before_points+2
 OR (SELECT points FROM disco_boards_private.overall_totals(null) WHERE user_id=auth.uid())<>before_points+2
 OR (SELECT score FROM disco_boards_private.game_rows('daily-disco') WHERE user_id=auth.uid())<>2
 OR NOT (public.disco_public_player_card('fixture')->'supported' @> '["daily-disco"]'::jsonb)
 THEN RAISE EXCEPTION 'Ranking/profile integration invariant failed'; END IF;
 IF fixture.ordinary_digest() IS DISTINCT FROM (SELECT digest FROM fixture.baseline)
 THEN RAISE EXCEPTION 'Ordinary award history changed'; END IF;
 IF has_schema_privilege('authenticated','daily_disco_private','USAGE')
 OR has_function_privilege('anon','public.disco_daily_customize(text[])','EXECUTE')
 OR has_any_column_privilege('authenticated','profile_metrics_private.earned_points','INSERT,UPDATE')
 THEN RAISE EXCEPTION 'Unexpected client grant'; END IF;
END $$;
SELECT 'Synthetic two-mode awards, locked selection, historical ledger and ranking checks PASS' AS result;
SELECT * FROM fixture.measure() ORDER BY metric;
