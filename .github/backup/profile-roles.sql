-- Only for the existing disposable restore. Never use live identities.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$
DECLARE f record; fn oid;
BEGIN
 IF current_database()<>'ddtest_restore' OR inet_server_addr() IS NOT NULL
    OR current_setting('listen_addresses')<>'' OR (SELECT count(*) FROM auth.users)<>114
    OR NOT EXISTS (SELECT FROM fixture.baseline WHERE awards=10640)
 THEN RAISE EXCEPTION 'Isolated restore required'; END IF;
 FOR f IN SELECT * FROM (VALUES
    ('public.disco_profile_styles(text)',true,true),
    ('public.disco_profile_day_games(date,text)',true,true),
    ('public.disco_set_profile_style(text,text)',false,true),
    ('public.disco_daily_customize(text[])',false,true),
    ('daily_disco_private.observe()',false,false)
 ) AS v(signature,allow_anon,allow_member) LOOP
   fn:=f.signature::regprocedure;
   IF NOT EXISTS(SELECT FROM pg_proc p WHERE oid=fn AND prosecdef
     AND proconfig @> ARRAY['search_path=pg_catalog'])
     OR has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM f.allow_anon
     OR has_function_privilege('authenticated',fn,'EXECUTE') IS DISTINCT FROM f.allow_member
     OR EXISTS(SELECT FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
       WHERE p.oid=fn AND a.grantee=0 AND a.privilege_type='EXECUTE')
   THEN RAISE EXCEPTION 'Role contract changed'; END IF;
 END LOOP;
END $$;

INSERT INTO public.profiles(user_id)
 SELECT md5('ddci-'||n)::uuid FROM unnest(ARRAY['1-35','2-35','1-36']) n;
-- Give two registered accounts different totals on the same UTC day.
INSERT INTO profile_metrics_private.earned_points
 SELECT md5('ddci-'||n)::uuid,'tango',jsonb_build_array('profile-check',k),v,current_timestamp
 FROM (VALUES ('1-35',1,1),('1-35',2,1),('2-35',1,1)) s(n,k,v);

SET LOCAL ROLE authenticated;
DO $$
DECLARE i int; label text; expected jsonb;
BEGIN
 FOR i IN 1..2 LOOP
   PERFORM set_config('request.jwt.claim.sub',md5('ddci-'||i||'-35')::uuid::text,true);
   label:='A'||i;
   expected:=jsonb_build_object('initials',label,'color','sky');
   IF public.disco_set_profile_style(label,'sky') IS DISTINCT FROM expected
   THEN RAISE EXCEPTION 'Member update mismatch'; END IF;
   IF public.disco_profile_styles(NULL) IS DISTINCT FROM expected
   THEN RAISE EXCEPTION 'Member style mismatch'; END IF;
   IF public.disco_profile_day_games(current_date) IS DISTINCT FROM
        jsonb_build_object('day',current_date,'games',jsonb_build_array(
          jsonb_build_object('game_id','tango','points',3-i)))
   THEN RAISE EXCEPTION 'Member response mismatch'; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',md5('ddci-1-36')::uuid::text,true);
 IF public.disco_profile_styles(NULL) IS NOT NULL OR public.disco_profile_day_games(current_date) IS NOT NULL
 THEN RAISE EXCEPTION 'Guest private read'; END IF;
 BEGIN
   PERFORM public.disco_set_profile_style('G','lime');
   RAISE EXCEPTION 'Guest profile update';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
DECLARE k text:=md5('disco-public-profile-v1:'||md5('ddci-1-35')::uuid::text);
 g text:=md5('disco-public-profile-v1:'||md5('ddci-1-36')::uuid::text);
BEGIN
 PERFORM set_config('request.jwt.claim.sub','',true);
 IF public.disco_profile_styles(NULL) IS NOT NULL
   OR public.disco_profile_styles(k||','||g) IS DISTINCT FROM
      jsonb_build_object(k,jsonb_build_object('initials','A1','color','sky'))
   OR public.disco_profile_day_games(current_date,g) IS NOT NULL
   OR public.disco_profile_day_games(current_date) IS NOT NULL
   OR public.disco_profile_day_games(current_date,k) IS DISTINCT FROM
      jsonb_build_object('day',current_date,'games',jsonb_build_array(jsonb_build_object('game_id','tango','points',2)))
   OR public.disco_profile_day_games(current_date-27,k) IS NULL
   OR public.disco_profile_day_games(current_date-28,k) IS NOT NULL
   OR public.disco_profile_day_games(current_date+1,k) IS NOT NULL
 THEN RAISE EXCEPTION 'Public profile response mismatch'; END IF;
END $$;
ROLLBACK;
