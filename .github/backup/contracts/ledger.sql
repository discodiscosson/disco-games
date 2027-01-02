-- Disposable fixture only. No account IDs or responses are returned.
BEGIN;
SET LOCAL search_path=pg_catalog,profile_metrics_private;
DO $$
DECLARE a uuid:=md5('9')::uuid; b uuid:=md5('10')::uuid; t timestamptz:='2026-03-29 01:00+00';
 k jsonb; v int; relation regclass;
BEGIN
 IF current_database()<>'ddtest_main' OR inet_server_addr() IS NOT NULL OR current_setting('listen_addresses')<>''
   OR (SELECT count(*) FROM auth.users)<>12 THEN RAISE EXCEPTION 'Isolated fixture required'; END IF;
 FOREACH relation IN ARRAY ARRAY['games'::regclass,'earned_points'::regclass,'game_attempts'::regclass] LOOP
   IF NOT EXISTS(SELECT FROM pg_class WHERE oid=relation AND relrowsecurity AND NOT relforcerowsecurity)
     OR has_any_column_privilege('anon',relation,'INSERT')
     OR has_any_column_privilege('authenticated',relation,'INSERT')
   THEN RAISE EXCEPTION 'Role contract'; END IF;
 END LOOP;
 PERFORM record_award(b,'sample','[1]',4,t);
 PERFORM record_award(a,'sample','[1]',2,t);
 PERFORM record_award(a,'sample','[1]',2,t);
 IF (SELECT sum(points) FROM earned_points WHERE user_id=a) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Duplicate'; END IF;
 PERFORM record_award(a,'sample','[2]',3,t);
 IF (SELECT sum(points) FROM earned_points WHERE user_id=a) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Distinct keys'; END IF;
 FOREACH v IN ARRAY ARRAY[0,-1,NULL] LOOP
   BEGIN
     PERFORM record_award(a,'sample','[3]',v,t);
     RAISE EXCEPTION 'Amount accepted';
   EXCEPTION WHEN check_violation OR not_null_violation THEN NULL; END;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['[]'::jsonb,'{}'::jsonb,'null'::jsonb,NULL] LOOP
   BEGIN
     PERFORM record_award(a,'sample',k,1,t);
     RAISE EXCEPTION 'Key accepted';
   EXCEPTION WHEN check_violation OR not_null_violation OR invalid_parameter_value THEN NULL; END;
 END LOOP;
 DELETE FROM game_attempts WHERE user_id=a;
 PERFORM record_attempt(a,'sample',NULL);
 IF NOT EXISTS(SELECT FROM game_attempts WHERE user_id=a AND first_observed_at IS NULL) THEN RAISE EXCEPTION 'Unknown time'; END IF;
 PERFORM record_attempt(a,'sample',t);
 PERFORM record_attempt(a,'sample',t-interval '2 days');
 PERFORM record_attempt(a,'sample',NULL);
 PERFORM record_attempt(a,'sample',t+interval '1 day');
 IF (SELECT first_observed_at FROM game_attempts WHERE user_id=a) IS DISTINCT FROM t-interval '2 days'
 THEN RAISE EXCEPTION 'Earliest observation'; END IF;
 BEGIN
   PERFORM record_award(a,'sample','[4]',1,t-interval '5 days');
   PERFORM record_award(a,'sample','[5]',0,t);
   RAISE EXCEPTION 'Expected atomic rollback';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF (SELECT sum(points) FROM earned_points WHERE user_id=a) IS DISTINCT FROM 5
    OR (SELECT first_observed_at FROM game_attempts WHERE user_id=a) IS DISTINCT FROM t-interval '2 days'
 THEN RAISE EXCEPTION 'Partial rollback'; END IF;
 DELETE FROM auth.users WHERE id=a;
 IF EXISTS(SELECT FROM earned_points WHERE user_id=a) OR EXISTS(SELECT FROM game_attempts WHERE user_id=a)
    OR (SELECT sum(points) FROM earned_points WHERE user_id=b) IS DISTINCT FROM 4
    OR (SELECT first_observed_at FROM game_attempts WHERE user_id=b) IS DISTINCT FROM t
 THEN RAISE EXCEPTION 'Cascade or control user'; END IF;
END $$;
ROLLBACK;
