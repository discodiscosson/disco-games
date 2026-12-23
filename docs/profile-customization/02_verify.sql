BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SELECT
 NOT has_schema_privilege('anon','profile_customization_private','USAGE') AND NOT has_schema_privilege('authenticated','profile_customization_private','USAGE') AS private_schema,
 NOT has_table_privilege('anon','profile_customization_private.appearance','SELECT') AND NOT has_table_privilege('authenticated','profile_customization_private.appearance','SELECT') AS no_direct_read,
 NOT has_table_privilege('authenticated','profile_customization_private.appearance','INSERT,UPDATE,DELETE') AS no_direct_write,
 has_function_privilege('anon','public.disco_profile_styles(text)','EXECUTE') AS public_read,
 has_function_privilege('authenticated','public.disco_set_profile_style(text,text)','EXECUTE') AND NOT has_function_privilege('anon','public.disco_set_profile_style(text,text)','EXECUTE') AS only_authenticated_write,
 public.disco_profile_styles('bad-id')='{}'::jsonb AS invalid_ids_denied,
 public.disco_profile_styles(NULL) IS NULL AS unauthenticated_own_read_denied,
 (SELECT relrowsecurity FROM pg_class WHERE oid='profile_customization_private.appearance'::regclass) AS rls_enabled;
ROLLBACK;
