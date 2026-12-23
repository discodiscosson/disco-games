-- Deployment template; private scheduled bank and guarded integration definitions are injected separately.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE discodoku_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE discodoku_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE TEMP TABLE discodoku_before_sky ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('skyscrapers');
CREATE TEMP TABLE discodoku_before_kakuro ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('kakuro');
CREATE TEMP TABLE discodoku_before_nono ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('nonogram');
CREATE TEMP TABLE discodoku_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE discodoku_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA discodoku_private;
REVOKE ALL ON SCHEMA discodoku_private FROM PUBLIC,anon,authenticated;
-- Board tokens are 000 (empty), 001–009 (digit), 201–3ff (nonempty candidate bitmask).
CREATE FUNCTION discodoku_private.valid_board(b text,h boolean,c jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 9 ELSE 6 END; i integer; v integer; z bytea;
BEGIN
 IF length(b)<>n*n*3 OR b!~'^[0-9a-f]+$' THEN RETURN false; END IF;
 FOR i IN 0..n*n-1 LOOP
  z:=decode('0'||substr(b,i*3+1,3),'hex');v:=get_byte(z,0)*256+get_byte(z,1);
  IF NOT (v BETWEEN 0 AND n OR v BETWEEN 513 AND 512+(1<<n)-1) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $fn$;
CREATE FUNCTION discodoku_private.valid_solution(b text,h boolean,c jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 9 ELSE 6 END; i integer; j integer; v integer; rowmask integer; colmask integer; seen integer[]:=ARRAY[]::integer[]; cage jsonb; a integer[]; t integer; op integer; k integer; s integer; p integer; lo integer; hi integer; cells integer[]; reached integer[]; old_count integer;
BEGIN
 IF length(b)<>n*n OR b!~'^[1-9]+$' OR jsonb_typeof(c)<>'array' THEN RETURN false; END IF;
 FOR i IN 0..n-1 LOOP
  rowmask:=0;colmask:=0;
  FOR j IN 0..n-1 LOOP
   v:=substr(b,i*n+j+1,1)::integer;
   IF v>n OR (rowmask & (1<<v))<>0 THEN RETURN false; END IF;
   rowmask:=rowmask|(1<<v);
   v:=substr(b,j*n+i+1,1)::integer;
   IF v>n OR (colmask & (1<<v))<>0 THEN RETURN false; END IF;
   colmask:=colmask|(1<<v);
  END LOOP;
 END LOOP;
 FOR cage IN SELECT value FROM jsonb_array_elements(c) LOOP
  IF jsonb_typeof(cage)<>'array' THEN RETURN false; END IF;
  IF jsonb_array_length(cage) NOT BETWEEN 3 AND 5 THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM jsonb_array_elements(cage) x WHERE jsonb_typeof(x)<>'number' OR x::text!~'^[0-9]+$') THEN RETURN false; END IF;
  t:=(cage->>0)::integer;op:=(cage->>1)::integer;k:=jsonb_array_length(cage)-2;
  IF t NOT BETWEEN 1 AND 729 OR op NOT BETWEEN 0 AND 4 OR (op=0)<>(k=1) OR (op>=3 AND k<>2) THEN RETURN false; END IF;
  cells:=ARRAY(SELECT value::integer FROM jsonb_array_elements(cage) WITH ORDINALITY AS x(value,ord) WHERE ord>2);
  s:=0;p:=1;lo:=n;hi:=1;
  FOREACH i IN ARRAY cells LOOP
   IF i<0 OR i>=n*n OR i=ANY(seen) THEN RETURN false; END IF;
   seen:=array_append(seen,i);v:=substr(b,i+1,1)::integer;s:=s+v;p:=p*v;lo:=least(lo,v);hi:=greatest(hi,v);
  END LOOP;
  reached:=ARRAY[cells[1]];
  LOOP
   old_count:=cardinality(reached);
   FOREACH i IN ARRAY cells LOOP
    IF NOT i=ANY(reached) AND EXISTS(SELECT FROM unnest(reached) AS z(cell) WHERE abs(i/n-cell/n)+abs(i%n-cell%n)=1) THEN reached:=array_append(reached,i); END IF;
   END LOOP;
   EXIT WHEN cardinality(reached)=old_count;
  END LOOP;
  IF cardinality(reached)<>k OR NOT (CASE op WHEN 0 THEN s=t WHEN 1 THEN s=t WHEN 2 THEN p=t WHEN 3 THEN hi-lo=t WHEN 4 THEN hi=lo*t ELSE false END) THEN RETURN false; END IF;
 END LOOP;
 RETURN cardinality(seen)=n*n;
END $fn$;
CREATE FUNCTION discodoku_private.encode_solution(b text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT string_agg('00'||substr(b,i,1),'' ORDER BY i) FROM generate_series(1,length(b)) i
$fn$;
CREATE TABLE discodoku_private.puzzles(
 hard boolean NOT NULL,week date NOT NULL CHECK(extract(isodow FROM week)=1),
 number integer NOT NULL CHECK(number>0),clues jsonb NOT NULL,solution text NOT NULL,
 PRIMARY KEY(hard,week),UNIQUE(hard,number),UNIQUE(hard,clues),
 CHECK(discodoku_private.valid_solution(solution,hard,clues))
);
CREATE TABLE discodoku_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,week date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,week),FOREIGN KEY(hard,week) REFERENCES discodoku_private.puzzles(hard,week),
 CHECK(length(board)=CASE WHEN hard THEN 243 ELSE 108 END AND board~'^[0-9a-f]+$')
);
CREATE TABLE discodoku_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE discodoku_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE discodoku_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE discodoku_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW discodoku_private.scores AS SELECT user_id,count(*) AS score FROM discodoku_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION discodoku_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Discodoku puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON discodoku_private.puzzles FOR EACH ROW EXECUTE FUNCTION discodoku_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION discodoku_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle discodoku_private.puzzles%ROWTYPE; old discodoku_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT IN (108,243) OR p_board !~ '^[0-9a-f]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT IN (108,243) OR b !~ '^[0-9a-f]+$')
 THEN RAISE EXCEPTION 'Invalid Discodoku draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('discodoku:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>discodoku_private.week_of(t) OR p_day<>discodoku_private.week_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM discodoku_private.puzzles WHERE hard=h AND week=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT discodoku_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT discodoku_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid Discodoku cells' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM discodoku_private.plays WHERE user_id=u AND hard=h AND week=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN discodoku_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN discodoku_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=discodoku_private.encode_solution(puzzle.solution);
 IF discodoku_private.week_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO discodoku_private.plays(user_id,hard,week,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,week) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'discodoku',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'discodoku',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_discodoku_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_discodoku_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_discodoku_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_discodoku_state(),public.disco_discodoku_stats(),public.disco_discodoku_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_discodoku_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_discodoku_stats(),public.disco_discodoku_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_discodoku_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_discodoku_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_discodoku_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT discodoku_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_discodoku_hard_state(),public.disco_discodoku_hard_stats(),public.disco_discodoku_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_discodoku_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_discodoku_hard_stats(),public.disco_discodoku_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA discodoku_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA discodoku_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('discodoku','-infinity'::date,true);
/* INTEGRATION_PATCH */
