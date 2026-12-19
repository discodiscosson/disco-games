BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

-- Select only definitions and checksums for review. No player or activity data.
WITH reviewed(kind, name, definition) AS (
  SELECT 'function', 'public.disco_public_player_card(text)',
    pg_get_functiondef(to_regprocedure('public.disco_public_player_card(text)'))
  UNION ALL
  SELECT 'view', source, pg_get_viewdef(to_regclass(source), true)
  FROM unnest(ARRAY['profile_metrics_private.point_events', 'profile_metrics_private.coverage']) AS v(source)
)
SELECT kind, name, md5(btrim(definition, E' \t\n\r')) AS definition_checksum, definition
FROM reviewed ORDER BY kind, name;

ROLLBACK;
