-- Requires guarded integration patch at the indicated marker. Install in a transaction.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE df_before_overall ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE df_before_flags ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('flag');
CREATE TEMP TABLE df_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE df_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA daily_flags_private;
REVOKE ALL ON SCHEMA daily_flags_private FROM PUBLIC,anon,authenticated;
CREATE TABLE daily_flags_private.puzzles(
 day date PRIMARY KEY, flag_ids uuid[] NOT NULL UNIQUE,
 CHECK(cardinality(flag_ids)=10 AND array_lower(flag_ids,1)=1 AND array_position(flag_ids,NULL) IS NULL)
);
CREATE TABLE daily_flags_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 day date NOT NULL REFERENCES daily_flags_private.puzzles(day),
 answers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(answers)='array' AND jsonb_array_length(answers)<=10),
 correct_count integer NOT NULL DEFAULT 0 CHECK(correct_count BETWEEN 0 AND jsonb_array_length(answers)),
 completed_at timestamptz,
 CHECK((completed_at IS NOT NULL)=(jsonb_array_length(answers)=10)),
 PRIMARY KEY(user_id,day)
);
CREATE TABLE daily_flags_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE daily_flags_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_flags_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_flags_private.originals ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION daily_flags_private.validate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Published daily rounds are immutable'; END IF;
 IF (SELECT count(DISTINCT id) FROM unnest(NEW.flag_ids) id)<>10 OR
    (SELECT count(*) FROM public.flag_countries f JOIN flag_album_private.art a ON a.flag_id=f.id WHERE f.id=ANY(NEW.flag_ids) AND f.category='countries')<>10
 THEN RAISE EXCEPTION 'Invalid national flag selection'; END IF;
 IF EXISTS(SELECT FROM daily_flags_private.puzzles p WHERE p.flag_ids @> NEW.flag_ids) THEN RAISE EXCEPTION 'Repeated daily set'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER validate_round BEFORE INSERT OR DELETE OR UPDATE ON daily_flags_private.puzzles FOR EACH ROW EXECUTE FUNCTION daily_flags_private.validate();
-- Private schedule: new random sets, independent of every player's album.
DO $bank$
DECLARE d date:=akari_private.day_of(statement_timestamp()); ids uuid[];
BEGIN
 IF (SELECT count(*) FROM public.flag_countries f JOIN flag_album_private.art a ON a.flag_id=f.id WHERE f.category='countries')<>197 THEN RAISE EXCEPTION 'Unexpected national catalogue'; END IF;
 FOR i IN 0..364 LOOP
   SELECT array_agg(id ORDER BY draw) INTO ids FROM (
    SELECT f.id,gen_random_uuid() draw FROM public.flag_countries f JOIN flag_album_private.art a ON a.flag_id=f.id WHERE f.category='countries' ORDER BY draw LIMIT 10
   ) s;
   INSERT INTO daily_flags_private.puzzles VALUES(d+i,ids);
 END LOOP;
END $bank$;
CREATE VIEW daily_flags_private.scores AS
 SELECT user_id,count(*) AS score FROM daily_flags_private.plays WHERE completed_at IS NOT NULL AND correct_count=10 GROUP BY user_id;
CREATE FUNCTION daily_flags_private.stats(who uuid,d date) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 WITH solved AS (SELECT day,day-row_number() OVER(ORDER BY day)::integer AS island FROM daily_flags_private.plays WHERE user_id=who AND completed_at IS NOT NULL AND correct_count=10 AND day<=d),
 runs AS (SELECT count(*) n,max(day) last_day FROM solved GROUP BY island)
 SELECT jsonb_build_object('solved',(SELECT count(*) FROM solved),'best_streak',coalesce(max(n),0),'current_streak',coalesce(max(n) FILTER(WHERE last_day=(SELECT max(day) FROM solved) AND last_day>=d-1),0)) FROM runs
$fn$;
CREATE FUNCTION daily_flags_private.status(who uuid,d date) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('day',d,'available',p.day IS NOT NULL,'started',g.user_id IS NOT NULL,'done',g.completed_at IS NOT NULL,'won',coalesce(g.correct_count=10 AND g.completed_at IS NOT NULL,false),
 'attempts',coalesce(jsonb_array_length(g.answers),0),'keep_streak',EXISTS(SELECT FROM daily_flags_private.plays WHERE user_id=who AND day=d-1 AND completed_at IS NOT NULL AND correct_count=10),
 'reset_at',(d+1)::timestamp AT TIME ZONE 'Europe/Stockholm',
 'status',CASE WHEN p.day IS NULL THEN 'unavailable' WHEN g.completed_at IS NOT NULL THEN CASE WHEN g.correct_count=10 THEN 'solved' ELSE 'lost' END WHEN g.user_id IS NOT NULL THEN 'continue' ELSE 'play' END)
 FROM (SELECT 1) base LEFT JOIN daily_flags_private.puzzles p ON p.day=d LEFT JOIN daily_flags_private.plays g ON g.day=d AND g.user_id=who
$fn$;
CREATE FUNCTION daily_flags_private.payload(who uuid,d date) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT daily_flags_private.status(who,d)||jsonb_build_object('number',CASE WHEN p.day IS NOT NULL THEN d-(SELECT min(day) FROM daily_flags_private.puzzles)+1 END,
 'server_now',statement_timestamp(),'index',coalesce(jsonb_array_length(g.answers),0),'correct_count',coalesce(g.correct_count,0),
 'answers',coalesce(g.answers,'[]'::jsonb),'question',CASE WHEN g.user_id IS NOT NULL AND g.completed_at IS NULL THEN jsonb_build_object('svg',a.svg,'checked',a.checked,'continent',f.continent) END)
 FROM (SELECT 1) base LEFT JOIN daily_flags_private.puzzles p ON p.day=d LEFT JOIN daily_flags_private.plays g ON g.day=d AND g.user_id=who
 LEFT JOIN public.flag_countries f ON f.id=p.flag_ids[jsonb_array_length(g.answers)+1] LEFT JOIN flag_album_private.art a ON a.flag_id=f.id
$fn$;
-- Match the existing album's name/alias and typo policy without modifying album progress.
CREATE FUNCTION daily_flags_private.matches(p_flag_id uuid,p_guess text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $fn$
DECLARE target public.flag_countries%ROWTYPE; g text:=public.flag_normalize(p_guess); n text; tol integer;
BEGIN
 IF g='' THEN RETURN false; END IF;
 SELECT * INTO STRICT target FROM public.flag_countries WHERE id=p_flag_id AND category='countries';
 FOREACH n IN ARRAY (target.name||target.aliases) LOOP
   IF public.flag_normalize(n)=g THEN RETURN true; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.flag_countries c,unnest(c.name||c.aliases) a WHERE c.id<>target.id AND c.category=target.category AND c.subcategory IS NOT DISTINCT FROM target.subcategory AND public.flag_normalize(a)=g) THEN RETURN false; END IF;
 FOREACH n IN ARRAY (target.name||target.aliases) LOOP
   n:=public.flag_normalize(n);tol:=CASE WHEN length(n)>=9 THEN 2 WHEN length(n)>=5 THEN 1 ELSE 0 END;
   IF tol>0 AND extensions.levenshtein(g,n)<=tol THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END $fn$;
CREATE FUNCTION public.disco_daily_flags_names() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT DISTINCT name FROM public.flag_countries WHERE category='countries' ORDER BY name
$fn$;
CREATE FUNCTION public.disco_daily_flags_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT daily_flags_private.payload(auth.uid(),akari_private.day_of(statement_timestamp()))
$fn$;
CREATE FUNCTION public.disco_daily_flags_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT daily_flags_private.stats(auth.uid(),akari_private.day_of(statement_timestamp()))
$fn$;
CREATE FUNCTION public.disco_daily_flags_start(p_day date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE who uuid:=auth.uid(); d date:=akari_private.day_of(statement_timestamp());
BEGIN
 IF who IS NULL OR NOT EXISTS(SELECT FROM auth.users WHERE id=who) THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF p_day IS DISTINCT FROM d THEN RETURN '{"status":"stale"}'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('daily-flags:'||who::text,0));
 IF akari_private.day_of(clock_timestamp())<>d THEN RETURN '{"status":"stale"}'; END IF;
 IF NOT EXISTS(SELECT FROM daily_flags_private.puzzles WHERE day=d) THEN RETURN '{"status":"unavailable"}'; END IF;
 INSERT INTO daily_flags_private.plays(user_id,day) VALUES(who,d) ON CONFLICT DO NOTHING;
 IF FOUND THEN PERFORM profile_metrics_private.record_attempt(who,'daily-flags',clock_timestamp()); END IF;
 RETURN daily_flags_private.payload(who,d);
END $fn$;
CREATE FUNCTION public.disco_daily_flags_answer(p_day date,p_index integer,p_guess text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE who uuid:=auth.uid(); d date:=akari_private.day_of(statement_timestamp()); g daily_flags_private.plays%ROWTYPE; target uuid; name text; verdict jsonb; right_answer boolean; stamp timestamptz;
BEGIN
 IF who IS NULL OR NOT EXISTS(SELECT FROM auth.users WHERE id=who) THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF p_day IS DISTINCT FROM d THEN RETURN '{"status":"stale"}'; END IF;
 IF p_index IS NULL OR p_index<0 OR p_index>=10 OR (p_guess IS NOT NULL AND (length(p_guess)>120 OR nullif(btrim(p_guess),'') IS NULL)) THEN RETURN '{"status":"invalid"}'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('daily-flags:'||who::text,0));
 stamp:=clock_timestamp();
 IF akari_private.day_of(stamp)<>d THEN RETURN '{"status":"stale"}'; END IF;
 SELECT * INTO g FROM daily_flags_private.plays WHERE user_id=who AND day=d FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"status":"not_started"}'; END IF;
 IF p_index<jsonb_array_length(g.answers) THEN
   RETURN jsonb_build_object('status','accepted','result',g.answers->p_index,'correct_count',g.correct_count,'done',g.completed_at IS NOT NULL,'won',g.completed_at IS NOT NULL AND g.correct_count=10);
 END IF;
 IF p_index<>jsonb_array_length(g.answers) OR g.completed_at IS NOT NULL THEN RETURN '{"status":"conflict"}'; END IF;
 SELECT p.flag_ids[p_index+1] INTO STRICT target FROM daily_flags_private.puzzles p WHERE p.day=d;
 SELECT f.name INTO STRICT name FROM public.flag_countries f WHERE f.id=target;
 right_answer:=p_guess IS NOT NULL AND daily_flags_private.matches(target,p_guess);
 verdict:=jsonb_build_object('index',p_index,'status',CASE WHEN p_guess IS NULL THEN 'skipped' WHEN right_answer THEN 'correct' ELSE 'wrong' END,'name',name,'guess',p_guess);
 UPDATE daily_flags_private.plays SET answers=answers||jsonb_build_array(verdict),correct_count=correct_count+right_answer::integer,
 completed_at=CASE WHEN p_index=9 THEN stamp ELSE NULL END WHERE user_id=who AND day=d RETURNING * INTO g;
 IF g.completed_at IS NOT NULL AND g.correct_count=10 THEN
   PERFORM profile_metrics_private.record_award(who,'daily-flags',jsonb_build_array(d),1,stamp);
 END IF;
 RETURN jsonb_build_object('status','accepted','result',verdict,'correct_count',g.correct_count,'done',g.completed_at IS NOT NULL,'won',g.completed_at IS NOT NULL AND g.correct_count=10);
END $fn$;
REVOKE ALL ON ALL TABLES IN SCHEMA daily_flags_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA daily_flags_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.disco_daily_flags_names(),public.disco_daily_flags_state(),public.disco_daily_flags_stats(),public.disco_daily_flags_start(date),public.disco_daily_flags_answer(date,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_daily_flags_names(),public.disco_daily_flags_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_daily_flags_stats(),public.disco_daily_flags_start(date),public.disco_daily_flags_answer(date,integer,text) TO authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('daily-flags','-infinity'::date,true);
/* INTEGRATION_PATCH */
