BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SELECT
 EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.disco_profile_day_games(date,text)') AND provolatile='s' AND prosecdef) AS read_only_rpc,
 has_function_privilege('anon','public.disco_profile_day_games(date,text)','EXECUTE') AS public_profile_available,
 has_function_privilege('authenticated','public.disco_profile_day_games(date,text)','EXECUTE') AS own_profile_available,
 NOT has_schema_privilege('anon','profile_metrics_private','USAGE') AND NOT has_schema_privilege('authenticated','profile_metrics_private','USAGE') AS ledger_private,
 public.disco_profile_day_games((current_timestamp AT TIME ZONE 'UTC')::date-28,NULL) IS NULL AS outside_window_denied,
 public.disco_profile_day_games((current_timestamp AT TIME ZONE 'UTC')::date,'invalid') IS NULL AS invalid_profile_denied;
ROLLBACK;
