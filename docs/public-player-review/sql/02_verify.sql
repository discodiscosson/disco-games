BEGIN READ ONLY;

SELECT has_function_privilege('anon', 'public.disco_public_player_card(text)', 'EXECUTE') AS anonymous_card_read,
       has_function_privilege('authenticated', 'public.disco_public_player_card(text)', 'EXECUTE') AS authenticated_card_read,
       NOT EXISTS (
         SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
         WHERE p.oid = 'public.disco_public_player_card(text)'::regprocedure AND a.grantee = 0
       ) AS no_default_public_grant,
       public.disco_public_player_card('invalid') IS NULL AS invalid_id_rejected;

-- Sample existing opaque IDs from the public Overall response. Returns aggregate checks only.
WITH top_players AS (
  SELECT value FROM jsonb_array_elements(public.disco_overall_leaderboard(10)->'entries')
), cards AS (
  SELECT value AS entry, public.disco_public_player_card(value->>'profile_id') AS card FROM top_players
)
SELECT count(*) AS sampled_cards,
       coalesce(bool_and(card IS NOT NULL AND card->>'overall_rank' = entry->>'pos'), true) AS ranks_agree,
       coalesce(bool_and(jsonb_array_length(card->'games') = 26), true) AS all_games_present,
       coalesce(bool_and((SELECT sum((g->>'completed')::bigint)
         FROM jsonb_array_elements(card->'games') g) = (entry->>'score')::bigint), true) AS points_agree,
       coalesce(bool_and((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(card) k) =
         ARRAY['country_code','games','mumla_swe_streak','overall_rank','profile_id','username','viewer']
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(card->'games') g
           WHERE (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(g) k) IS DISTINCT FROM
             ARRAY['best_streak','completed','game_id','rank'])), true) AS public_fields_only
FROM cards;


-- Run each existing board as the sampled account within this read-only transaction.
-- Its "me" entry gives the authoritative rank even outside the entries limit.
-- Only aggregate counts and game IDs leave this block.
DO $verify$
DECLARE
  player record;
  game text;
  card jsonb;
  board jsonb;
  expected bigint;
  actual bigint;
  checked jsonb := '{}'::jsonb;
  ranked jsonb := '{}'::jsonb;
  gated jsonb := '{}'::jsonb;
  sample_count int := 0;
  games constant text[] := ARRAY[
    'career','flag','airport','war','elections','f1','us-states','elements','mlb-ballparks','movie','artist','football-kits',
    'nhl-team-colors','nba-team-colors','nfl-team-colors','mlb-team-colors','mumla','mumla-eng','capitals',
    'football-play-offs','hockey-play-offs','basketball-play-offs','countries','football-stadiums','what','va'];
BEGIN
  FOR player IN
    SELECT p.user_id, entry->>'profile_id' AS profile_id
    FROM jsonb_array_elements(public.disco_overall_leaderboard(10)->'entries') entry
    JOIN public.profiles p ON pg_catalog.md5('disco-public-profile-v1:' || p.user_id::text) = entry->>'profile_id'
  LOOP
    sample_count := sample_count + 1;
    PERFORM set_config('request.jwt.claim.sub', player.user_id::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', player.user_id, 'role', 'authenticated')::text, true);
    card := public.disco_public_player_card(player.profile_id);
    IF card IS NULL OR card->'viewer' IS DISTINCT FROM '{"state":"self"}'::jsonb THEN
      RAISE EXCEPTION 'Missing sampled card or self-comparison guard failed';
    END IF;
    FOREACH game IN ARRAY games LOOP
      BEGIN
        board := CASE game
          WHEN 'career' THEN public.get_leaderboard(NULL, NULL, 1)
          WHEN 'flag' THEN public.get_flag_leaderboard(NULL, 1, NULL)
          WHEN 'airport' THEN public.ap_get_leaderboard(NULL, 1)
          WHEN 'war' THEN public.gw_get_leaderboard(1)
          WHEN 'elections' THEN public.ue_get_leaderboard(1)
          WHEN 'f1' THEN public.f1_get_leaderboard(1)
          WHEN 'us-states' THEN public.us_state_get_leaderboard(1)
          WHEN 'elements' THEN public.el_get_leaderboard(1)
          WHEN 'mlb-ballparks' THEN public.bp_get_leaderboard(1)
          WHEN 'movie' THEN public.mv_get_leaderboard(1)
          WHEN 'artist' THEN public.ar_get_leaderboard(1)
          WHEN 'football-kits' THEN public.fk_get_leaderboard(1)
          WHEN 'nhl-team-colors' THEN public.tc_get_leaderboard('NHL', 1)
          WHEN 'nba-team-colors' THEN public.tc_get_leaderboard('NBA', 1)
          WHEN 'nfl-team-colors' THEN public.tc_get_leaderboard('NFL', 1)
          WHEN 'mlb-team-colors' THEN public.tc_get_leaderboard('MLB', 1)
          WHEN 'mumla' THEN public.mumla_get_leaderboard(1)
          WHEN 'mumla-eng' THEN public.mumla_eng_get_leaderboard(1)
          WHEN 'capitals' THEN public.capitals_get_leaderboard(1)
          WHEN 'football-play-offs' THEN public.fpo_get_leaderboard(1)
          WHEN 'hockey-play-offs' THEN public.hpo_get_leaderboard(1)
          WHEN 'basketball-play-offs' THEN public.bpo_get_leaderboard(1)
          WHEN 'countries' THEN public.countries_get_leaderboard(1)
          WHEN 'football-stadiums' THEN public.stadiums_get_leaderboard(1)
          WHEN 'what' THEN public.vocab_get_leaderboard('what', 1)
          WHEN 'va' THEN public.vocab_get_leaderboard('va', 1)
        END;
      EXCEPTION WHEN insufficient_privilege THEN
        gated := gated || jsonb_build_object(game, coalesce((gated->>game)::int, 0) + 1);
        CONTINUE;
      END;
      IF board IS NULL OR NOT board ? 'me' THEN
        RAISE EXCEPTION 'No authoritative me result for %', game;
      END IF;
      expected := (board->'me'->>'pos')::bigint;
      SELECT (row->>'rank')::bigint INTO actual
      FROM jsonb_array_elements(card->'games') row WHERE row->>'game_id' = game;
      IF expected IS DISTINCT FROM actual THEN
        RAISE EXCEPTION '% rank mismatch in sample %, expected %, got %', game, sample_count, expected, actual;
      END IF;
      checked := checked || jsonb_build_object(game, coalesce((checked->>game)::int, 0) + 1);
      IF expected IS NOT NULL THEN
        ranked := ranked || jsonb_build_object(game, coalesce((ranked->>game)::int, 0) + 1);
      END IF;
    END LOOP;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  RAISE NOTICE 'Sampled cards: %; comparisons by game: %; non-null ranks by game: %; gated comparisons: %',
    sample_count, checked, ranked, gated;
END
$verify$;

ROLLBACK;
