BEGIN READ ONLY;
-- One export. Catalog metadata and aggregate counts only; no account or answer rows.
WITH sources(schema_name,table_name) AS (VALUES
 ('public','profiles'),('public','completed_players'),('public','wrong_guesses'),('public','flag_completed'),
 ('public','flag_player_stats'),('public','ap_completed'),('public','ap_stats'),('public','ap_wrong_guesses'),
 ('gw_private','progress'),('gw_private','players'),('ue_private','completed'),('ue_private','rounds'),
 ('f1_private','completed'),('f1_private','rounds'),('us_state_private','completed'),('us_state_private','rounds'),
 ('el_private','completed'),('el_private','rounds'),('bp_private','completed'),('bp_private','rounds'),
 ('disco_movie','completed'),('disco_movie','player_state'),('disco_artist','completed'),('disco_artist','player_state'),
 ('disco_kits','completed'),('disco_kits','player_state'),('tc_private','completed'),('tc_private','rounds'),
 ('capitals','completed'),('capitals','players'),('football_playoffs','editions'),('football_playoffs','runs'),
 ('football_playoffs','bests'),('football_playoffs','registered_scores'),('football_playoffs','sport_scores'),
 ('countries_private','completed'),('countries_private','rounds'),('stadiums_private','completed'),('stadiums_private','rounds'),
 ('vocabulary_private','completed'),('vocabulary_private','rounds'),('mumla','combined_plays'),('mumla','daily_plays'),
 ('mumla','live_plays'),('mumla_eng','plays'),('auth','users')
), relations AS (
 SELECT s.*,c.oid,c.relkind,c.relrowsecurity,c.relacl FROM sources s LEFT JOIN pg_namespace n ON n.nspname=s.schema_name
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=s.table_name
), items AS (
 SELECT 'relation' AS kind, schema_name||'.'||table_name AS name,
 jsonb_build_object('kind',relkind,'rls',relrowsecurity,'acl',relacl,
 'policies',(SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p WHERE p.schemaname=r.schema_name AND p.tablename=r.table_name),'columns',(SELECT jsonb_agg(jsonb_build_object('name',attname,
   'type',format_type(atttypid,atttypmod),'not_null',attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY attnum)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT jsonb_agg(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid=r.oid),
 'indexes',(SELECT jsonb_agg(pg_get_indexdef(indexrelid)) FROM pg_index WHERE indrelid=r.oid),
 'triggers',(SELECT jsonb_agg(jsonb_build_object('trigger',pg_get_triggerdef(t.oid),'function',p.oid::regprocedure::text))
   FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgrelid=r.oid AND NOT t.tgisinternal),
 'view',CASE WHEN relkind IN ('v','m') THEN pg_get_viewdef(oid,true) END) AS details
 FROM relations r
 UNION ALL
 SELECT 'function',n.nspname||'.'||p.oid::regprocedure::text,
   jsonb_build_object('definition',pg_get_functiondef(p.oid),'acl',p.proacl)
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prokind='f' AND (
   ((n.nspname='public' OR n.nspname IN (SELECT schema_name FROM sources WHERE schema_name<>'auth'))
    AND p.proname ~* '(start|submit|guess|advance|finish|round|play|choose|delete_account|erasure|(^|_)stats$|overall_leaderboard|public_player)')
   OR p.oid IN (SELECT t.tgfoid FROM pg_trigger t WHERE t.tgrelid IN (SELECT oid FROM relations) AND NOT t.tgisinternal))
)
SELECT * FROM items ORDER BY kind,name;
ROLLBACK;
