BEGIN READ ONLY;
-- Catalog only. No account rows, guesses, answers or identity metadata.
SELECT p.oid::regprocedure AS function, p.prosecdef AS security_definer,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN
 ('disco_overall_leaderboard','disco_public_player','disco_profile_activity','disco_set_display_name')
ORDER BY 1;
SELECT table_schema,table_name,
       array_agg(column_name ORDER BY ordinal_position) AS attribution_and_time_columns
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog','information_schema','auth','storage','vault','cron','realtime')
  AND column_name ~ '^(user_id|player(_id)?|account_id|game(_id)?|score|points|won|finished|solved|completed|.*_at|.*_date|day)$'
GROUP BY table_schema,table_name ORDER BY 1,2;
ROLLBACK;
