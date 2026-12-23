-- Review 00_preflight.sql first: point_events must be the same source of calendar totals.
-- Additive read-only RPC. No existing score, ranking, or activity definitions are modified.
BEGIN;
SET LOCAL search_path = pg_catalog;
DO $guard$
BEGIN
 IF to_regclass('profile_metrics_private.point_events') IS NULL OR
    (SELECT count(*) FROM pg_attribute
      WHERE attrelid=to_regclass('profile_metrics_private.point_events')
        AND attname IN ('user_id','game_id','earned_on','points') AND attnum>0 AND NOT attisdropped)<>4 THEN
   RAISE EXCEPTION 'Reviewed point event columns are missing';
 END IF;
 IF has_schema_privilege('authenticated','profile_metrics_private','USAGE') OR
    has_schema_privilege('anon','profile_metrics_private','USAGE') THEN
   RAISE EXCEPTION 'Point event schema must remain private';
 END IF;
END
$guard$;
CREATE FUNCTION public.disco_profile_day_games(p_day date,p_profile_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 target_id uuid;
 utc_today date := (current_timestamp AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_day IS NULL OR p_day NOT BETWEEN utc_today-27 AND utc_today THEN RETURN NULL; END IF;
 IF p_profile_id IS NULL THEN
   target_id := auth.uid();
   IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id=target_id AND u.is_anonymous IS FALSE) THEN RETURN NULL; END IF;
 ELSE
   IF p_profile_id !~ '^[0-9a-f]{32}$' THEN RETURN NULL; END IF;
   -- Same registered-public-profile eligibility and opaque identifier as the public card.
   SELECT p.user_id INTO target_id FROM public.profiles p JOIN auth.users u
     ON u.id=p.user_id AND u.is_anonymous IS FALSE
   WHERE md5('disco-public-profile-v1:'||p.user_id::text)=p_profile_id;
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 RETURN jsonb_build_object('day',p_day,'games',(
   SELECT coalesce(jsonb_agg(jsonb_build_object('game_id',g.game_id,'points',g.points)
     ORDER BY g.points DESC,g.game_id),'[]'::jsonb)
   FROM (SELECT e.game_id::text AS game_id,sum(e.points) AS points
     FROM profile_metrics_private.point_events e
     WHERE e.user_id=target_id AND e.earned_on=p_day AND e.points>0 AND e.game_id IS NOT NULL
     GROUP BY e.game_id) g
 ));
END
$fn$;
REVOKE ALL ON FUNCTION public.disco_profile_day_games(date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_profile_day_games(date,text) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
