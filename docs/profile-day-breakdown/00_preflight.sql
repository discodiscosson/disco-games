BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SELECT a.attname AS column_name, format_type(a.atttypid,a.atttypmod) AS data_type
FROM pg_attribute a WHERE a.attrelid=to_regclass('profile_metrics_private.point_events')
  AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum;
SELECT pg_get_viewdef(to_regclass('profile_metrics_private.point_events'),true) AS point_view_definition;
SELECT pg_get_functiondef(to_regprocedure('public.disco_profile_activity()')) AS activity_definition;
SELECT pg_get_functiondef(to_regprocedure('public.disco_public_player_card(text)')) AS public_profile_definition;
ROLLBACK;
