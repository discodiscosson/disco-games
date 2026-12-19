BEGIN;

DO $guard$
DECLARE installed regprocedure := to_regprocedure('public.disco_public_player_card(text)');
BEGIN
  IF installed IS NOT NULL AND
     md5(btrim(pg_get_functiondef(installed), E' \t\n\r')) IS DISTINCT FROM '3968c36564466cc02c27ac00fb0c9487' THEN
    RAISE EXCEPTION 'Installed player-card function differs from this release. Review rollback before dropping it.';
  END IF;
END
$guard$;

DROP FUNCTION IF EXISTS public.disco_public_player_card(text);

COMMIT;
