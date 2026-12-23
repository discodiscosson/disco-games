-- Deployment template. Requires the verified private bank and guarded integration patches.
-- Do not run this file directly. Neither the schedule nor the production seed belongs in Git.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE akari_before_totals ON COMMIT DROP AS SELECT * FROM disco_boards_private.overall_totals(NULL::text);
CREATE TEMP TABLE akari_before_coverage ON COMMIT DROP AS SELECT * FROM profile_metrics_private.coverage;
CREATE TEMP TABLE akari_before_periods ON COMMIT DROP AS SELECT p AS period,public.disco_leaderboard_page('overall',p,NULL,0,10) AS payload FROM unnest(ARRAY['all','day','week','month']) p;
CREATE TEMP TABLE akari_before_sky ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('skyscrapers');
CREATE TEMP TABLE akari_before_hashi ON COMMIT DROP AS SELECT * FROM disco_boards_private.game_rows('hashi');
CREATE SCHEMA akari_private;
REVOKE ALL ON SCHEMA akari_private FROM PUBLIC,anon,authenticated;
CREATE FUNCTION akari_private.valid_board(b text,h boolean,c text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
 SELECT length(b)=CASE WHEN h THEN 100 ELSE 49 END AND length(c)=length(b)
 AND b~'^[012]+$' AND c~'^[.X0-4]+$' AND strpos(c,'.')>0
 AND NOT EXISTS(SELECT FROM generate_series(1,length(b)) i WHERE substr(c,i,1)<>'.' AND substr(b,i,1)<>'0')
$fn$;
CREATE FUNCTION akari_private.valid_solution(b text,h boolean,c text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $fn$
DECLARE n integer:=CASE WHEN h THEN 10 ELSE 7 END; i integer; j integer; r integer; col integer; rr integer; cc integer; k integer; direction integer; lit integer; adjacent integer; wall text;
BEGIN
 IF NOT akari_private.valid_board(b,h,c) OR strpos(b,'2')>0 THEN RETURN false; END IF;
 FOR i IN 0..n*n-1 LOOP
  r:=i/n;col:=i%n;wall:=substr(c,i+1,1);
  IF wall='.' THEN
   lit:=CASE WHEN substr(b,i+1,1)='1' THEN 1 ELSE 0 END;
   FOR direction IN 0..3 LOOP
    FOR k IN 1..n-1 LOOP
     rr:=r+CASE direction WHEN 0 THEN -k WHEN 1 THEN k ELSE 0 END;
     cc:=col+CASE direction WHEN 2 THEN -k WHEN 3 THEN k ELSE 0 END;
     EXIT WHEN rr<0 OR rr>=n OR cc<0 OR cc>=n;
     j:=rr*n+cc;
     EXIT WHEN substr(c,j+1,1)<>'.';
     IF substr(b,j+1,1)='1' THEN lit:=lit+1; END IF;
    END LOOP;
   END LOOP;
   IF lit=0 OR (substr(b,i+1,1)='1' AND lit>1) THEN RETURN false; END IF;
  ELSIF wall<>'X' THEN
   adjacent:=0;
   IF r>0 AND substr(b,i-n+1,1)='1' THEN adjacent:=adjacent+1; END IF;
   IF r<n-1 AND substr(b,i+n+1,1)='1' THEN adjacent:=adjacent+1; END IF;
   IF col>0 AND substr(b,i,1)='1' THEN adjacent:=adjacent+1; END IF;
   IF col<n-1 AND substr(b,i+2,1)='1' THEN adjacent:=adjacent+1; END IF;
   IF adjacent<>wall::integer THEN RETURN false; END IF;
  END IF;
 END LOOP;
 RETURN true;
END $fn$;
CREATE TABLE akari_private.puzzles(
 hard boolean NOT NULL,day date NOT NULL,number integer NOT NULL CHECK(number>0),
 clues text NOT NULL,solution text NOT NULL,PRIMARY KEY(hard,day),UNIQUE(hard,number),UNIQUE(hard,clues),
 CHECK(akari_private.valid_solution(solution,hard,clues))
);
CREATE TABLE akari_private.plays(
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 hard boolean NOT NULL,day date NOT NULL,board text NOT NULL,
 history text[] NOT NULL CHECK(cardinality(history)<=100),revision integer NOT NULL CHECK(revision>0),solved_at timestamptz,
 PRIMARY KEY(user_id,hard,day),FOREIGN KEY(hard,day) REFERENCES akari_private.puzzles(hard,day),
 CHECK(length(board)=CASE WHEN hard THEN 100 ELSE 49 END AND board~'^[012]+
);
CREATE TABLE akari_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE akari_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW akari_private.scores AS SELECT user_id,count(*) AS score FROM akari_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION akari_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Akari puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON akari_private.puzzles FOR EACH ROW EXECUTE FUNCTION akari_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION akari_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle akari_private.puzzles%ROWTYPE; old akari_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT BETWEEN 1 AND 100 OR p_board !~ '^[012]+
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[0-6]+$')
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid Akari cells' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND replace(p_board,'2','0')=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
)
);
CREATE TABLE akari_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE akari_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW akari_private.scores AS SELECT user_id,count(*) AS score FROM akari_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION akari_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Akari puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON akari_private.puzzles FOR EACH ROW EXECUTE FUNCTION akari_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION akari_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle akari_private.puzzles%ROWTYPE; old akari_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT BETWEEN 1 AND 100 OR p_board !~ '^[0-6]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[0-6]+$')
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */

 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[012]+)
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
)
);
CREATE TABLE akari_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE akari_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW akari_private.scores AS SELECT user_id,count(*) AS score FROM akari_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION akari_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Akari puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON akari_private.puzzles FOR EACH ROW EXECUTE FUNCTION akari_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION akari_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle akari_private.puzzles%ROWTYPE; old akari_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT BETWEEN 1 AND 100 OR p_board !~ '^[0-6]+$'
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[0-6]+$')
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
)
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
)
);
CREATE TABLE akari_private.originals(sig text PRIMARY KEY,definition text NOT NULL,installed text,acl text NOT NULL,owner text NOT NULL);
ALTER TABLE akari_private.puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE akari_private.originals ENABLE ROW LEVEL SECURITY;
CREATE VIEW akari_private.scores AS SELECT user_id,count(*) AS score FROM akari_private.plays WHERE solved_at IS NOT NULL GROUP BY user_id;
/* PRIVATE_BANK_INSERT */
CREATE FUNCTION akari_private.immutable_puzzle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Published Akari puzzles are immutable'; END $fn$;
CREATE TRIGGER immutable_puzzle BEFORE UPDATE OR DELETE ON akari_private.puzzles FOR EACH ROW EXECUTE FUNCTION akari_private.immutable_puzzle();
/* PRIVATE_STATUS_FUNCTIONS */
CREATE FUNCTION akari_private.write(h boolean,p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE u uuid:=auth.uid(); puzzle akari_private.puzzles%ROWTYPE; old akari_private.plays%ROWTYPE; win boolean; t timestamptz;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_revision IS NULL OR p_revision<0 OR p_revision>=2147483647 OR p_submit IS NULL
 OR p_board IS NULL OR length(p_board) NOT BETWEEN 1 AND 100 OR p_board !~ '^[012]+
 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[0-6]+$')
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */

 OR p_history IS NULL OR cardinality(p_history)>100 OR coalesce(array_ndims(p_history),1)<>1
 OR EXISTS(SELECT FROM unnest(p_history) b WHERE b IS NULL OR length(b) NOT BETWEEN 1 AND 100 OR b !~ '^[012]+)
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
)
 THEN RAISE EXCEPTION 'Invalid Akari draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('akari:'||u::text,0));
 t:=clock_timestamp();
 IF p_day<>akari_private.day_of(t) OR p_day<>akari_private.day_of(statement_timestamp()) THEN RETURN '{"status":"expired"}'; END IF;
 SELECT * INTO puzzle FROM akari_private.puzzles WHERE hard=h AND day=p_day;
 IF NOT FOUND THEN RETURN '{"status":"expired"}'; END IF;
 IF NOT akari_private.valid_board(p_board,h,puzzle.clues) OR EXISTS(SELECT FROM unnest(p_history) b WHERE NOT akari_private.valid_board(b,h,puzzle.clues))
 THEN RAISE EXCEPTION 'Invalid heights' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM akari_private.plays WHERE user_id=u AND hard=h AND day=p_day FOR UPDATE;
 IF old.solved_at IS NOT NULL THEN RETURN akari_private.state(u,h)||'{"status":"solved"}'::jsonb; END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RETURN akari_private.state(u,h)||'{"status":"conflict"}'::jsonb; END IF;
 win:=p_submit AND p_board=puzzle.solution;
 IF akari_private.day_of(clock_timestamp())<>p_day THEN RETURN '{"status":"expired"}'; END IF;
 INSERT INTO akari_private.plays(user_id,hard,day,board,history,revision,solved_at)
 VALUES(u,h,p_day,p_board,p_history,p_revision+1,CASE WHEN win THEN t END)
 ON CONFLICT(user_id,hard,day) DO UPDATE SET board=excluded.board,history=excluded.history,revision=excluded.revision,solved_at=excluded.solved_at;
 IF win THEN PERFORM profile_metrics_private.record_award(u,'akari',jsonb_build_array(p_day,CASE WHEN h THEN 'hard' ELSE 'normal' END),1,t); END IF;
 IF old.user_id IS NULL OR p_submit THEN PERFORM profile_metrics_private.record_attempt(u,'akari',t); END IF;
 RETURN jsonb_build_object('status',CASE WHEN win THEN 'won' WHEN p_submit THEN 'invalid' ELSE 'saved' END,'revision',p_revision+1);
END $fn$;
CREATE FUNCTION public.disco_akari_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),false) $fn$;
CREATE FUNCTION public.disco_akari_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),false) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(false,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_state(),public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_stats(),public.disco_akari_write(date,integer,text,text[],boolean) TO authenticated;
CREATE FUNCTION public.disco_akari_hard_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.state(auth.uid(),true) $fn$;
CREATE FUNCTION public.disco_akari_hard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.stats(auth.uid(),true) WHERE auth.uid() IS NOT NULL $fn$;
CREATE FUNCTION public.disco_akari_hard_write(p_day date,p_revision integer,p_board text,p_history text[],p_submit boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT akari_private.write(true,p_day,p_revision,p_board,p_history,p_submit) $fn$;
REVOKE ALL ON FUNCTION public.disco_akari_hard_state(),public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_state() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_akari_hard_stats(),public.disco_akari_hard_write(date,integer,text,text[],boolean) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA akari_private FROM PUBLIC,anon,authenticated;
INSERT INTO profile_metrics_private.games(game_id,points_complete_from,attempts_complete) VALUES('akari','-infinity'::date,true);
/* INTEGRATION_PATCH */
