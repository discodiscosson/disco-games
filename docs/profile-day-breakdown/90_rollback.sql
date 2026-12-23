BEGIN;
DROP FUNCTION IF EXISTS public.disco_profile_day_games(date,text);
NOTIFY pgrst,'reload schema';
COMMIT;
