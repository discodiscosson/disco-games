BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

-- One result set for CSV export. Definitions and grants only. No account or round data.
WITH function_names(signature) AS (VALUES
  ('public.vocab_start(text)'),
  ('public.vocab_advance(text,uuid,integer,boolean)'),
  ('public.vocab_get_leaderboard(text,integer)'),
  ('vocabulary_private.account(text)'),
  ('vocabulary_private.lock_player(uuid,text)'),
  ('vocabulary_private.draw(uuid,text)'),
  ('vocabulary_private.snapshot(uuid,text)'),
  ('profile_metrics_private.record_attempt(uuid,text,timestamptz)'),
  ('profile_metrics_private.award_insert()'),
  ('public.delete_my_account()'),
  ('public.disco_public_player(text)'),
  ('public.disco_public_player_card(text)'),
  ('public.disco_overall_leaderboard(integer)')
), relations(rel) AS (VALUES
  ('vocabulary_private.players'), ('vocabulary_private.rounds'), ('vocabulary_private.completed')
), functions AS (
  SELECT 'function' AS kind, n.signature AS name,
    CASE WHEN p.oid IS NOT NULL THEN jsonb_build_object(
      'checksum', md5(btrim(pg_get_functiondef(p.oid), E' \t\n\r')),
      'definition', pg_get_functiondef(p.oid), 'acl', p.proacl, 'owner', pg_get_userbyid(p.proowner)
    ) END AS details
  FROM function_names n LEFT JOIN pg_proc p ON p.oid = to_regprocedure(n.signature)
), tables AS (
  SELECT 'table' AS kind, n.rel AS name,
    CASE WHEN c.oid IS NOT NULL THEN jsonb_build_object(
      'rls', c.relrowsecurity, 'acl', c.relacl, 'owner', pg_get_userbyid(c.relowner),
      'columns', (SELECT jsonb_agg(jsonb_build_object(
          'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
          'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
      'constraints', (SELECT jsonb_agg(pg_get_constraintdef(k.oid) ORDER BY k.conname)
        FROM pg_constraint k WHERE k.conrelid = c.oid),
      'policies', (SELECT jsonb_agg(jsonb_build_object('name', p.polname, 'roles', p.polroles,
          'command', p.polcmd, 'using', pg_get_expr(p.polqual, c.oid),
          'check', pg_get_expr(p.polwithcheck, c.oid)) ORDER BY p.polname)
        FROM pg_policy p WHERE p.polrelid = c.oid),
      'triggers', (SELECT jsonb_agg(jsonb_build_object('enabled', t.tgenabled,
          'definition', pg_get_triggerdef(t.oid)) ORDER BY t.tgname)
        FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal)
    ) END AS details
  FROM relations n LEFT JOIN pg_class c ON c.oid = to_regclass(n.rel)
)
SELECT * FROM functions
UNION ALL SELECT * FROM tables
ORDER BY kind, name;

ROLLBACK;
