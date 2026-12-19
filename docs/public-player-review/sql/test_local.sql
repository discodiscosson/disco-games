-- Run once in a disposable database initialized with the reviewed fixtures and CSV 98 functions.
DO $guard$
BEGIN
  IF current_database() <> 'disco_public_card_test' THEN
    RAISE EXCEPTION 'This fixture is only for the disposable disco_public_card_test database';
  END IF;
END
$guard$;
BEGIN;

CREATE TABLE public.players (id text PRIMARY KEY, league_id text, club_id text);
CREATE TABLE public.flag_countries (id uuid PRIMARY KEY, continent text, subcategory text);
CREATE TABLE public.ap_airports (id text PRIMARY KEY, continent text);
CREATE TABLE gw_private.settings (singleton boolean, play_enabled boolean, test_user_id uuid);
INSERT INTO gw_private.settings VALUES (true, true, NULL);
ALTER TABLE mumla.public_profiles ADD COLUMN public_id uuid DEFAULT gen_random_uuid();

CREATE TABLE ue_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE f1_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE us_state_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE el_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE bp_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE tc_private.progress (user_id uuid, league text, best_streak int, PRIMARY KEY (user_id, league));
CREATE TABLE countries_private.progress (user_id uuid PRIMARY KEY, best_streak int);
CREATE TABLE stadiums_private.progress (user_id uuid PRIMARY KEY, best_streak int);

CREATE TEMP TABLE fixture_players AS
SELECT n, ('90000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid AS id FROM generate_series(1, 9) n;
INSERT INTO auth.users (id, is_anonymous) SELECT id, n = 4 FROM fixture_players WHERE n <> 5;
INSERT INTO public.profiles (user_id, username, country_code) SELECT id, CASE WHEN n = 9 THEN '' ELSE 'Fixture ' || n END, 'SE'
FROM fixture_players WHERE n <> 8 ORDER BY CASE WHEN n = 2 THEN 0 ELSE n END;
CREATE TEMP VIEW scorers AS SELECT id, n FROM fixture_players WHERE n IN (1, 2, 4, 6);

INSERT INTO public.players VALUES ('K','L','C');
INSERT INTO public.flag_countries SELECT id, 'Europe', NULL FROM scorers UNION ALL
  SELECT id, 'Europe', NULL FROM fixture_players WHERE n = 8;
INSERT INTO public.ap_airports VALUES ('A','Europe');
INSERT INTO public.completed_players (user_id, player_id) SELECT id, 'K' FROM scorers;
INSERT INTO public.flag_completed (user_id, flag_id) SELECT id, id FROM scorers;
INSERT INTO public.flag_player_stats (user_id, longest_streak)
SELECT id, CASE n WHEN 2 THEN 7 WHEN 8 THEN 10 ELSE 6 END FROM fixture_players WHERE n IN (1,2,4,6,8);
INSERT INTO public.ap_completed (user_id, airport_id) SELECT id, 'A' FROM scorers;
INSERT INTO gw_private.progress (user_id, war_id, solved) SELECT id, id, true FROM scorers;
INSERT INTO gw_private.progress (user_id, war_id, solved)
SELECT id, gen_random_uuid(), true FROM fixture_players CROSS JOIN generate_series(1,2) WHERE n = 9;
INSERT INTO public.flag_completed (user_id, flag_id) SELECT id,id FROM fixture_players WHERE n = 8;

-- These completion rows count for Overall but are outside the three Leaderboard catalogs.
INSERT INTO public.completed_players (user_id, player_id) SELECT id, 'orphan' FROM fixture_players WHERE n = 2;
INSERT INTO public.ap_completed (user_id, airport_id) SELECT id, 'orphan' FROM fixture_players WHERE n = 2;
INSERT INTO public.flag_completed (user_id, flag_id)
SELECT id, '90000000-0000-4000-8000-000000000250'::uuid FROM fixture_players WHERE n = 2;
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
SELECT id, mumla.today() - CASE WHEN n = 2 THEN 7 ELSE 0 END, '["solen"]', '[]', true, true FROM scorers;
INSERT INTO mumla_eng.plays (user_id, day, done, won) SELECT id, mumla_eng.today(), true, true FROM scorers;
INSERT INTO capitals.players (user_id, longest_streak) SELECT id, 4 FROM scorers;
INSERT INTO capitals.completed (user_id, iso2) SELECT id, 'AA' FROM scorers;
INSERT INTO football_playoffs.editions (id, sport, maximum) SELECT sport, sport, 1 FROM unnest(ARRAY['football','hockey','basketball']) sport;
INSERT INTO football_playoffs.bests SELECT scorers.id, e.id, 1 FROM scorers CROSS JOIN football_playoffs.editions e;
INSERT INTO countries_private.completed (user_id, country_id) SELECT id, 'X' FROM scorers;
INSERT INTO countries_private.progress SELECT id, 5 FROM scorers;
INSERT INTO stadiums_private.completed (user_id, club_id) SELECT id, 'K' FROM scorers;
INSERT INTO stadiums_private.progress SELECT id, 5 FROM scorers;
INSERT INTO vocabulary_private.completed SELECT id, game, 'W' FROM scorers CROSS JOIN unnest(ARRAY['what','va']) game;

INSERT INTO ue_private.progress SELECT id, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers;
INSERT INTO f1_private.progress SELECT id, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers;
INSERT INTO us_state_private.progress SELECT id, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers;
INSERT INTO el_private.progress SELECT id, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers;
INSERT INTO bp_private.progress SELECT id, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers;
INSERT INTO tc_private.progress
SELECT id, league, CASE WHEN n = 2 THEN 8 ELSE 4 END FROM scorers CROSS JOIN unnest(ARRAY['NHL','NBA','NFL','MLB']) league;

-- This player has scores but lacks the required board progress rows.
INSERT INTO ue_private.completed SELECT id,id FROM fixture_players WHERE n = 7;
INSERT INTO f1_private.completed SELECT id,id FROM fixture_players WHERE n = 7;
INSERT INTO us_state_private.completed SELECT id,id FROM fixture_players WHERE n = 7;
INSERT INTO el_private.completed SELECT id,1 FROM fixture_players WHERE n = 7;
INSERT INTO bp_private.completed SELECT id,id FROM fixture_players WHERE n = 7;
INSERT INTO tc_private.completed SELECT id,league,'T' FROM fixture_players CROSS JOIN unnest(ARRAY['NHL','NBA','NFL','MLB']) league WHERE n = 7;
INSERT INTO countries_private.completed SELECT id,'X' FROM fixture_players WHERE n = 7;
INSERT INTO stadiums_private.completed SELECT id,'K' FROM fixture_players WHERE n = 7;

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
    OR card->>'overall_rank' IS DISTINCT FROM '2'
    OR card->>'mumla_swe_streak' IS DISTINCT FROM '1'
    OR card->'viewer' IS DISTINCT FROM '{"state":"signed_out"}'
    OR (SELECT count(*) FROM jsonb_array_elements(card->'games') g WHERE g->>'rank' = '1') <> 14
    OR (SELECT g->>'rank' FROM jsonb_array_elements(card->'games') g WHERE g->>'game_id' = 'flag') IS DISTINCT FROM '3'
    OR (SELECT g->>'rank' FROM jsonb_array_elements(card->'games') g WHERE g->>'game_id' = 'career') IS DISTINCT FROM '2'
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
  IF public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000003')) IS NOT NULL THEN
    RAISE EXCEPTION 'Zero-score card is not private';
  END IF;
  card := public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000007'));
  IF card IS NULL OR (SELECT count(*) FROM jsonb_array_elements(card->'games') g
    WHERE g->>'completed' = '1' AND g->>'rank' IS NULL) <> 11 THEN
    RAISE EXCEPTION 'Missing progress exclusion failed';
  END IF;
  card := public.disco_public_player_card(md5('disco-public-profile-v1:90000000-0000-4000-8000-000000000009'));
  IF card IS NULL OR (SELECT g->>'rank' FROM jsonb_array_elements(card->'games') g WHERE g->>'game_id' = 'war') IS NOT NULL THEN
    RAISE EXCEPTION 'Guess the War name requirement failed';
  END IF;
END $$;
RESET ROLE;

-- A rank beyond the public result cap must still be correct.
INSERT INTO auth.users (id, is_anonymous)
SELECT ('90000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, false FROM generate_series(100, 204) n;
INSERT INTO public.profiles (user_id, username)
SELECT id, 'Rank fixture' FROM auth.users WHERE id BETWEEN
  '90000000-0000-4000-8000-000000000100'::uuid AND '90000000-0000-4000-8000-000000000204'::uuid;
INSERT INTO capitals.players (user_id, longest_streak)
SELECT user_id, 1 FROM public.profiles WHERE username = 'Rank fixture';
INSERT INTO capitals.completed (user_id, iso2)
SELECT user_id, country FROM public.profiles CROSS JOIN unnest(ARRAY['AA','BB']) country WHERE username = 'Rank fixture';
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
    OR (SELECT count(*) FROM jsonb_array_elements(viewer->'games') g WHERE g->>'completed' = '1') <> 23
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
COMMIT;

-- The real exported leaderboard definitions are installed by the private fixture setup.
\ir 02_verify.sql
