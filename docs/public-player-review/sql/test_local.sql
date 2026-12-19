-- Local synthetic tests only. Install the approved profile-history fixture and its 03 migration first.
BEGIN;

CREATE TABLE ue_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE f1_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE us_state_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE el_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE bp_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE tc_private.progress (user_id uuid, league text, best_streak int, PRIMARY KEY (user_id, league));
CREATE TABLE countries_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE stadiums_private.progress (user_id uuid PRIMARY KEY, best_streak int);

CREATE TEMP TABLE fixture_players AS
SELECT n, ('90000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid AS id FROM generate_series(1, 5) n;
INSERT INTO auth.users (id, is_anonymous) SELECT id, n = 4 FROM fixture_players WHERE n <> 5;
INSERT INTO public.profiles (user_id, username, country_code) SELECT id, 'Fixture ' || n, 'SE' FROM fixture_players;
CREATE TEMP VIEW scorers AS SELECT id FROM fixture_players WHERE n IN (1, 2, 4);

INSERT INTO public.completed_players (user_id, player_id) SELECT id, 'K' FROM scorers;
INSERT INTO public.flag_completed (user_id, flag_id) SELECT id, id FROM scorers;
INSERT INTO public.flag_player_stats (user_id, longest_streak) SELECT id, 6 FROM scorers;
INSERT INTO public.ap_completed (user_id, airport_id) SELECT id, 'A' FROM scorers;
INSERT INTO gw_private.progress (user_id, war_id, solved) SELECT id, id, true FROM scorers;
INSERT INTO ue_private.completed (user_id, election_id) SELECT id, id FROM scorers;
INSERT INTO f1_private.completed (user_id, track_id) SELECT id, id FROM scorers;
INSERT INTO us_state_private.completed (user_id, state_id) SELECT id, id FROM scorers;
INSERT INTO el_private.completed (user_id, element_id) SELECT id, 1 FROM scorers;
INSERT INTO bp_private.completed (user_id, ballpark_id) SELECT id, id FROM scorers;
INSERT INTO disco_movie.completed (user_id, movie_id) SELECT id, 'M' FROM scorers;
INSERT INTO disco_artist.completed (user_id, artist_id) SELECT id, 'A' FROM scorers;
INSERT INTO disco_kits.completed (user_id, club_id) SELECT id, 'K' FROM scorers;
INSERT INTO tc_private.completed (user_id, league, team_id)
SELECT id, league, 'T' FROM scorers CROSS JOIN unnest(ARRAY['NHL','NBA','NFL','MLB']) league;
INSERT INTO mumla.public_profiles (user_id) SELECT id FROM scorers;
INSERT INTO mumla.live_plays (user_id, day, guesses, results, done, won)
SELECT id, mumla.today(), '["solen"]', '[]', true, true FROM scorers;
INSERT INTO mumla_eng.plays (user_id, day, done, won) SELECT id, mumla_eng.today(), true, true FROM scorers;
INSERT INTO capitals.registered_scores VALUES ('90000000-0000-4000-8000-000000000001', 1, 4),
  ('90000000-0000-4000-8000-000000000002', 1, 4);
INSERT INTO football_playoffs.editions (id, sport, maximum) SELECT sport, sport, 1 FROM unnest(ARRAY['football','hockey','basketball']) sport;
INSERT INTO football_playoffs.bests SELECT scorers.id, e.id, 1 FROM scorers CROSS JOIN football_playoffs.editions e;
INSERT INTO countries_private.completed (user_id, country_id) SELECT id, 'X' FROM scorers;
INSERT INTO countries_private.progress SELECT id, 5 FROM scorers;
INSERT INTO stadiums_private.completed (user_id, club_id) SELECT id, 'K' FROM scorers;
INSERT INTO stadiums_private.progress SELECT id, 5 FROM scorers;
INSERT INTO vocabulary_private.completed SELECT id, game, 'W' FROM scorers CROSS JOIN unnest(ARRAY['what','va']) game;

SET LOCAL ROLE anon;
DO $$
DECLARE
  target text := md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000001');
  card jsonb := public.disco_public_player_card(target);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(public.disco_overall_leaderboard(10)->'entries') e
    WHERE e->>'profile_id' = target AND e->>'pos' = card->>'overall_rank'
      AND (e->>'score')::int = (SELECT sum((g->>'completed')::int) FROM jsonb_array_elements(card->'games') g)
  ) OR jsonb_array_length(card->'games') IS DISTINCT FROM 26
    OR (SELECT count(*) FROM jsonb_array_elements(card->'games') g WHERE (g->>'completed')::int = 1) <> 26
    OR card->>'overall_rank' IS DISTINCT FROM '1'
    OR card->>'mumla_swe_streak' IS DISTINCT FROM '1'
    OR card->'viewer' IS DISTINCT FROM '{"state":"signed_out"}'
    OR (SELECT count(*) FROM jsonb_array_elements(card->'games') g WHERE g->>'rank' = '1') <> 8
    OR (SELECT g->>'best_streak' FROM jsonb_array_elements(card->'games') g WHERE g->>'game_id' = 'flag') IS DISTINCT FROM '6'
    OR (SELECT g->>'best_streak' FROM jsonb_array_elements(card->'games') g WHERE g->>'game_id' = 'what') IS NOT NULL
    OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(card) k) IS DISTINCT FROM
      ARRAY['country_code','games','mumla_swe_streak','overall_rank','profile_id','username','viewer']
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(card->'games') g
      WHERE (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(g) k) IS DISTINCT FROM ARRAY['best_streak','completed','game_id','rank'])
    OR has_table_privilege('anon','public.profiles','SELECT')
    OR public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000004')) IS NOT NULL
    OR public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000005')) IS NOT NULL
    OR public.disco_public_player_card('invalid') IS NOT NULL THEN
    RAISE EXCEPTION 'Anonymous card, scoring, rank or privacy regression: %', card;
  END IF;
  card := public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000003'));
  IF card IS NULL OR card->>'overall_rank' IS NOT NULL
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(card->'games') g WHERE g->>'completed' <> '0') THEN
    RAISE EXCEPTION 'Zero-score card is incorrect';
  END IF;
END $$;
RESET ROLE;

-- A rank beyond the public result cap must still be correct.
INSERT INTO auth.users (id, is_anonymous)
SELECT ('90000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, false FROM generate_series(100, 204) n;
INSERT INTO public.profiles (user_id, username)
SELECT id, 'Rank fixture' FROM auth.users WHERE id BETWEEN
  '90000000-0000-4000-8000-000000000100'::uuid AND '90000000-0000-4000-8000-000000000204'::uuid;
INSERT INTO capitals.registered_scores
SELECT user_id, 2, 1 FROM public.profiles WHERE username = 'Rank fixture';
SET LOCAL ROLE anon;
DO $$
BEGIN
  IF (SELECT g->>'rank' FROM jsonb_array_elements(public.disco_public_player_card(
    md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000001'))->'games') g
    WHERE g->>'game_id' = 'capitals') IS DISTINCT FROM '106' THEN
    RAISE EXCEPTION 'Global game rank was capped';
  END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  target text := md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000001');
  viewer jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
  IF public.disco_public_player_card(target)->'viewer' IS DISTINCT FROM '{"state":"self"}' THEN
    RAISE EXCEPTION 'Self comparison not suppressed';
  END IF;
  PERFORM set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
  viewer := public.disco_public_player_card(target)->'viewer';
  IF viewer->>'state' IS DISTINCT FROM 'ready'
    OR (SELECT count(*) FROM jsonb_array_elements(viewer->'games') g WHERE g->>'completed' = '1') <> 26
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(viewer->'games') g
       WHERE (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(g) k) IS DISTINCT FROM ARRAY['completed','game_id']) THEN
    RAISE EXCEPTION 'Authenticated comparison failed: %',viewer;
  END IF;
  PERFORM set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000003',true);
  IF (SELECT count(*) FROM jsonb_array_elements(public.disco_public_player_card(target)->'viewer'->'games') g
      WHERE g->>'completed' = '0') <> 26 THEN
    RAISE EXCEPTION 'Verified comparison zeroes missing';
  END IF;
  PERFORM set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000004',true);
  IF public.disco_public_player_card(target)->'viewer' IS DISTINCT FROM '{"state":"signed_out"}' THEN
    RAISE EXCEPTION 'Guest comparison leaked scores';
  END IF;
END $$;
RESET ROLE;

SELECT 'PASS: All 26 scoring sources, tied ranks, current Swedish streak, zeroes, comparison and public fields' AS result;
ROLLBACK;
