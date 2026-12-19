BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

-- Compare definition checksums with the installation guard before writing anything.
SELECT p.oid::regprocedure AS signature, p.prosecdef AS security_definer,
       md5(btrim(pg_get_functiondef(p.oid), E' \t\n\r')) AS definition_checksum,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND (p.proname ~ 'leaderboard$'
       OR p.proname IN ('disco_public_player', 'disco_public_player_card')))
   OR (n.nspname = 'football_playoffs' AND p.proname = 'sport_get_leaderboard')
   OR (n.nspname IN ('mumla', 'mumla_eng') AND p.proname IN ('stats', 'today'))
   OR (n.nspname = 'gw_private' AND p.proname = 'require_player')
   OR (n.nspname IN ('bp_private','el_private','f1_private','tc_private','ue_private','us_state_private',
                     'countries_private','stadiums_private','vocabulary_private')
       AND p.proname IN ('require_user','account'))
ORDER BY p.oid::regprocedure::text;

SELECT c.oid::regclass AS relation,
       md5(btrim(pg_get_viewdef(c.oid, true), E' \t\n\r')) AS definition_checksum,
       pg_get_viewdef(c.oid, true) AS definition
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'v' AND (
  (n.nspname = 'football_playoffs' AND c.relname IN ('sport_scores', 'registered_scores'))
  OR (n.nspname = 'mumla' AND c.relname IN ('combined_plays', 'daily_plays'))
  OR (n.nspname = 'capitals' AND c.relname = 'registered_scores'))
ORDER BY c.oid::regclass::text;

ROLLBACK;
