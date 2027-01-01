-- Only invoked in the guarded, private transaction in game_tables.py.
DO $$
DECLARE target uuid:=md5('1')::uuid; other uuid:=md5('2')::uuid;
BEGIN
 IF EXISTS (SELECT FROM (VALUES ('anon'),('authenticated')) AS r(name)
            WHERE has_schema_privilege(name,'@schema@','USAGE')
               OR has_any_column_privilege(name,'@schema@.puzzles','SELECT')
               OR has_any_column_privilege(name,'@schema@.plays','SELECT,INSERT,UPDATE'))
   OR NOT EXISTS (SELECT FROM pg_class WHERE oid='@schema@.plays'::regclass AND relrowsecurity)
   OR NOT EXISTS (SELECT FROM pg_class WHERE oid='@schema@.puzzles'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Table access contract changed'; END IF;
 IF (SELECT count(*) FROM @schema@.plays)<>3
   OR (SELECT count(*) FROM @schema@.scores)<>2
   OR (SELECT score FROM @schema@.scores WHERE user_id=target) IS DISTINCT FROM 1
   OR (SELECT score FROM @schema@.scores WHERE user_id=other) IS DISTINCT FROM 1
 THEN RAISE EXCEPTION 'Initial scores mismatch'; END IF;
 BEGIN
   INSERT INTO @schema@.plays SELECT * FROM @schema@.plays WHERE user_id=target;
   RAISE EXCEPTION 'Duplicate row accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 CREATE TEMP TABLE kept ON COMMIT DROP AS SELECT * FROM @schema@.plays WHERE user_id<>target;
 DELETE FROM auth.users WHERE id=target;
 IF NOT FOUND OR EXISTS((TABLE kept EXCEPT ALL TABLE @schema@.plays)
                      UNION ALL (TABLE @schema@.plays EXCEPT ALL TABLE kept))
   OR (SELECT count(*) FROM @schema@.scores)<>1
   OR (SELECT score FROM @schema@.scores WHERE user_id=other) IS DISTINCT FROM 1
 THEN RAISE EXCEPTION 'Retention mismatch'; END IF;
END $$;
ROLLBACK;
