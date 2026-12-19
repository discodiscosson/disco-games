BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

-- Definitions only. This does not read player activity.
WITH reviewed(kind, name, definition) AS (
  SELECT 'function', 'public.disco_profile_activity()',
    pg_get_functiondef(to_regprocedure('public.disco_profile_activity()'))
  UNION ALL
  SELECT 'view', source, pg_get_viewdef(to_regclass(source), true)
  FROM unnest(ARRAY['profile_metrics_private.point_events', 'profile_metrics_private.coverage']) AS v(source)
)
SELECT kind, name, md5(btrim(definition, E' \t\n\r')) AS definition_checksum, definition
FROM reviewed ORDER BY kind, name;

ROLLBACK;
