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
         ARRAY['country_code','games','mumla_swe_streak','overall_rank','profile_id','username','viewer']), true) AS public_fields_only
FROM cards;

ROLLBACK;
