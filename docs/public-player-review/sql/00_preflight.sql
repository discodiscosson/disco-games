BEGIN READ ONLY;

-- Review the installed scoring sources and eligibility/sort rules before applying the candidate.
SELECT p.oid::regprocedure AS signature, p.prosecdef AS security_definer,
       md5(btrim(pg_get_functiondef(p.oid), E' \t\n\r')) AS definition_checksum,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'football_playoffs', 'mumla', 'mumla_eng')
  AND (p.proname IN ('disco_overall_leaderboard', 'disco_public_player',
                    'disco_public_player_card', 'sport_get_leaderboard', 'stats')
       OR (n.nspname = 'public' AND p.proname ~ 'leaderboard$'))
ORDER BY p.oid::regprocedure::text;

ROLLBACK;
