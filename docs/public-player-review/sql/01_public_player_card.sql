BEGIN;

DO $guard$
BEGIN
  IF md5(btrim(pg_get_functiondef(to_regprocedure('public.disco_overall_leaderboard(integer)')), E' \t\n\r'))
       IS DISTINCT FROM 'bb0409310f827683069f84da2c39139f'
    OR md5(btrim(pg_get_functiondef(to_regprocedure('public.disco_public_player(text)')), E' \t\n\r'))
       IS DISTINCT FROM '61d29998cfd097ae5d21530c5d2a5840' THEN
    RAISE EXCEPTION 'Installed Overall or public profile definition differs from the reviewed scoring contract';
  END IF;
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
      UNION ALL SELECT e.user_id, 'mumla', (mumla.stats(e.user_id)->>'wins')::bigint
        FROM eligible e WHERE EXISTS (SELECT 1 FROM mumla.public_profiles p WHERE p.user_id = e.user_id)
      UNION ALL SELECT g.user_id, 'mumla-eng', count(*) FROM mumla_eng.plays g WHERE g.won GROUP BY g.user_id
      UNION ALL SELECT c.user_id, 'capitals', c.completed FROM capitals.registered_scores c
      UNION ALL SELECT s.user_id, 'football-play-offs', s.score FROM football_playoffs.registered_scores s
      UNION ALL SELECT s.user_id, s.sport || '-play-offs', s.score FROM football_playoffs.sport_scores s
        WHERE s.sport IN ('hockey', 'basketball')
      UNION ALL SELECT c.user_id, 'countries', count(*) FROM countries_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.user_id, 'football-stadiums', count(*) FROM stadiums_private.completed c GROUP BY c.user_id
      UNION ALL SELECT c.player, c.game, count(*) FROM vocabulary_private.completed c
        WHERE c.game IN ('what', 'va') GROUP BY c.player, c.game
    ), overall AS (
      SELECT s.user_id, rank() OVER (ORDER BY sum(s.points) DESC) AS position
      FROM scores s JOIN eligible e USING (user_id)
      GROUP BY s.user_id HAVING sum(s.points) > 0
    ), game_ranks AS (
      SELECT s.user_id, s.game_id, rank() OVER (PARTITION BY s.game_id ORDER BY s.points DESC) AS position
      FROM scores s JOIN public.profiles p USING (user_id)
      WHERE s.game_id IN ('capitals', 'football-play-offs', 'hockey-play-offs', 'basketball-play-offs')
        OR (s.game_id IN ('what', 'va') AND EXISTS (SELECT 1 FROM eligible e WHERE e.user_id = s.user_id))
        OR (s.game_id = 'countries' AND EXISTS (SELECT 1 FROM eligible e WHERE e.user_id = s.user_id)
          AND EXISTS (SELECT 1 FROM countries_private.progress g WHERE g.user_id = s.user_id))
        OR (s.game_id = 'football-stadiums' AND EXISTS (SELECT 1 FROM eligible e WHERE e.user_id = s.user_id)
          AND EXISTS (SELECT 1 FROM stadiums_private.progress g WHERE g.user_id = s.user_id))
    ), game_details AS (
      SELECT g.game_id, coalesce(s.points, 0) AS completed,
        CASE WHEN g.game_id NOT IN ('football-play-offs', 'hockey-play-offs', 'basketball-play-offs', 'what', 'va')
          THEN nullif(b.best_streak, 0) END AS best_streak,
        CASE WHEN s.points > 0 THEN r.position END AS rank
      FROM game_catalog g
      LEFT JOIN scores s ON s.game_id = g.game_id AND s.user_id = target_id
      LEFT JOIN game_ranks r ON r.game_id = g.game_id AND r.user_id = target_id
      LEFT JOIN jsonb_to_recordset(coalesce(published_games, '[]'::jsonb)) b(game_id text, best_streak bigint)
        ON b.game_id = g.game_id
    )
    SELECT jsonb_build_object(
      'profile_id', p_profile_id, 'username', target_name, 'country_code', target_country,
      'overall_rank', (SELECT position FROM overall WHERE user_id = target_id),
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
