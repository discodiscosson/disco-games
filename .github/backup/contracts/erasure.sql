-- Private adapter supplies the verified sanitized RPC and a transaction-local
-- observation view (account_id, kind, item) with only synthetic data.
BEGIN;
DO $$
BEGIN
 IF current_database() NOT IN ('ddtest_main','ddtest_mumla','ddtest_ci')
    OR inet_server_addr() IS NOT NULL OR current_setting('listen_addresses')<>''
    OR (SELECT count(*) FROM auth.users)<3
    OR NOT EXISTS(SELECT FROM auth.users WHERE is_anonymous)
    OR NOT EXISTS(SELECT FROM auth.users WHERE id=current_setting('fixture.target')::uuid AND NOT is_anonymous)
 THEN RAISE EXCEPTION 'Isolated synthetic identities required'; END IF;
 IF has_function_privilege('anon','public.delete_my_account()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.delete_my_account()','EXECUTE')
    OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.delete_my_account()'::regprocedure
        AND prosecdef AND proowner='postgres'::regrole)
 THEN RAISE EXCEPTION 'Unexpected role contract'; END IF;
END $$;
CREATE TEMP TABLE baseline ON COMMIT DROP AS TABLE observed;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
 -- No identity. Require the sanitized function's documented exception.
 BEGIN
   PERFORM public.delete_my_account();
   RAISE EXCEPTION 'Missing identity accepted' USING ERRCODE='23514';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS((TABLE baseline EXCEPT ALL TABLE observed) UNION ALL (TABLE observed EXCEPT ALL TABLE baseline))
 THEN RAISE EXCEPTION 'Missing identity changed rows'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub',current_setting('fixture.target'),true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
   PERFORM public.delete_my_account();
   RAISE EXCEPTION 'Test rollback' USING ERRCODE='Z9001';
 EXCEPTION WHEN SQLSTATE 'Z9001' THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS((TABLE baseline EXCEPT ALL TABLE observed) UNION ALL (TABLE observed EXCEPT ALL TABLE baseline))
 THEN RAISE EXCEPTION 'Transaction rollback incomplete'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT public.delete_my_account();
RESET ROLE;
DELETE FROM baseline WHERE account_id=current_setting('fixture.target')::uuid;
DO $$ BEGIN
 IF EXISTS(SELECT FROM auth.users WHERE id=current_setting('fixture.target')::uuid)
    OR EXISTS((TABLE baseline EXCEPT ALL TABLE observed) UNION ALL (TABLE observed EXCEPT ALL TABLE baseline))
 THEN RAISE EXCEPTION 'Unexpected retained or lost rows'; END IF;
END $$;
COMMIT;
