BEGIN READ ONLY;
-- The SQL inventory cannot show the body of an Edge Function. Verify the
-- account-delete Edge handler separately and ensure it deletes auth.users.
SELECT n.nspname AS schema_name,p.oid::regprocedure AS signature,p.prosecdef,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.prokind='f' AND (
 (n.nspname IN ('mumla','mumla_eng') AND p.proname IN ('today','erase_account_history'))
 OR (n.nspname IN ('public','auth') AND p.proname ~* '(delete.*account|delete.*user|eras)'))
ORDER BY 1,2;
SELECT pg_get_triggerdef(t.oid) AS trigger
FROM pg_trigger t WHERE t.tgrelid='auth.users'::regclass AND NOT t.tgisinternal;
ROLLBACK;
