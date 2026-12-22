-- Read-only inspection: no player data, no mutations, no answers.
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
WITH functions AS (
 SELECT 'function' AS kind,p.oid::regprocedure::text AS name,
 jsonb_build_object('definition',pg_get_functiondef(p.oid),'checksum',md5(btrim(pg_get_functiondef(p.oid),E' \t\n\r')),'acl',p.proacl,'owner',pg_get_userbyid(p.proowner)) AS details
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prokind='f' AND ((n.nspname='public' AND p.proname ~ '^(fpo|hpo|bpo)_(menu|start|choose|revise)$') OR n.nspname='football_playoffs')
), relations AS (
 SELECT 'relation' AS kind,format('%I.%I',n.nspname,c.relname) AS name,
 jsonb_build_object('columns',(SELECT jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod)) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'rls',c.relrowsecurity,'acl',c.relacl) AS details
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='football_playoffs' AND c.relkind IN ('r','p','v','m')
)
SELECT * FROM functions UNION ALL SELECT * FROM relations ORDER BY kind,name;
ROLLBACK;
