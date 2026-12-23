-- Run in the installer transaction only, before any real Akari play.
DO $verify$
DECLARE d date:=akari_private.day_of(statement_timestamp()); a uuid; g uuid; pid text; p akari_private.puzzles%ROWTYPE; out jsonb; before_score bigint; mode boolean; suffix text; blank text; bad text;
BEGIN
 IF (SELECT count(*) FROM akari_private.puzzles WHERE NOT hard)<>365 OR (SELECT count(*) FROM akari_private.puzzles WHERE hard)<>365 OR
 EXISTS(SELECT FROM akari_private.puzzles WHERE NOT akari_private.valid_solution(solution,hard,clues)) OR
 (SELECT count(*) FROM akari_private.puzzles WHERE day=d)<>2 THEN RAISE EXCEPTION 'Bank validation failed'; END IF;
 IF akari_private.day_of('2027-01-01 23:00:00+00'::timestamptz)<>DATE '2027-01-02' OR akari_private.day_of('2027-07-01 22:00:00+00'::timestamptz)<>DATE '2027-07-02'
 OR ((DATE '2027-03-29')::timestamp AT TIME ZONE 'Europe/Stockholm')-((DATE '2027-03-28')::timestamp AT TIME ZONE 'Europe/Stockholm')<>interval '23 hours'
 OR ((DATE '2027-11-01')::timestamp AT TIME ZONE 'Europe/Stockholm')-((DATE '2027-10-31')::timestamp AT TIME ZONE 'Europe/Stockholm')<>interval '25 hours'
 THEN RAISE EXCEPTION 'Stockholm clock failed'; END IF;
 IF has_schema_privilege('anon','akari_private','USAGE') OR has_schema_privilege('authenticated','akari_private','USAGE')
 OR has_table_privilege('anon','akari_private.puzzles','SELECT') OR has_table_privilege('authenticated','akari_private.puzzles','SELECT')
 OR has_function_privilege('anon','public.disco_akari_write(date,integer,text,text[],boolean)','EXECUTE') OR has_function_privilege('anon','public.disco_akari_hard_write(date,integer,text,text[],boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Private bank grants failed'; END IF;
 IF EXISTS(SELECT FROM akari_private.originals o JOIN pg_proc f ON f.oid=to_regprocedure(o.sig) WHERE coalesce(f.proacl::text,'')<>o.acl OR pg_get_userbyid(f.proowner)<>o.owner) THEN RAISE EXCEPTION 'Existing privileges changed'; END IF;
 IF EXISTS((SELECT * FROM akari_before_totals EXCEPT ALL SELECT * FROM disco_boards_private.overall_totals(NULL::text)) UNION ALL (SELECT * FROM disco_boards_private.overall_totals(NULL::text) EXCEPT ALL SELECT * FROM akari_before_totals)) THEN RAISE EXCEPTION 'Existing Overall changed'; END IF;
 IF EXISTS((SELECT * FROM akari_before_hashi EXCEPT ALL SELECT * FROM disco_boards_private.game_rows('hashi')) UNION ALL (SELECT * FROM disco_boards_private.game_rows('hashi') EXCEPT ALL SELECT * FROM akari_before_hashi)) THEN RAISE EXCEPTION 'Existing Hashi changed'; END IF;
 IF EXISTS((SELECT * FROM akari_before_sky EXCEPT ALL SELECT * FROM disco_boards_private.game_rows('skyscrapers')) UNION ALL (SELECT * FROM disco_boards_private.game_rows('skyscrapers') EXCEPT ALL SELECT * FROM akari_before_sky)) THEN RAISE EXCEPTION 'Existing Skyscrapers changed'; END IF;
 IF EXISTS((SELECT * FROM akari_before_coverage EXCEPT ALL SELECT * FROM profile_metrics_private.coverage) UNION ALL (SELECT * FROM profile_metrics_private.coverage EXCEPT ALL SELECT * FROM akari_before_coverage)) THEN RAISE EXCEPTION 'Coverage changed'; END IF;
 IF EXISTS(SELECT FROM akari_before_periods b WHERE b.payload->>'status' IS DISTINCT FROM public.disco_leaderboard_page('overall',b.period,NULL,0,10)->>'status') THEN RAISE EXCEPTION 'Existing period status changed'; END IF;
 IF (SELECT points_complete_from FROM profile_metrics_private.coverage) IS DISTINCT FROM DATE '2026-12-19' OR public.disco_leaderboard_page('overall','day',NULL,0,10)->>'status' IS DISTINCT FROM 'ok' THEN RAISE EXCEPTION 'Daily regression'; END IF;
 SELECT pr.user_id INTO STRICT a FROM public.profiles pr JOIN auth.users u ON u.id=pr.user_id AND u.is_anonymous IS FALSE ORDER BY pr.user_id LIMIT 1;
 SELECT id INTO STRICT g FROM auth.users WHERE is_anonymous IS TRUE ORDER BY id LIMIT 1;
 pid:=md5('disco-public-profile-v1:'||a::text);
 SELECT coalesce((SELECT points FROM akari_before_totals WHERE account_id=a),0) INTO before_score;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  SET LOCAL ROLE anon;
  out:=public.disco_akari_state();
  IF out->>'available' IS DISTINCT FROM 'true' OR out ? 'solution' OR out->>'board' IS NOT NULL THEN RAISE EXCEPTION 'Public state failed'; END IF;
  BEGIN PERFORM public.disco_akari_write(d,0,repeat('0',49),ARRAY[]::text[],false); RAISE EXCEPTION 'Anon write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a::text,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  out:=public.disco_profile_activity();
  IF out->>'known_from' IS DISTINCT FROM '2026-12-19' THEN RAISE EXCEPTION 'Profile coverage regression'; END IF;
  RESET ROLE;
  FOR mode IN SELECT false UNION ALL SELECT true LOOP
   SELECT * INTO STRICT p FROM akari_private.puzzles WHERE day=d AND hard=mode;
   suffix:=CASE WHEN mode THEN 'hard_' ELSE '' END;
   blank:=repeat('0',CASE WHEN mode THEN 100 ELSE 49 END);
   bad:=blank;
   SET LOCAL ROLE authenticated;
   EXECUTE format('SELECT public.disco_akari_%sstate()',suffix) INTO out;
   IF out->>'available' IS DISTINCT FROM 'true' OR out ? 'solution' OR out->>'clues' IS DISTINCT FROM p.clues OR out->>'revision' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Initial state failed'; END IF;
   BEGIN PERFORM solution FROM akari_private.puzzles LIMIT 1; RAISE EXCEPTION 'Direct answer access allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,0,blank,ARRAY[]::text[],false;
   IF out->>'status' IS DISTINCT FROM 'saved' OR out->>'revision' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Save failed'; END IF;
   EXECUTE format('SELECT public.disco_akari_%sstate()',suffix) INTO out;
   IF out->>'board' IS DISTINCT FROM blank OR out->>'revision' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Resume failed'; END IF;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,0,bad,ARRAY[]::text[],false;
   IF out->>'status' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Revision conflict failed'; END IF;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,1,bad,ARRAY[blank],true;
   IF out->>'status' IS DISTINCT FROM 'invalid' OR out->>'revision' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Incorrect answer accepted'; END IF;
   RESET ROLE;
   IF EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='akari' AND award_key=jsonb_build_array(d,CASE WHEN mode THEN 'hard' ELSE 'normal' END)) THEN RAISE EXCEPTION 'Incorrect answer awarded points'; END IF;
   SET LOCAL ROLE authenticated;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,2,(SELECT string_agg(CASE WHEN substr(p.clues,i,1)='.' AND substr(p.solution,i,1)='0' THEN '2' ELSE substr(p.solution,i,1) END,'' ORDER BY i) FROM generate_series(1,length(p.solution)) i),ARRAY[blank,bad],true;
   IF out->>'status' IS DISTINCT FROM 'won' OR out->>'revision' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'Correct answer rejected'; END IF;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d,2,p.solution,ARRAY[]::text[],true;
   IF out->>'status' IS DISTINCT FROM 'solved' THEN RAISE EXCEPTION 'Duplicate submit failed'; END IF;
   EXECUTE format('SELECT public.disco_akari_%swrite($1,$2,$3,$4,$5)',suffix) INTO out USING d-1,3,p.solution,ARRAY[]::text[],true;
   IF out->>'status' IS DISTINCT FROM 'expired' THEN RAISE EXCEPTION 'Expired day accepted'; END IF;
   EXECUTE format('SELECT public.disco_akari_%sstats()',suffix) INTO out;
   IF out->>'solved' IS DISTINCT FROM '1' OR out->>'best_streak' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Stats failed'; END IF;
   RESET ROLE;
  END LOOP;
  IF (SELECT count(*) FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='akari')<>2 OR
     (SELECT sum(points) FROM profile_metrics_private.earned_points WHERE user_id=a AND game_id='akari') IS DISTINCT FROM 2::bigint OR
     (SELECT score FROM akari_private.scores WHERE user_id=a) IS DISTINCT FROM 2::bigint OR
     (SELECT points FROM disco_boards_private.overall_totals(NULL::text) WHERE account_id=a) IS DISTINCT FROM before_score+2
  THEN RAISE EXCEPTION 'Award or Overall failed'; END IF;
  SET LOCAL ROLE authenticated;
  out:=public.disco_mumla_snapshot();
  IF out#>>'{daily,akari,done}' IS DISTINCT FROM 'true' OR out#>>'{daily,akari-hard,done}' IS DISTINCT FROM 'true' OR NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game'='akari' AND j->>'score'='2') THEN RAISE EXCEPTION 'Home integration failed'; END IF;
  out:=public.disco_leaderboard_page('akari','all',NULL,0,10);
  IF out->>'status' IS DISTINCT FROM 'ok' OR out#>>'{me,score}' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Game leaderboard failed'; END IF;
  out:=public.disco_leaderboard_page('akari','day',NULL,0,10);
  IF out->>'status' IS DISTINCT FROM 'ok' OR out#>>'{me,score}' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Day leaderboard failed'; END IF;
  out:=public.disco_mumla_player_card(pid);
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game_id'='akari' AND j->>'completed'='2') THEN RAISE EXCEPTION 'Public player card failed'; END IF;
  out:=public.disco_profile_day_games((statement_timestamp() AT TIME ZONE 'UTC')::date);
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(out->'games') j WHERE j->>'game_id'='akari' AND j->>'points'='2') THEN RAISE EXCEPTION 'Profile activity failed'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',g::text,'role','authenticated','is_anonymous',true)::text,true);
  SELECT * INTO STRICT p FROM akari_private.puzzles WHERE day=d AND NOT hard;
  SET LOCAL ROLE authenticated;
  out:=public.disco_akari_write(d,0,p.solution,ARRAY[]::text[],true);
  IF out->>'status' IS DISTINCT FROM 'won' THEN RAISE EXCEPTION 'Guest solve failed'; END IF;
  out:=public.disco_akari_state();
  IF out->>'done' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Guest state failed'; END IF;
  out:=public.disco_leaderboard_page('akari','all',NULL,0,10);
  IF out->>'total' IS DISTINCT FROM '1' OR out->>'me' IS NOT NULL THEN RAISE EXCEPTION 'Guest leaked into public ranks'; END IF;
  RESET ROLE;
  IF (SELECT score FROM akari_private.scores WHERE user_id=g) IS DISTINCT FROM 1::bigint THEN RAISE EXCEPTION 'Guest point failed'; END IF;
  RAISE SQLSTATE 'Z0001' USING MESSAGE='Rollback verification writes';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
 END;
 IF EXISTS(SELECT FROM akari_private.plays) OR EXISTS(SELECT FROM profile_metrics_private.earned_points WHERE game_id='akari') THEN RAISE EXCEPTION 'Test writes escaped rollback'; END IF;
END $verify$;
