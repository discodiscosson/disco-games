-- Only loaded by game_tables.py into ddtest_games. No production data.
-- Account 1 finished Normal, account 4 is a new synthetic guest.
INSERT INTO auth.users(id,is_anonymous) VALUES(md5('4')::uuid,true);
DO $$ DECLARE ctx text;
BEGIN
 BEGIN
   UPDATE @schema@.puzzles SET week=week;
   RAISE EXCEPTION 'Missing immutable trigger' USING ERRCODE='23514';
 EXCEPTION WHEN raise_exception THEN
   GET STACKED DIAGNOSTICS ctx = PG_EXCEPTION_CONTEXT;
   IF SQLERRM<>'Published grids are immutable' OR position('@schema@.validate()' in ctx)=0 THEN RAISE; END IF;
 END;
END $$;
CREATE TEMP TABLE saved_plays AS TABLE @schema@.plays;
DO $$
DECLARE fn regprocedure; mode text; op text;
BEGIN
 FOREACH mode IN ARRAY ARRAY['','hard_'] LOOP
   FOREACH op IN ARRAY ARRAY['state()','stats()','write(date,text,integer[],integer,boolean)'] LOOP
     fn:=('public.@rpc@_'||mode||op)::regprocedure;
     IF has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM (op='state()')
        OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
        OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=fn AND prosecdef
          AND proconfig @> ARRAY['search_path=pg_catalog'])
        OR EXISTS(SELECT FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
          WHERE p.oid=fn AND a.grantee=0 AND a.privilege_type='EXECUTE')
     THEN RAISE EXCEPTION 'Unexpected Sudoku role contract'; END IF;
   END LOOP;
 END LOOP;
END $$;
SET LOCAL ROLE anon;
DO $$
DECLARE state jsonb;
BEGIN
 FOREACH state IN ARRAY ARRAY[public.@rpc@_state(),public.@rpc@_hard_state()] LOOP
   IF (state @> '{"available":true,"started":false,"done":false,"board":null,"notes":null,"revision":0}') IS NOT TRUE
      OR state ? 'solution'
      OR (state->>'day')::date IS DISTINCT FROM current_date
      OR (state->>'reset_at')::timestamptz IS DISTINCT FROM
         ((current_date+1)::timestamp AT TIME ZONE 'Europe/Stockholm')
   THEN RAISE EXCEPTION 'Unexpected public daily state'; END IF;
 END LOOP;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE normal jsonb; hard jsonb; notes integer[]:=array_fill(0,ARRAY[81]);
BEGIN
 PERFORM set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 normal:=public.@rpc@_state();
 hard:=public.@rpc@_hard_state();
 IF (normal @> '{"started":true,"done":true,"revision":1}') IS NOT TRUE
    OR (hard @> '{"started":false,"done":false,"revision":0,"board":null}') IS NOT TRUE
    OR normal ? 'solution' OR hard ? 'solution'
    OR public.@rpc@_stats()->>'solved' IS DISTINCT FROM '1'
    OR public.@rpc@_hard_stats()->>'solved' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Mode totals or progress changed'; END IF;
 IF public.@rpc@_write(current_date,normal->>'board',notes,1,true)
       IS DISTINCT FROM '{"status":"solved","revision":1}'::jsonb
    OR public.@rpc@_hard_write(current_date-1,repeat('0',81),notes,0,false)->>'status'
       IS DISTINCT FROM 'stale'
 THEN RAISE EXCEPTION 'Replay or previous date mismatch'; END IF;
 PERFORM set_config('request.jwt.claim.sub',md5('4')::uuid::text,true);
 IF (public.@rpc@_state() @> '{"started":false,"board":null,"notes":null,"revision":0}') IS NOT TRUE
    OR public.@rpc@_stats()->>'solved' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Guest progress mismatch'; END IF;
 BEGIN
   PERFORM public.@rpc@_write(current_date,'',notes,0,false);
   RAISE EXCEPTION 'Empty board was accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS((TABLE saved_plays EXCEPT ALL TABLE @schema@.plays)
        UNION ALL (TABLE @schema@.plays EXCEPT ALL TABLE saved_plays))
 THEN RAISE EXCEPTION 'Unexpected change to play history'; END IF;
END $$;
