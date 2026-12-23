-- Deployment template; private scheduled bank and guarded integration definitions are injected separately.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE kakuro_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE kakuro_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE TEMP TABLE kakuro_before_sky ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('skyscrapers');
CREATE TEMP TABLE kakuro_before_nono ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('nonogram');
CREATE TEMP TABLE kakuro_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE kakuro_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA kakuro_private;
REVOKE ALL ON SCHEMA kakuro_private FROM PUBLIC,anon,authenticated;
-- Board tokens are 000 (empty), 001–009 (digit), 201–3ff (nonempty candidate bitmask).
CREATE FUNCTION kakuro_private.valid_board(b text,h boolean,c integer[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT length(b)=CASE WHEN h THEN 300 ELSE 147 END AND cardinality(c)*3=length(b)
 AND b~'^(00[0-9]|[23][0-9a-f]{2})+$'
 AND NOT EXISTS(SELECT FROM generate_subscripts(c,1) i WHERE substr(b,i*3-2,3)='200' OR (c[i]<>-1 AND substr(b,i*3-2,3)<>'000'))
$fn$;
CREATE FUNCTION kakuro_private.valid_solution(b text,h boolean,c integer[]) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 10 ELSE 7 END; i integer; j integer; step integer; clue integer; v integer; target integer; mask integer; total integer; len integer;
BEGIN
 IF array_ndims(c)<>1 OR array_lower(c,1)<>1 OR cardinality(c)<>n*n OR length(b)<>n*n OR b!~'^[0-9]+$' THEN RETURN false; END IF;
 IF NOT (-1=ANY(c)) OR EXISTS(SELECT FROM unnest(c) x WHERE x IS NULL OR x< -1 OR x>4545) THEN RETURN false; END IF;
 FOR i IN 0..n*n-1 LOOP
  clue:=c[i+1];v:=substr(b,i+1,1)::integer;
  IF clue=-1 THEN
   IF i<n OR i%n=0 OR v=0 THEN RETURN false; END IF;
   CONTINUE;
  END IF;
  IF v<>0 THEN RETURN false; END IF;
  FOREACH step IN ARRAY ARRAY[1,n] LOOP
   target:=CASE WHEN step=1 THEN clue/100 ELSE clue%100 END;
   mask:=0;total:=0;len:=0;j:=i+step;
   WHILE j<n*n AND (step<>1 OR j/n=i/n) AND c[j+1]=-1 LOOP
    v:=substr(b,j+1,1)::integer;
    IF v=0 OR (mask & (1<<v))<>0 THEN RETURN false; END IF;
    mask:=mask|(1<<v);total:=total+v;len:=len+1;j:=j+step;
   END LOOP;
   IF total<>target OR len=1 OR len>9 THEN RETURN false; END IF;
  END LOOP;
 END LOOP;
 RETURN true;
END $fn$;
CREATE FUNCTION kakuro_private.encode_solution(b text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT string_agg('00'||substr(b,i,1),'' ORDER BY i) FROM generate_series(1,length(b)) i
$fn$;
CREATE TABLE kakuro_private.puzzles(
 hard boolean NOT NULL,week date NOT NULL CHECK(extract(isodow FROM week)=1),
 number integer NOT NULL CHECK(number>0),clues integer[] NOT NULL,solution text NOT NULL,
 PRIMARY KEY(hard,week),UNIQUE(hard,number),UNIQUE(hard,clues),
 CHECK(kakuro_private.valid_solution(solution,hard,clues))
);
CREATE TABLE kakuro_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,week date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,week),FOREIGN KEY(hard,week) REFERENCES kakuro_private.puzzles(hard,week),
 CHECK(length(board)=CASE WHEN hard THEN 300 ELSE 147 END AND board~'^[0-9a-f]+$')
);
CREATE TABLE kakuro_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE kakuro_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE kakuro_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE kakuro_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW kakuro_private.scores AS SELECT user_id,count(*) AS score FROM kakuro_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION kakuro_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Kakuro puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON kakuro_private.puzzles FOR EACH ROW EXECUTE FUNCTION kakuro_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION kakuro_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle kakuro_private.puzzles%ROWTYPE; old kakuro_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT IN (147,300) OR p_board !~ '^[0-9a-f]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT IN (147,300) OR b !~ '^[0-9a-f]+$')
 THEN RAISE EXCEPTION 'Invalid Kakuro draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('kakuro:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>kakuro_private.week_of(t) OR p_day<>kakuro_private.week_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM kakuro_private.puzzles WHERE hard=h AND week=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT kakuro_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT kakuro_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid Kakuro cells' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM kakuro_private.plays WHERE user_id=u AND hard=h AND week=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN kakuro_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN kakuro_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=kakuro_private.encode_solution(puzzle.solution);
 IF kakuro_private.week_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO kakuro_private.plays(user_id,hard,week,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,week) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'kakuro',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'kakuro',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_kakuro_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_kakuro_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_kakuro_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_kakuro_state(),public.disco_kakuro_stats(),public.disco_kakuro_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_kakuro_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_kakuro_stats(),public.disco_kakuro_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_kakuro_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_kakuro_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_kakuro_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT kakuro_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_kakuro_hard_state(),public.disco_kakuro_hard_stats(),public.disco_kakuro_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_kakuro_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_kakuro_hard_stats(),public.disco_kakuro_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA kakuro_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA kakuro_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('kakuro','-infinity'::date,true);
/* INTEGRATION_PATCH */
