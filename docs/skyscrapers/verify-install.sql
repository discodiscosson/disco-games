-- Run in the installer transaction only, before any real Skyscrapers play.
DO $verify$
DECLARE d date:=skyscrapers_private.day_of(statement_timestamp()); a uuid; g uuid; pid text; p skyscrapers_private.puzzles%ROWTYPE; out jsonb; before_score bigint; mode boolean; suffix text; blank text; bad text;
BEGIN
 IF (SELECT count(*) FROM skyscrapers_private.puzzles WHERE NOT hard)<>365 OR (SELECT count(*) FROM skyscrapers_private.puzzles WHERE hard)<>365 OR
 EXISTS(SELECT FROM skyscrapers_private.puzzles WHERE NOT skyscrapers_private.valid_solution(solution,hard,clues)) OR
 (SELECT count(*) FROM skyscrapers_private.puzzles WHERE day=d)<>2 THEN RAISE EXCEPTION 'Bank validation failed'; END IF;
 IF skyscrapers_private.day_of('2027-01-01 23:00:00+00'::timestamptz)<>DATE '2027-01-02' OR skyscrapers_private.day_of('2027-07-01 22:00:00+00'::timestamptz)<>DATE '2027-07-02'
 OR ((DATE '2027-03-29')::timestamp AT TIME ZONE 'Europe/Stockholm')-((DATE '2027-03-28')::timestamp AT TIME ZONE 'Europe/Stockholm')<>interval '23 hours'
 OR ((DATE '2027-11-01')::timestamp AT TIME ZONE 'Europe/Stockholm')-((DATE '2027-10-31')::timestamp AT TIME ZONE 'Europe/Stockholm')<>interval '25 hours'
 THEN RAISE EXCEPTION 'Stockholm clock failed'; END IF;
 IF has_schema_privilege('anon','skyscrapers_private','USAGE') OR has_schema_privilege('authenticated','skyscrapers_private','USAGE')
 OR has_table_privilege('anon','skyscrapers_private.puzzles','SELECT') OR has_table_privilege('authenticated','skyscrapers_private.puzzles','SELECT')
 OR has_function_privilege('anon','public.disco_skyscrapers_write(date,integer,text,text[],boolean)','EXECUTE') OR has_function_privilege('anon','public.disco_skyscrapers_hard_write(date,integer,text,text[],boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Private bank grants failed'; END IF;
 IF EXISTS(SELECT FROM skyscrapers_private.originals o JOIN pg_proc f ON f.oid=to_regprocedure(o.sig) WHERE coalesce(f.proacl::text,'')<>o.acl OR pg_get_userbyid(f.proowner)<>o.owner) THEN RAISE EXCEPTION 'Existing privileges changed'; END IF;
 IF EXISTS((SELECT * FROM sky_before_totals EXCEPT ALL SELECT * FROM disco_boards_private.overall_totals(NULL::text)) UNION ALL (SELECT * FROM disco_boards_private.overall_totals(NULL::text) EXCEPT ALL SELECT * FROM sky_before_totals)) THEN RAISE EXCEPTION 'Existing Overall changed'; END IF;
 IF EXISTS((SELECT * FROM sky_before_hashi EXCEPT ALL SELECT * FROM disco_boards_private.game_rows('hashi')) UNION ALL (SELECT * FROM disco_boards_private.game_rows('hashi') EXCEPT ALL SELECT * FROM sky_before_hashi)) THEN RAISE EXCEPTION 'Existing Hashi changed'; END IF;
 SELECT pr.user_id INTO STRICT a FROM public.profiles pr JOIN auth.users u ON u.id=pr.user_id AND u.is_anonymous IS FALSE ORDER BY pr.user_id LIMIT 1;
 SELECT id INTO STRICT g FROM auth.users WHERE is_anonymous IS TRUE ORDER BY id LIMIT 1;
 pid:=md5('disco-public-profile-v1:'||a::text);
 SELECT coalesce((SELECT points FROM sky_before_totals WHERE account_id=a),0) INTO before_score;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  SET LOCAL ROLE anon;
  out:=public.disco_skyscrapers_state();
  IF out->>'available' IS DISTINCT FROM 'true' OR out ? 'solution' OR out->>'board' IS NOT NULL THEN RAISE EXCEPTION 'Public state failed'; END IF;
  BEGIN PERFORM public.disco_skyscrapers_write(d,0,repeat('0',16),ARRAY[]::text[],false); RAISE EXCEPTION 'Anon write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a::text,'role','authenticated')::text,true);
  FOR mode IN SELECT false UNION ALL SELECT true LOOP
   SELECT * INTO STRICT p FROM skyscrapers_private.puzzles WHERE day=d AND hard=mode;
   suffix:=CASE WHEN mode THEN 'hard_' ELSE '' END;
   blank:=repeat('0',CASE WHEN mode THEN 36 ELSE 16 END);
   bad:=replace(blank,'0','1');
   SET LOCAL ROLE authenticated;
   EXECUTE format('SELECT public.disco_skyscrapers_%sstate()',suffix) INTO out;
   IF out->>'available' IS DISTINCT FROM 'true' OR out ? 'solution' OR out->>'clues' IS DISTINCT FROM p.clues OR out->>'revision' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Initial state failed'; END IF;
   BEGIN PERFORM solution FROM skyscrapers_private.puzzles LIMIT 1; RAISE EXCEPTION 'Direct answer access allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,0,blank,ARRAY[]::text[],false;
   IF out->>'status' IS DISTINCT FROM 'saved' OR out->>'revision' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Save failed'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%sstate()',suffix) INTO out;
   IF out->>'board' IS DISTINCT FROM blank OR out->>'revision' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Resume failed'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,0,bad,ARRAY[]::text[],false;
   IF out->>'status' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Revision conflict failed'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,1,bad,ARRAY[blank],true;
   IF out->>'status' IS DISTINCT FROM 'invalid' OR out->>'revision' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Incorrect answer accepted'; END IF;
   RESET ROLE;
   IF EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='skyscrapers' AND award_key=jsonb_build_array(d,CASE WHEN mode THEN 'hard' ELSE 'normal' END)) THEN RAISE EXCEPTION 'Incorrect answer awarded points'; END IF;
   SET LOCAL ROLE authenticated;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,2,p.solution,ARRAY[blank,bad],true;
   IF out->>'status' IS DISTINCT FROM 'won' OR out->>'revision' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'Correct answer rejected'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,2,p.solution,ARRAY[]::text[],true;
   IF out->>'status' IS DISTINCT FROM 'solved' THEN RAISE EXCEPTION 'Duplicate submit failed'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d-1,3,p.solution,ARRAY[]::text[],true;
   IF out->>'status' IS DISTINCT FROM 'expired' THEN RAISE EXCEPTION 'Expired day accepted'; END IF;
   EXECUTE format('SELECT public.disco_skyscrapers_%sstats()',suffix) INTO out;
   IF out->>'solved' IS DISTINCT FROM '1' OR out->>'best_streak' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Stats failed'; END IF;
   RESET ROLE;
  END LOOP;
  IF (SELECT count(*) FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='skyscrapers')<>2 OR
     (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='skyscrapers') IS DISTINCT FROM 2::bigint OR
     (SELECT score FROM skyscrapers_private.scores WHERE user_id=a) IS DISTINCT FROM 2::bigint OR
     (SELECT points FROM disco_boards_private.overall_totals(NULL::text) WHERE account_id=a) IS DISTINCT FROM before_score+2
  THEN RAISE EXCEPTION 'Award or Overall failed'; END IF;
  SET LOCAL ROLE authenticated;
  out:=public.disco_mumla_snapshot();
  IF out#>>'{daily,skyscrapers,done}' IS DISTINCT FROM 'true' OR out#>>'{daily,skyscrapers-hard,done}' IS DISTINCT FROM 'true' OR NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game'='skyscrapers' AND j->>'score'='2') THEN RAISE EXCEPTION 'Home integration failed'; END IF;
  out:=public.disco_leaderboard_page('skyscrapers','all',NULL,0,10);
  IF out->>'status' IS DISTINCT FROM 'ok' OR out#>>'{me,score}' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Game leaderboard failed'; END IF;
  out:=public.disco_leaderboard_page('skyscrapers','day',NULL,0,10);
  IF out->>'status' IS DISTINCT FROM 'ok' OR out#>>'{me,score}' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Day leaderboard failed'; END IF;
  out:=public.disco_mumla_player_card(pid);
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game_id'='skyscrapers' AND j->>'completed'='2') THEN RAISE EXCEPTION 'Public player card failed'; END IF;
  out:=public.disco_profile_day_games((statement_timestamp() AT TIME ZONE 'UTC')::date);
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game_id'='skyscrapers' AND j->>'points'='2') THEN RAISE EXCEPTION 'Profile activity failed'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',g::text,'role','authenticated','is_anonymous',true)::text,true);
  SELECT * INTO STRICT p FROM skyscrapers_private.puzzles WHERE day=d AND NOT hard;
  SET LOCAL ROLE authenticated;
  out:=public.disco_skyscrapers_write(d,0,p.solution,ARRAY[]::text[],true);
  IF out->>'status' IS DISTINCT FROM 'won' THEN RAISE EXCEPTION 'Guest solve failed'; END IF;
  out:=public.disco_skyscrapers_state();
  IF out->>'done' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Guest state failed'; END IF;
  out:=public.disco_leaderboard_page('skyscrapers','all',NULL,0,10);
  IF out->>'total' IS DISTINCT FROM '1' OR out->>'me' IS NOT NULL THEN RAISE EXCEPTION 'Guest leaked into public ranks'; END IF;
  RESET ROLE;
  IF (SELECT score FROM skyscrapers_private.scores WHERE user_id=g) IS DISTINCT FROM 1::bigint THEN RAISE EXCEPTION 'Guest point failed'; END IF;
  RAISE SQLSTATE 'Z0001' USING MESSAGE='Rollback verification writes';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
 END;
 IF EXISTS(SELECT FROM skyscrapers_private.plays) OR EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE game_id='skyscrapers') THEN RAISE EXCEPTION 'Test writes escaped rollback'; END IF;
END $verify$;
