-- Deployment template; private scheduled bank and guarded integration definitions are injected separately.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE slitherlink_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE slitherlink_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE TEMP TABLE slitherlink_before_sky ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('skyscrapers');
CREATE TEMP TABLE slitherlink_before_kakuro ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('kakuro');
CREATE TEMP TABLE slitherlink_before_doku ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('discodoku');
CREATE TEMP TABLE slitherlink_before_battle ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('battleships');
CREATE TEMP TABLE slitherlink_before_nono ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('nonogram');
CREATE TEMP TABLE slitherlink_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE slitherlink_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE SCHEMA slitherlink_private;
REVOKE ALL ON SCHEMA slitherlink_private FROM PUBLIC,anon,authenticated;
-- Board tokens are 000 (empty), 001–009 (digit), 201–3ff (nonempty candidate bitmask).
-- Board tokens: 0 unknown, 1 line, 2 excluded.
CREATE FUNCTION slitherlink_private.valid_board(b text,h boolean,c text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT length(b)=CASE WHEN h THEN 220 ELSE 112 END AND b~'^[012]+$'
 AND length(c)=CASE WHEN h THEN 100 ELSE 49 END AND c~'^[.0-3]+$' AND c~'[0-3]'
$fn$;
CREATE FUNCTION slitherlink_private.valid_solution(b text,h boolean,c text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 10 ELSE 7 END;
 off integer:=n*(n+1); e integer; r integer; col integer; i integer; a integer; z integer; cnt integer; target text;
 deg integer[]:=array_fill(0,ARRAY[(n+1)*(n+1)]); ends_a integer[]:=ARRAY[]::integer[]; ends_b integer[]:=ARRAY[]::integer[];
 reached integer[]:=ARRAY[]::integer[]; first integer:=0; k integer:=1; cur integer; other integer; line_count integer:=0;
BEGIN
 IF NOT slitherlink_private.valid_board(b,h,c) OR strpos(b,'0')>0 OR strpos(b,'1')=0 THEN RETURN false; END IF;
 FOR e IN 0..2*off-1 LOOP
  IF e<off THEN r:=e/n;col:=e%n;a:=r*(n+1)+col+1;z:=a+1;
  ELSE r:=(e-off)/(n+1);col:=(e-off)%(n+1);a:=r*(n+1)+col+1;z:=a+n+1;END IF;
  ends_a:=array_append(ends_a,a);ends_b:=array_append(ends_b,z);
  IF substr(b,e+1,1)='1' THEN deg[a]:=deg[a]+1;deg[z]:=deg[z]+1;line_count:=line_count+1;IF first=0 THEN first:=a;END IF;END IF;
 END LOOP;
 IF EXISTS(SELECT FROM unnest(deg) d WHERE d NOT IN (0,2)) THEN RETURN false; END IF;
 FOR i IN 0..n*n-1 LOOP
  target:=substr(c,i+1,1);IF target='.' THEN CONTINUE;END IF;
  r:=i/n;col:=i%n;
  cnt:=(substr(b,r*n+col+1,1)='1')::integer+(substr(b,(r+1)*n+col+1,1)='1')::integer
    +(substr(b,off+r*(n+1)+col+1,1)='1')::integer+(substr(b,off+r*(n+1)+col+2,1)='1')::integer;
  IF cnt<>target::integer THEN RETURN false; END IF;
 END LOOP;
 reached:=ARRAY[first];
 WHILE k<=cardinality(reached) LOOP
  cur:=reached[k];k:=k+1;
  FOR e IN 1..2*off LOOP
   IF substr(b,e,1)<>'1' THEN CONTINUE; END IF;
   other:=CASE WHEN ends_a[e]=cur THEN ends_b[e] WHEN ends_b[e]=cur THEN ends_a[e] ELSE 0 END;
   IF other<>0 AND NOT other=ANY(reached) THEN reached:=array_append(reached,other);END IF;
  END LOOP;
 END LOOP;
 RETURN cardinality(reached)=line_count;
END $fn$;
CREATE TABLE slitherlink_private.puzzles(
 hard boolean NOT NULL,week date NOT NULL CHECK(extract(isodow FROM week)=1),
 number integer NOT NULL CHECK(number>0),clues text NOT NULL,solution text NOT NULL,
 PRIMARY KEY(hard,week),UNIQUE(hard,number),UNIQUE(hard,clues),UNIQUE(hard,solution),
 CHECK(slitherlink_private.valid_solution(solution,hard,clues))
);
CREATE TABLE slitherlink_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,week date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,week),FOREIGN KEY(hard,week) REFERENCES slitherlink_private.puzzles(hard,week),
 CHECK(length(board)=CASE WHEN hard THEN 220 ELSE 112 END AND board~'^[012]+$')
);
CREATE TABLE slitherlink_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE slitherlink_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE slitherlink_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE slitherlink_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW slitherlink_private.scores AS SELECT user_id,count(*) AS score FROM slitherlink_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION slitherlink_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Slitherlink puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON slitherlink_private.puzzles FOR EACH ROW EXECUTE FUNCTION slitherlink_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION slitherlink_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle slitherlink_private.puzzles%ROWTYPE; old slitherlink_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT IN (112,220) OR p_board !~ '^[012]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT IN (112,220) OR b !~ '^[012]+$')
 THEN RAISE EXCEPTION 'Invalid Slitherlink draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('slitherlink:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>slitherlink_private.week_of(t) OR p_day<>slitherlink_private.week_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM slitherlink_private.puzzles WHERE hard=h AND week=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT slitherlink_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT slitherlink_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid Slitherlink cells' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM slitherlink_private.plays WHERE user_id=u AND hard=h AND week=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN slitherlink_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN slitherlink_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND replace(p_board,'0','2')=puzzle.solution;
 IF slitherlink_private.week_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO slitherlink_private.plays(user_id,hard,week,board,history,revision,solved_at)
 VALUES(u,h,p_day,CASE WHEN win THEN puzzle.solution ELSE p_board END,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,week) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'slitherlink',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'slitherlink',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1)||CASE WHEN win THEN jsonb_build_object('board',puzzle.solution) ELSE '{}'::jsonb END;
END $fn$;
CREATE FUNCTION public.disco_slitherlink_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_slitherlink_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_slitherlink_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_slitherlink_state(),public.disco_slitherlink_stats(),public.disco_slitherlink_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_slitherlink_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_slitherlink_stats(),public.disco_slitherlink_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_slitherlink_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_slitherlink_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_slitherlink_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT slitherlink_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_slitherlink_hard_state(),public.disco_slitherlink_hard_stats(),public.disco_slitherlink_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_slitherlink_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_slitherlink_hard_stats(),public.disco_slitherlink_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA slitherlink_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA slitherlink_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('slitherlink','-infinity'::date,true);
/* INTEGRATION_PATCH */
