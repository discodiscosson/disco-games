-- Requires reviewed, exhaustive adapters. Do not install before source audit.
-- private adapters are intentionally not synthesized from undated aggregates.
BEGIN;
DO $guard$
BEGIN
 IF to_regclass('profile_metrics_private.point_events') IS NULL OR
    to_regclass('profile_metrics_private.attempts') IS NULL OR
    to_regclass('profile_metrics_private.coverage') IS NULL THEN
   RAISE EXCEPTION 'Profile activity requires reviewed point, attempt and coverage views';
 END IF;
 IF has_schema_privilege('authenticated','profile_metrics_private','USAGE') OR
    has_schema_privilege('anon','profile_metrics_private','USAGE') THEN
   RAISE EXCEPTION 'Profile source adapters must be private';
 END IF;
END
$guard$;
CREATE FUNCTION public.disco_profile_activity() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 who uuid := auth.uid();
 today date := (current_timestamp AT TIME ZONE 'UTC')::date;
 week_start date := date_trunc('week',today::timestamp)::date;
 points_since date;
 attempts_complete boolean;
 anchor date;
 missing date;
 week_rank bigint;
 games_tried bigint;
 streak int;
 active_dates jsonb;
BEGIN
 IF who IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT c.points_complete_from,c.attempts_complete INTO STRICT points_since,attempts_complete
 FROM profile_metrics_private.coverage c;
 IF attempts_complete THEN
   SELECT count(DISTINCT a.game_id) INTO games_tried FROM profile_metrics_private.attempts a WHERE a.user_id=who;
 END IF;
 IF points_since IS NOT NULL AND points_since<=today THEN
   IF points_since<=week_start THEN
     WITH totals AS (
       SELECT e.user_id,sum(e.points) AS score
       FROM profile_metrics_private.point_events e JOIN auth.users u ON u.id=e.user_id AND NOT u.is_anonymous
       JOIN public.profiles p ON p.user_id=e.user_id
       WHERE e.earned_on BETWEEN week_start AND today AND e.points>0 GROUP BY e.user_id
     ), placed AS (SELECT user_id,rank() OVER (ORDER BY score DESC) AS position FROM totals)
     SELECT position INTO week_rank FROM placed WHERE user_id=who;
   END IF;
   IF points_since<=today-27 THEN
     SELECT coalesce(jsonb_agg(d.day ORDER BY d.day),'[]'::jsonb) INTO active_dates FROM (
       SELECT DISTINCT earned_on AS day FROM profile_metrics_private.point_events
       WHERE user_id=who AND earned_on BETWEEN today-27 AND today AND points>0
     ) d;
   END IF;
   SELECT max(earned_on) INTO anchor FROM profile_metrics_private.point_events
     WHERE user_id=who AND earned_on>=(today-1) AND earned_on>=points_since AND earned_on<=today AND points>0;
   IF anchor IS NULL THEN
     IF points_since<=today-1 THEN streak := 0; END IF;
   ELSE
     -- If today is inactive, yesterday can still anchor the ongoing streak.
     WITH days AS (
       SELECT DISTINCT earned_on AS day FROM profile_metrics_private.point_events
       WHERE user_id=who AND earned_on BETWEEN points_since AND anchor AND points>0
     ), numbered AS (SELECT day,anchor-day AS distance,(row_number() OVER (ORDER BY day DESC))-1 AS seq FROM days)
     SELECT min(day) INTO missing FROM numbered WHERE distance=seq;
     -- A streak touching the start of observed history could be longer.
     IF missing>points_since THEN streak := anchor-missing+1; END IF;
   END IF;
 END IF;
 RETURN jsonb_build_object('today',today,'week_rank',week_rank,'games_tried',games_tried,
   'day_streak',streak,'active_dates',active_dates);
END
$$;
REVOKE ALL ON FUNCTION public.disco_profile_activity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_profile_activity() TO authenticated;
COMMIT;
