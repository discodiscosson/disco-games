-- Deployment template. Private scheduled bank and guarded integration patch must be injected.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE sd_before_overall ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE sd_before_weekly ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('sudoku');
CREATE TEMP TABLE sd_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE sd_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA sudoku_daily_private;
REVOKE ALL ON SCHEMA sudoku_daily_private FROM PUBLIC,anon,authenticated;
-- "week" is retained as a date field for shared Sudoku client compatibility.
CREATE TABLE sudoku_daily_private.puzzles(week date NOT NULL,hard boolean NOT NULL,givens text NOT NULL UNIQUE CHECK(givens~'^[0-9]{81}$'),solution text NOT NULL UNIQUE CHECK(solution~'^[1-9]{81}$'),PRIMARY KEY(week,hard));
CREATE TABLE sudoku_daily_private.plays(user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,week date NOT NULL,hard boolean NOT NULL,board text NOT NULL CHECK(board~'^[0-9]{81}$'),notes integer[] NOT NULL CHECK(cardinality(notes)=81),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,PRIMARY KEY(user_id,week,hard),FOREIGN KEY(week,hard) REFERENCES sudoku_daily_private.puzzles(week,hard));
CREATE TABLE sudoku_daily_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE sudoku_daily_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sudoku_daily_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE sudoku_daily_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW sudoku_daily_private.scores AS SELECT user_id,count(*) AS score FROM sudoku_daily_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
CREATE FUNCTION sudoku_daily_private.validate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Published grids are immutable'; END IF;
 IF sudoku_private.solutions(NEW.solution) IS DISTINCT FROM ARRAY[NEW.solution] OR EXISTS(SELECT FROM generate_series(1,81) i WHERE substr(NEW.givens,i,1)<>'0' AND substr(NEW.givens,i,1)<>substr(NEW.solution,i,1)) THEN RAISE EXCEPTION 'Invalid solution or givens'; END IF;
 IF length(replace(NEW.givens,'0',''))<>(CASE WHEN NEW.hard THEN 26 ELSE 34 END) THEN RAISE EXCEPTION 'Clue count'; END IF;
 IF EXISTS(SELECT FROM sudoku_private.puzzles WHERE solution=NEW.solution OR givens=NEW.givens) OR EXISTS(SELECT FROM sudoku_hard_private.puzzles WHERE solution=NEW.solution OR givens=NEW.givens) THEN RAISE EXCEPTION 'Weekly overlap'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER validate_grid BEFORE INSERT OR DELETE OR UPDATE ON sudoku_daily_private.puzzles FOR EACH ROW EXECUTE FUNCTION sudoku_daily_private.validate();
/* PRIVATE_BANK_INSERT */
CREATE OR REPLACE FUNCTION sudoku_daily_private.save(difficulty boolean, p_week date, p_board text, p_notes integer[], p_revision integer, p_submit boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
 who uuid := auth.uid();
 puzzle sudoku_daily_private.puzzles%ROWTYPE;
 play sudoku_daily_private.plays%ROWTYPE;
 written_at timestamptz;
 solved boolean;
 i integer;
BEGIN
 IF who IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=who) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_week IS DISTINCT FROM akari_private.day_of(clock_timestamp()) THEN RETURN '{"status":"stale"}'; END IF;
 SELECT * INTO puzzle FROM sudoku_daily_private.puzzles WHERE week=p_week AND hard=difficulty;
 IF NOT FOUND THEN RETURN '{"status":"unavailable"}'; END IF;
 IF p_board IS NULL OR p_board !~ '^[0-9]{81}$' OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647
   OR p_submit IS NULL OR (p_submit AND position('0' IN p_board)>0)
   OR array_ndims(p_notes) IS DISTINCT FROM 1 OR array_lower(p_notes,1) IS DISTINCT FROM 1
   OR cardinality(p_notes) IS DISTINCT FROM 81 THEN
   RAISE EXCEPTION 'Invalid Sudoku input' USING ERRCODE='22023';
 END IF;
 FOR i IN 1..81 LOOP
   IF p_notes[i] IS NULL OR p_notes[i] NOT BETWEEN 0 AND 511 OR
      (substr(p_board,i,1)<>'0' AND p_notes[i]<>0) OR
      (substr(puzzle.givens,i,1)<>'0' AND substr(puzzle.givens,i,1)<>substr(p_board,i,1)) THEN
     RAISE EXCEPTION 'Invalid Sudoku cell' USING ERRCODE='22023';
   END IF;
 END LOOP;
 -- Serialize writes even when this is the first save. Account UID is verified by PostgREST.
 PERFORM pg_advisory_xact_lock(hashtextextended('disco-sudoku-daily:'||who::text,0));
 written_at := clock_timestamp();
 IF p_week IS DISTINCT FROM akari_private.day_of(written_at) THEN RETURN '{"status":"stale"}'; END IF;
 SELECT * INTO play FROM sudoku_daily_private.plays WHERE user_id=who AND week=p_week AND hard=difficulty;
 IF play.solved_at IS NOT NULL THEN
   RETURN jsonb_build_object('status','solved','revision',play.revision);
 END IF;
 IF p_revision<>coalesce(play.revision,0) THEN
   RETURN jsonb_build_object('status','conflict','revision',play.revision,'board',play.board,'notes',play.notes);
 END IF;
 solved := p_submit AND p_board=puzzle.solution;
 INSERT INTO sudoku_daily_private.plays VALUES(who,p_week,difficulty,p_board,p_notes,p_revision+1,CASE WHEN solved THEN written_at END)
 ON CONFLICT (user_id,week,hard) DO UPDATE SET board=excluded.board,notes=excluded.notes,
   revision=excluded.revision,solved_at=excluded.solved_at;
 IF solved THEN
   PERFORM profile_metrics_private.record_award(who,'sudoku-daily',jsonb_build_array(difficulty,p_week),1,written_at);
 ELSE
   PERFORM profile_metrics_private.record_attempt(who,'sudoku-daily',written_at);
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN solved THEN 'solved' WHEN p_submit THEN 'incorrect' ELSE 'saved' END,
   'revision',p_revision+1);
END
$function$;
CREATE FUNCTION sudoku_daily_private.status(who uuid,w date,h boolean) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('week',w,'day',w,'available',p.week IS NOT NULL,'done',g.solved_at IS NOT NULL,'started',g.user_id IS NOT NULL,
 'keep_streak',EXISTS(SELECT FROM sudoku_daily_private.plays WHERE user_id=who AND hard=h AND week=w-1 AND solved_at IS NOT NULL),
 'next_available',EXISTS(SELECT FROM sudoku_daily_private.puzzles WHERE hard=h AND week=w+1),
 'reset_at',(w+1)::timestamp AT TIME ZONE 'Europe/Stockholm',
 'status',CASE WHEN p.week IS NULL THEN 'unavailable' WHEN g.solved_at IS NOT NULL THEN 'solved' WHEN g.user_id IS NOT NULL THEN 'continue' ELSE 'play' END)
 FROM (SELECT 1) base LEFT JOIN sudoku_daily_private.puzzles p ON p.week=w AND p.hard=h
 LEFT JOIN sudoku_daily_private.plays g ON g.week=w AND g.hard=h AND g.user_id=who
$fn$;
CREATE FUNCTION sudoku_daily_private.stats(who uuid,current_week date,difficulty boolean) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 WITH solved AS (SELECT week,week-row_number() OVER (ORDER BY week)::integer AS island FROM sudoku_daily_private.plays WHERE hard=difficulty AND user_id=who AND solved_at IS NOT NULL AND week<=current_week),
 runs AS (SELECT count(*) n,max(week) last_day FROM solved GROUP BY island)
 SELECT jsonb_build_object('solved',(SELECT count(*) FROM solved),'best_streak',coalesce(max(n),0),'current_streak',coalesce(max(n) FILTER(WHERE last_day=(SELECT max(week) FROM solved) AND last_day>=current_week-1),0)) FROM runs
$fn$;
CREATE OR REPLACE FUNCTION sudoku_daily_private.state(difficulty boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
 WITH active AS (SELECT akari_private.day_of(statement_timestamp()) AS week)
 SELECT sudoku_daily_private.status(auth.uid(),a.week,difficulty)||jsonb_build_object(
   'givens',p.givens,'board',s.board,'notes',s.notes,'revision',coalesce(s.revision,0),
   'number',a.week-(SELECT min(week) FROM sudoku_daily_private.puzzles WHERE hard=difficulty)+1,'reset_at',((a.week+1)::timestamp AT TIME ZONE 'Europe/Stockholm'),'server_now',statement_timestamp())
 FROM active a LEFT JOIN sudoku_daily_private.puzzles p ON p.week=a.week AND p.hard=difficulty
 LEFT JOIN sudoku_daily_private.plays s ON s.week=a.week AND s.hard=difficulty AND s.user_id=auth.uid()
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_hard_state()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.state(true)
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_hard_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.stats(auth.uid(),akari_private.day_of(statement_timestamp()),true) WHERE auth.uid() IS NOT NULL
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_hard_write(p_week date, p_board text, p_notes integer[], p_revision integer, p_submit boolean)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.save(true,p_week,p_board,p_notes,p_revision,p_submit)
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_state()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.state(false)
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.stats(auth.uid(),akari_private.day_of(statement_timestamp()),false) WHERE auth.uid() IS NOT NULL
$function$;
CREATE OR REPLACE FUNCTION public.disco_sudoku_daily_write(p_week date, p_board text, p_notes integer[], p_revision integer, p_submit boolean)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT sudoku_daily_private.save(false,p_week,p_board,p_notes,p_revision,p_submit)
$function$;
REVOKE ALL ON FUNCTION public.disco_sudoku_daily_state(),public.disco_sudoku_daily_stats(),public.disco_sudoku_daily_write(date,text,integer[],integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_sudoku_daily_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_sudoku_daily_stats(),public.disco_sudoku_daily_write(date,text,integer[],integer,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.disco_sudoku_daily_hard_state(),public.disco_sudoku_daily_hard_stats(),public.disco_sudoku_daily_hard_write(date,text,integer[],integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_sudoku_daily_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_sudoku_daily_hard_stats(),public.disco_sudoku_daily_hard_write(date,text,integer[],integer,boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA sudoku_daily_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sudoku_daily_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('sudoku-daily','-infinity'::date,true);
/* INTEGRATION_PATCH */
