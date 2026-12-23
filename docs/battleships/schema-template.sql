-- Deployment template; private scheduled bank and guarded integration definitions are injected separately.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE battleships_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE battleships_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE TEMP TABLE battleships_before_sky ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('skyscrapers');
CREATE TEMP TABLE battleships_before_kakuro ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('kakuro');
CREATE TEMP TABLE battleships_before_doku ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('discodoku');
CREATE TEMP TABLE battleships_before_nono ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('nonogram');
CREATE TEMP TABLE battleships_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE battleships_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA battleships_private;
REVOKE ALL ON SCHEMA battleships_private FROM PUBLIC,anon,authenticated;
-- Board tokens are 000 (empty), 001–009 (digit), 201–3ff (nonempty candidate bitmask).
-- Board tokens: 0 unknown, 1 disco ball (ship segment), 2 water.
CREATE FUNCTION battleships_private.valid_board(b text,h boolean,c jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 10 ELSE 8 END; givens text:=c->>'givens'; i integer;
BEGIN
 IF length(b)<>n*n OR b!~'^[012]+$' OR givens IS NULL OR length(givens)<>n*n OR givens!~'^[012]+$' THEN RETURN false; END IF;
 FOR i IN 1..n*n LOOP
  IF substr(givens,i,1)<>'0' AND substr(givens,i,1)<>substr(b,i,1) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $fn$;
CREATE FUNCTION battleships_private.valid_solution(b text,h boolean,c jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 10 ELSE 8 END; max_len integer:=CASE WHEN h THEN 4 ELSE 3 END;
 expected integer[]:=CASE WHEN h THEN ARRAY[4,3,2,1] ELSE ARRAY[3,2,1,0] END;
 found_counts integer[]:=ARRAY[0,0,0,0]; i integer; j integer; r integer; col integer; dx integer; dy integer; rr integer; cc integer; cntrow integer; cntcol integer; size integer;
 horizontal boolean; vertical boolean; target integer;
BEGIN
 IF NOT battleships_private.valid_board(b,h,c) OR strpos(b,'0')>0 OR jsonb_typeof(c)<>'object' THEN RETURN false; END IF;
 IF jsonb_typeof(c->'rows') IS DISTINCT FROM 'array' OR jsonb_typeof(c->'cols') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(c->'rows')<>n OR jsonb_array_length(c->'cols')<>n THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements((c->'rows')||(c->'cols')) x WHERE jsonb_typeof(x)<>'number' OR x::text!~'^[0-9]+$') THEN RETURN false; END IF;
 FOR i IN 0..n-1 LOOP
  cntrow:=0;cntcol:=0;
  FOR j IN 0..n-1 LOOP
   IF substr(b,i*n+j+1,1)='1' THEN cntrow:=cntrow+1; END IF;
   IF substr(b,j*n+i+1,1)='1' THEN cntcol:=cntcol+1; END IF;
  END LOOP;
  IF cntrow<>(c->'rows'->>i)::integer OR cntcol<>(c->'cols'->>i)::integer THEN RETURN false; END IF;
 END LOOP;
 FOR i IN 0..n*n-1 LOOP
  IF substr(b,i+1,1)<>'1' THEN CONTINUE; END IF;
  r:=i/n;col:=i%n;
  FOREACH dy IN ARRAY ARRAY[-1,1] LOOP
   FOREACH dx IN ARRAY ARRAY[-1,1] LOOP
    rr:=r+dy;cc:=col+dx;
    IF rr>=0 AND rr<n AND cc>=0 AND cc<n AND substr(b,rr*n+cc+1,1)='1' THEN RETURN false; END IF;
   END LOOP;
  END LOOP;
  horizontal:=(col>0 AND substr(b,i,1)='1') OR (col<n-1 AND substr(b,i+2,1)='1');
  vertical:=(r>0 AND substr(b,i-n+1,1)='1') OR (r<n-1 AND substr(b,i+n+1,1)='1');
  IF horizontal AND vertical THEN RETURN false; END IF;
  -- Count only the top/left end of each component.
  IF (col>0 AND substr(b,i,1)='1') OR (r>0 AND substr(b,i-n+1,1)='1') THEN CONTINUE; END IF;
  size:=1;
  IF horizontal THEN
   j:=i+1;WHILE j<n*n AND j/n=r AND substr(b,j+1,1)='1' LOOP size:=size+1;j:=j+1;END LOOP;
  ELSIF vertical THEN
   j:=i+n;WHILE j<n*n AND substr(b,j+1,1)='1' LOOP size:=size+1;j:=j+n;END LOOP;
  END IF;
  IF size>max_len THEN RETURN false; END IF;
  found_counts[size]:=found_counts[size]+1;
 END LOOP;
 RETURN found_counts=expected;
END $fn$;
CREATE TABLE battleships_private.puzzles(
 hard boolean NOT NULL,week date NOT NULL CHECK(extract(isodow FROM week)=1),
 number integer NOT NULL CHECK(number>0),clues jsonb NOT NULL,solution text NOT NULL,
 PRIMARY KEY(hard,week),UNIQUE(hard,number),UNIQUE(hard,clues),UNIQUE(hard,solution),
 CHECK(battleships_private.valid_solution(solution,hard,clues))
);
CREATE TABLE battleships_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,week date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,week),FOREIGN KEY(hard,week) REFERENCES battleships_private.puzzles(hard,week),
 CHECK(length(board)=CASE WHEN hard THEN 100 ELSE 64 END AND board~'^[012]+$')
);
CREATE TABLE battleships_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE battleships_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE battleships_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE battleships_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW battleships_private.scores AS SELECT user_id,count(*) AS score FROM battleships_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION battleships_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Battleships puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON battleships_private.puzzles FOR EACH ROW EXECUTE FUNCTION battleships_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION battleships_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle battleships_private.puzzles%ROWTYPE; old battleships_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT IN (64,100) OR p_board !~ '^[012]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT IN (64,100) OR b !~ '^[012]+$')
 THEN RAISE EXCEPTION 'Invalid Battleships draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('battleships:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>battleships_private.week_of(t) OR p_day<>battleships_private.week_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM battleships_private.puzzles WHERE hard=h AND week=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT battleships_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT battleships_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid Battleships cells' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM battleships_private.plays WHERE user_id=u AND hard=h AND week=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN battleships_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN battleships_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND replace(p_board,'0','2')=puzzle.solution;
 IF battleships_private.week_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO battleships_private.plays(user_id,hard,week,board,history,revision,solved_at)
 VALUES(u,h,p_day,CASE WHEN win THEN puzzle.solution ELSE p_board END,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,week) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'battleships',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'battleships',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1)||CASE WHEN win THEN jsonb_build_object('board',puzzle.solution) ELSE '{}'::jsonb END;
END $fn$;
CREATE FUNCTION public.disco_battleships_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_battleships_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_battleships_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_battleships_state(),public.disco_battleships_stats(),public.disco_battleships_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_battleships_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_battleships_stats(),public.disco_battleships_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_battleships_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_battleships_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_battleships_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT battleships_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_battleships_hard_state(),public.disco_battleships_hard_stats(),public.disco_battleships_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_battleships_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_battleships_hard_stats(),public.disco_battleships_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA battleships_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA battleships_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('battleships','-infinity'::date,true);
/* INTEGRATION_PATCH */
