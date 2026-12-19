BEGIN;

SET LOCAL search_path = pg_catalog;

DO $guard$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
      ('football_playoffs.sport_get_leaderboard(text,integer)', '172dc55c91b28cb22228b2c6844adb5a'),
      ('mumla.stats(uuid)', '6bb5c011582afe019d6f2b4230c38969'),
      ('mumla_eng.stats(uuid)', 'ddaf0075b329f28f4a17d654c3d455fa'),
      ('public.ap_get_leaderboard(text,integer)', '910c50b80870dede225cab973c81ba8c'),
      ('public.ar_get_leaderboard(integer)', '11038e79f8f0b9220c620c246aada9c5'),
      ('public.bp_get_leaderboard(integer)', 'd8384a73e04de368a8a2b618ee71ec63'),
      ('public.bpo_get_leaderboard(integer)', 'e46ef7c94852b11d68626549769936e6'),
      ('public.capitals_get_leaderboard(integer)', '21a676bae8716bf2c84f21c5383911ba'),
      ('public.countries_get_leaderboard(integer)', 'b3b9f87ee17b1ed8e1ce512fafd5c960'),
      ('public.disco_overall_leaderboard(integer)', 'bb0409310f827683069f84da2c39139f'),
      ('public.disco_public_player(text)', '61d29998cfd097ae5d21530c5d2a5840'),
      ('public.el_get_leaderboard(integer)', '8f95bc8188ada16a9d672ae58f6cee68'),
      ('public.f1_get_leaderboard(integer)', '34bc4d7984759b359c33faaf6a648e48'),
      ('public.fk_get_leaderboard(integer)', '4462e4827c05a81f9cbbbe207eaf2724'),
      ('public.fpo_get_leaderboard(integer)', '823115b022aa051b24847266669add13'),
      ('public.get_flag_leaderboard(text,integer,text)', 'b8e7808f47f11a34ff8de7c908a23819'),
      ('public.get_leaderboard(text,text,integer)', 'abeccde0bb38834bb2036ec5c6f991f5'),
      ('public.gw_get_leaderboard(integer)', 'bce64896ec0c1493e6c4186c16ede91d'),
      ('public.hpo_get_leaderboard(integer)', '02380dd2f04a28d60b4c904d4ebe8385'),
      ('public.mumla_eng_get_leaderboard(integer)', '8afa1d8a8c58b05ef6f52f3e8145005c'),
      ('public.mumla_get_leaderboard(integer)', '2e7292d1423e23b45657138c8ff7770f'),
      ('public.mv_get_leaderboard(integer)', 'd96cb70c7f7d4290899c89a9a06e15ff'),
      ('public.stadiums_get_leaderboard(integer)', 'fbe1af1905e30b694808aff0f2d1278e'),
      ('public.tc_get_leaderboard(text,integer)', '8682fa8b2d2f4e13dbcd6103924cc199'),
      ('public.ue_get_leaderboard(integer)', 'c45a566f221e73ceddbaab85facae07e'),
      ('public.us_state_get_leaderboard(integer)', '07ff6c37f4443e3a0f0fd0f60c8b6887'),
      ('public.vocab_get_leaderboard(text,integer)', '3cf66a7cf4d29283598c5b7bc1a9a999'),
      ('gw_private.require_player()', '7cf295de120a7f68f8dbad293e4d59f3')
  ) AS expected(signature, checksum)
  LOOP
    IF md5(btrim(pg_get_functiondef(to_regprocedure(item.signature)), E' \t\n\r')) IS DISTINCT FROM item.checksum THEN
      RAISE EXCEPTION 'Installed function differs from reviewed definition: %', item.signature;
    END IF;
  END LOOP;
  FOR item IN SELECT * FROM (VALUES
      ('football_playoffs.registered_scores', 'c68ab71df2b2cf011dc748f30962c500'),
      ('football_playoffs.sport_scores', 'b6e7e024053a82ca172f35beb4e93b4f'),
      ('mumla.combined_plays', '744b5466b0049b2ebad8208e1ad15af4'),
      ('mumla.daily_plays', '7730bd17afa7562f60cc4630a166fa22')
  ) AS expected(relation, checksum)
  LOOP
    IF md5(btrim(pg_get_viewdef(to_regclass(item.relation), true), E' \t\n\r')) IS DISTINCT FROM item.checksum THEN
      RAISE EXCEPTION 'Installed view differs from reviewed definition: %', item.relation;
    END IF;
  END LOOP;
END
$guard$;

-- This is additive. Keep the existing API and its callers (including completion stars).
CREATE FUNCTION public.disco_public_player_card(p_profile_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  target_id uuid;
  target_name text;
  target_country text;
  viewer_id uuid := auth.uid();
  viewer_state text := 'signed_out';
  published_games jsonb;
  swe_streak bigint;
BEGIN
  IF p_profile_id IS NULL OR p_profile_id !~ '^[0-9a-f]{32}$' THEN
    RETURN NULL;
  END IF;

  SELECT p.user_id, coalesce(nullif(btrim(p.username), ''), 'Player'), p.country_code
    INTO target_id, target_name, target_country
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.user_id AND u.is_anonymous IS FALSE
  WHERE pg_catalog.md5('disco-public-profile-v1:' || p.user_id::text) = p_profile_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF viewer_id = target_id THEN
    viewer_state := 'self';
  ELSIF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = viewer_id AND u.is_anonymous IS FALSE) THEN
    viewer_state := CASE WHEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = viewer_id)
      THEN 'ready' ELSE 'unavailable' END;
  END IF;

  -- Reuse the published best-streak fields. Missing rows remain unavailable.
  published_games := public.disco_public_player(p_profile_id)->'games';
  IF published_games IS NULL THEN RETURN NULL; END IF;
  SELECT (mumla.stats(target_id)->>'streak')::bigint INTO swe_streak
  WHERE EXISTS (SELECT 1 FROM mumla.public_profiles p WHERE p.user_id = target_id);

  RETURN (
    WITH eligible AS MATERIALIZED (
      SELECT p.user_id FROM public.profiles p
      JOIN auth.users u ON u.id = p.user_id AND u.is_anonymous IS FALSE
    ), game_catalog(game_id) AS (
      VALUES ('career'), ('flag'), ('airport'), ('war'), ('elections'), ('f1'),
        ('us-states'), ('elements'), ('mlb-ballparks'), ('movie'), ('artist'), ('football-kits'),
        ('nhl-team-colors'), ('nba-team-colors'), ('nfl-team-colors'), ('mlb-team-colors'),
        ('mumla'), ('mumla-eng'), ('capitals'), ('football-play-offs'), ('hockey-play-offs'),
        ('basketball-play-offs'), ('countries'), ('football-stadiums'), ('what'), ('va')
    ), scores(user_id, game_id, points) AS MATERIALIZED (
      -- Match disco_overall_leaderboard's scoring sources. Split each multi-game table by its game key.
      SELECT c.user_id, 'career', count(DISTINCT c.player_id) FROM public.completed_players c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'flag', count(DISTINCT c.flag_id) FROM public.flag_completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'airport', count(DISTINCT c.airport_id) FROM public.ap_completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'war', count(*) FROM gw_private.progress c WHERE c.solved GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'elections', count(*) FROM ue_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'f1', count(*) FROM f1_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'us-states', count(*) FROM us_state_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'elements', count(*) FROM el_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'mlb-ballparks', count(*) FROM bp_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'movie', count(*) FROM disco_movie.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'artist', count(*) FROM disco_artist.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'football-kits', count(*) FROM disco_kits.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, lower(c.league) || '-team-colors', count(*) FROM tc_private.completed c
        WHERE c.league IN ('NHL', 'NBA', 'NFL', 'MLB') GROUP BY c.user_id, c.league
      UNION ALL SELECT m.user_id, 'mumla', count(*)
        FROM mumla.combined_plays m JOIN mumla.public_profiles p USING (user_id)
        JOIN eligible e USING (user_id) WHERE m.done AND m.won GROUP BY m.user_id
      UNION ALL SELECT g.user_id, 'mumla-eng', count(*) FROM mumla_eng.plays g WHERE g.won GROUP BY g.user_id
      UNION ALL SELECT c.user_id, 'capitals', c.completed FROM capitals.registered_scores c
      -- registered_scores is a guarded football-only view over sport_scores.
      UNION ALL SELECT s.user_id, s.sport || '-play-offs', s.score FROM football_playoffs.sport_scores s
        WHERE s.sport IN ('football', 'hockey', 'basketball')
      UNION ALL SELECT c.user_id, 'countries', count(*) FROM countries_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'football-stadiums', count(*) FROM stadiums_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.player, c.game, count(*) FROM vocabulary_private.completed c
        WHERE c.game IN ('what', 'va') GROUP BY c.player, c.game
    ), totals AS (
      SELECT s.user_id, sum(s.points) AS points
      FROM scores s JOIN eligible e USING (user_id)
      GROUP BY s.user_id HAVING sum(s.points) > 0
    ), overall AS (
      SELECT 1 + (SELECT count(*) FROM totals other WHERE other.points > mine.points) AS position
      FROM totals mine WHERE mine.user_id = target_id
    ), scored_games AS (
      SELECT game_id FROM scores WHERE user_id = target_id AND points > 0
    ), scoped_scores(user_id, game_id, points) AS (
      -- Global (unfiltered) Leaderboards for these three games count catalog joins, unlike Overall.
      SELECT c.user_id, 'career', count(*)::int
      FROM public.completed_players c JOIN public.players item ON item.id = c.player_id
      WHERE EXISTS (SELECT 1 FROM scored_games g WHERE g.game_id = 'career')
      GROUP BY c.user_id
      UNION ALL
      SELECT c.user_id, 'flag', count(*)::int
      FROM public.flag_completed c JOIN public.flag_countries item ON item.id = c.flag_id
      WHERE EXISTS (SELECT 1 FROM scored_games g WHERE g.game_id = 'flag')
      GROUP BY c.user_id
      UNION ALL
      SELECT c.user_id, 'airport', count(*)::int
      FROM public.ap_completed c JOIN public.ap_airports item ON item.id = c.airport_id
      WHERE EXISTS (SELECT 1 FROM scored_games g WHERE g.game_id = 'airport')
      GROUP BY c.user_id
    ), streak_progress(user_id, game_id, best_streak) AS (
      SELECT p.user_id, 'f1', p.best_streak FROM f1_private.progress p
      UNION ALL SELECT p.user_id, 'elements', p.best_streak FROM el_private.progress p
      UNION ALL SELECT p.user_id, 'elections', p.best_streak FROM ue_private.progress p
      UNION ALL SELECT p.user_id, 'us-states', p.best_streak FROM us_state_private.progress p
      UNION ALL SELECT p.user_id, 'mlb-ballparks', p.best_streak FROM bp_private.progress p
      UNION ALL SELECT p.user_id, lower(p.league) || '-team-colors', p.best_streak
        FROM tc_private.progress p WHERE p.league IN ('NHL', 'NBA', 'NFL', 'MLB')
    ), leaderboard_keys(user_id, game_id, points, streak, profile_order, user_order) AS MATERIALIZED (
      -- Career and Airport: ROW_NUMBER uses profiles.id. Flag: RANK uses longest streak;
      -- its last_at ordering only chooses entries within the published limit.
      SELECT s.user_id, s.game_id, s.points,
        CASE WHEN s.game_id = 'flag' THEN coalesce(f.longest_streak, 0) ELSE 0 END,
        CASE WHEN s.game_id <> 'flag' THEN p.id END, NULL::uuid
      FROM scoped_scores s JOIN auth.users u ON u.id = s.user_id AND NOT coalesce(u.is_anonymous, false)
      LEFT JOIN public.profiles p USING (user_id)
      LEFT JOIN public.flag_player_stats f ON s.game_id = 'flag' AND f.user_id = s.user_id
      WHERE s.game_id = 'flag' OR p.user_id IS NOT NULL

      UNION ALL
      -- ROW_NUMBER: score DESC, best_streak DESC, user_id ASC. Progress rows are mandatory.
      SELECT s.user_id, s.game_id, s.points::int, coalesce(g.best_streak, 0), NULL::bigint, s.user_id
      FROM scores s JOIN scored_games sg USING (game_id)
      JOIN public.profiles p USING (user_id)
      JOIN auth.users u ON u.id = s.user_id AND NOT coalesce(u.is_anonymous, false)
      JOIN streak_progress g ON g.user_id = s.user_id AND g.game_id = s.game_id

      UNION ALL
      -- All remaining boards use score-only RANK. The order of tied entries in their
      -- limited responses does not change pos. Preserve each board's row eligibility.
      SELECT s.user_id, s.game_id, s.points, 0, NULL::bigint, NULL::uuid
      FROM scores s JOIN scored_games sg USING (game_id)
      JOIN public.profiles p USING (user_id)
      LEFT JOIN eligible e USING (user_id)
      WHERE s.game_id IN ('capitals', 'football-play-offs', 'hockey-play-offs', 'basketball-play-offs')
        OR (e.user_id IS NOT NULL AND (
          s.game_id IN ('artist', 'movie', 'football-kits', 'what', 'va', 'mumla-eng')
          OR (s.game_id = 'mumla' AND s.points::int > 0)
          OR (s.game_id = 'war' AND nullif(btrim(p.username), '') IS NOT NULL)
          OR (s.game_id = 'countries' AND EXISTS (
            SELECT 1 FROM countries_private.progress g WHERE g.user_id = s.user_id))
          OR (s.game_id = 'football-stadiums' AND EXISTS (
            SELECT 1 FROM stadiums_private.progress g WHERE g.user_id = s.user_id))
        ))
    ), game_ranks AS (
      -- Counting preceding rows gives the same RANK/ROW_NUMBER before LIMIT without
      -- sorting every account. Equal keys share a rank unless a board uses a tie-breaker.
      SELECT mine.game_id, 1 + count(other.user_id) AS position
      FROM leaderboard_keys mine
      LEFT JOIN leaderboard_keys other ON other.game_id = mine.game_id AND (
        (other.points, other.streak) > (mine.points, mine.streak)
        OR ((other.points, other.streak) = (mine.points, mine.streak) AND (
          other.profile_order < mine.profile_order OR other.user_order < mine.user_order
        ))
      )
      WHERE mine.user_id = target_id
      GROUP BY mine.game_id
    ), game_details AS (
      SELECT g.game_id, coalesce(s.points, 0) AS completed,
        CASE WHEN g.game_id NOT IN ('football-play-offs', 'hockey-play-offs', 'basketball-play-offs', 'what', 'va')
          THEN nullif(b.best_streak, 0) END AS best_streak,
        CASE WHEN s.points > 0 THEN r.position END AS rank
      FROM game_catalog g
      LEFT JOIN scores s ON s.game_id = g.game_id AND s.user_id = target_id
      LEFT JOIN game_ranks r ON r.game_id = g.game_id
      LEFT JOIN jsonb_to_recordset(coalesce(published_games, '[]'::jsonb)) b(game_id text, best_streak bigint)
        ON b.game_id = g.game_id
    )
    SELECT jsonb_build_object(
      'profile_id', p_profile_id, 'username', target_name, 'country_code', target_country,
      'overall_rank', (SELECT position FROM overall),
      'mumla_swe_streak', swe_streak,
      'games', (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.game_id) FROM game_details d),
      'viewer', jsonb_build_object('state', viewer_state) ||
        CASE WHEN viewer_state = 'ready' THEN jsonb_build_object('games', (
          SELECT jsonb_agg(jsonb_build_object('game_id', g.game_id, 'completed', coalesce(s.points, 0)) ORDER BY g.game_id)
          FROM game_catalog g LEFT JOIN scores s ON s.game_id = g.game_id AND s.user_id = viewer_id
        )) ELSE '{}'::jsonb END
    )
  );
END
$function$;

REVOKE ALL ON FUNCTION public.disco_public_player_card(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disco_public_player_card(text) TO anon, authenticated;

COMMIT;
