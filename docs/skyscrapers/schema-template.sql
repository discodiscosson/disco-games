-- Deployment template. Requires the verified private bank and guarded integration patches.
-- Do not run this file directly. Neither the schedule nor the production seed belongs in Git.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE sky_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE sky_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE SCHEMA skyscrapers_private;
REVOKE ALL ON SCHEMA skyscrapers_private FROM PUBLIC,anon,authenticated;
CREATE FUNCTION skyscrapers_private.valid_board(b text,h boolean,c text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT CASE WHEN h THEN length(b)=36 AND b~'^[0-6]+$' AND length(c)=24 AND c~'^[1-6]+$'
 ELSE length(b)=16 AND b~'^[0-4]+$' AND length(c)=16 AND c~'^[1-4]+$' END
$fn$;
CREATE FUNCTION skyscrapers_private.valid_solution(b text,h boolean,c text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 6 ELSE 4 END; i integer; j integer; direction integer; ix integer; v integer; mask integer; tallest integer; visible integer;
BEGIN
 IF NOT skyscrapers_private.valid_board(b,h,c) OR strpos(b,'0')>0 THEN RETURN false; END IF;
 FOR direction IN 0..3 LOOP
  FOR i IN 0..n-1 LOOP
   mask:=0;tallest:=0;visible:=0;
   FOR j IN 0..n-1 LOOP
    ix:=CASE direction WHEN 0 THEN j*n+i WHEN 1 THEN (n-1-j)*n+i WHEN 2 THEN i*n+j ELSE i*n+n-1-j END;
    v:=substr(b,ix+1,1)::integer;
    IF (mask & (1<<v))<>0 THEN RETURN false; END IF;
    mask:=mask | (1<<v);
    IF v>tallest THEN tallest:=v;visible:=visible+1;END IF;
   END LOOP;
   IF visible<>substr(c,direction*n+i+1,1)::integer THEN RETURN false; END IF;
  END LOOP;
 END LOOP;
 RETURN true;
END $fn$;
CREATE TABLE skyscrapers_private.puzzles(
 hard boolean NOT NULL,day date NOT NULL,number integer NOT NULL CHECK(number>0),
 clues text NOT NULL,solution text NOT NULL,PRIMARY KEY(hard,day),UNIQUE(hard,number),UNIQUE(hard,clues),UNIQUE(hard,solution),
 CHECK(skyscrapers_private.valid_solution(solution,hard,clues))
);
CREATE TABLE skyscrapers_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,day date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,day),FOREIGN KEY(hard,day) REFERENCES skyscrapers_private.puzzles(hard,day),
 CHECK(CASE WHEN hard THEN length(board)=36 AND board~'^[0-6]+$' ELSE length(board)=16 AND board~'^[0-4]+$' END)
);
CREATE TABLE skyscrapers_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE skyscrapers_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE skyscrapers_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE skyscrapers_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW skyscrapers_private.scores AS SELECT user_id,count(*) AS score FROM skyscrapers_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION skyscrapers_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Skyscrapers puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON skyscrapers_private.puzzles FOR EACH ROW EXECUTE FUNCTION skyscrapers_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION skyscrapers_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle skyscrapers_private.puzzles%ROWTYPE; old skyscrapers_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT BETWEEN 1 AND 36 OR p_board !~ '^[0-6]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 36 OR b !~ '^[0-6]+$')
 THEN RAISE EXCEPTION 'Invalid Skyscrapers draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('skyscrapers:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>skyscrapers_private.day_of(t) OR p_day<>skyscrapers_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM skyscrapers_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT skyscrapers_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT skyscrapers_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM skyscrapers_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN skyscrapers_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN skyscrapers_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF skyscrapers_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO skyscrapers_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'skyscrapers',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'skyscrapers',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_skyscrapers_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_skyscrapers_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_skyscrapers_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_skyscrapers_state(),public.disco_skyscrapers_stats(),public.disco_skyscrapers_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_skyscrapers_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_skyscrapers_stats(),public.disco_skyscrapers_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_skyscrapers_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_skyscrapers_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_skyscrapers_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT skyscrapers_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_skyscrapers_hard_state(),public.disco_skyscrapers_hard_stats(),public.disco_skyscrapers_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_skyscrapers_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_skyscrapers_hard_stats(),public.disco_skyscrapers_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA skyscrapers_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA skyscrapers_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('skyscrapers','-infinity'::date,true);
/* INTEGRATION_PATCH */
