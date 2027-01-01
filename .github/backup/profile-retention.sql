-- Exercise the real appearance FK and Daily Disco score view. The underlying
-- auth and earned_points tables belong to ci-fixture.sql, not a production dump.
BEGIN;
DO $$
BEGIN
 IF current_database()<>'ddtest_restore' OR inet_server_addr() IS NOT NULL
    OR current_setting('listen_addresses')<>'' OR (SELECT count(*) FROM auth.users)<>114
    OR NOT EXISTS (SELECT FROM fixture.baseline WHERE awards=10640)
 THEN RAISE EXCEPTION 'Isolated restore required'; END IF;
END $$;
INSERT INTO public.profiles(user_id)
 SELECT md5('ddci-'||n)::uuid FROM unnest(ARRAY['1-1','2-1']) n;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
 PERFORM set_config('request.jwt.claim.sub',md5('ddci-1-1')::uuid::text,true);
 PERFORM public.disco_set_profile_style('AA','sky');
 PERFORM set_config('request.jwt.claim.sub',md5('ddci-2-1')::uuid::text,true);
 PERFORM public.disco_set_profile_style('BB','lime');
END $$;
RESET ROLE;

CREATE TEMP VIEW observed AS
 SELECT user_id,'appearance' AS kind,to_jsonb(a) AS item FROM profile_customization_private.appearance a
 UNION ALL SELECT user_id,'points',to_jsonb(e) FROM profile_metrics_private.earned_points e
 UNION ALL SELECT user_id,'calendar',to_jsonb(c) FROM profile_metrics_private.point_events c
 UNION ALL SELECT user_id,'bonus',to_jsonb(s) FROM daily_disco_private.scores s;
DO $$
DECLARE target uuid:=md5('ddci-1-1')::uuid;
 k text:=md5('disco-public-profile-v1:'||target::text);
BEGIN
 IF (SELECT count(DISTINCT kind) FROM observed WHERE user_id=target)<>4
   OR (SELECT count(DISTINCT kind) FROM observed WHERE user_id<>target)<3
   OR public.disco_profile_styles(k) IS DISTINCT FROM
        jsonb_build_object(k,jsonb_build_object('initials','AA','color','sky'))
 THEN RAISE EXCEPTION 'Missing retention controls'; END IF;
 CREATE TEMP TABLE remaining_profile AS SELECT * FROM observed WHERE user_id<>target;
 DELETE FROM auth.users WHERE id=target;
 IF NOT FOUND OR EXISTS(SELECT FROM observed WHERE user_id=target)
   OR public.disco_profile_styles(k) IS DISTINCT FROM '{}'::jsonb
   OR public.disco_profile_day_games(current_date,k) IS NOT NULL
   OR EXISTS((TABLE remaining_profile EXCEPT ALL TABLE observed)
             UNION ALL (TABLE observed EXCEPT ALL TABLE remaining_profile))
 THEN RAISE EXCEPTION 'Profile retention mismatch'; END IF;
END $$;
ROLLBACK;
