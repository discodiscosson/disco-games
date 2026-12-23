-- Additive, isolated storage: does not modify existing profile, score or rank data.
BEGIN;
SET LOCAL search_path=pg_catalog;
CREATE SCHEMA profile_customization_private;
REVOKE ALL ON SCHEMA profile_customization_private FROM PUBLIC,anon,authenticated;
CREATE TABLE profile_customization_private.appearance (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  initials text CHECK (initials IS NULL OR (
    char_length(initials) BETWEEN 1 AND 3 AND initials !~ '[[:space:][:cntrl:]]' AND initials !~ U&'[\00AD\0600-\0605\061C\06DD\070F\0890-\0891\08E2\180E\200B-\200F\2028-\202E\2060-\206F\FEFF\FFF9-\FFFB]'
  )),
  color text CHECK (color IS NULL OR color IN ('lime','sun','sky','lilac','bubblegum','peach','tangerine','mint','butter','blush','coral','lavender','periwinkle','aqua','pistachio','sand','grape','cherry','ocean','ink'))
);
ALTER TABLE profile_customization_private.appearance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE profile_customization_private.appearance FROM PUBLIC,anon,authenticated;

-- No arbitrary user UUID input: own style comes only from the verified JWT.
-- Public lookups use only the existing opaque IDs, only registered public profiles, max 20.
CREATE FUNCTION public.disco_profile_styles(p_ids text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE who uuid := auth.uid();
BEGIN
 IF p_ids IS NULL THEN
   IF NOT EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.user_id AND u.is_anonymous IS FALSE WHERE p.user_id=who) THEN RETURN NULL; END IF;
   RETURN coalesce((SELECT jsonb_build_object('initials',a.initials,'color',a.color)
      FROM profile_customization_private.appearance a WHERE a.user_id=who),jsonb_build_object('initials',NULL,'color',NULL));
 END IF;
 IF length(p_ids)>659 OR p_ids !~ '^[0-9a-f]{32}(,[0-9a-f]{32}){0,19}$' THEN RETURN '{}'::jsonb; END IF;
 RETURN (SELECT coalesce(jsonb_object_agg(md5('disco-public-profile-v1:'||p.user_id::text),
      jsonb_build_object('initials',a.initials,'color',a.color)),'{}'::jsonb)
   FROM profile_customization_private.appearance a JOIN public.profiles p ON p.user_id=a.user_id
   JOIN auth.users u ON u.id=p.user_id AND u.is_anonymous IS FALSE
   WHERE md5('disco-public-profile-v1:'||p.user_id::text)=ANY(string_to_array(p_ids,',')));
END
$fn$;
CREATE FUNCTION public.disco_set_profile_style(p_initials text,p_color text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE who uuid := auth.uid();
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.user_id AND u.is_anonymous IS FALSE WHERE p.user_id=who) THEN
   RAISE EXCEPTION 'Registered account required' USING ERRCODE='42501';
 END IF;
 IF p_initials IS NOT NULL AND (char_length(p_initials) NOT BETWEEN 1 AND 3 OR p_initials ~ '[[:space:][:cntrl:]]' OR p_initials ~ U&'[\00AD\0600-\0605\061C\06DD\070F\0890-\0891\08E2\180E\200B-\200F\2028-\202E\2060-\206F\FEFF\FFF9-\FFFB]') THEN
   RAISE EXCEPTION 'Invalid initials' USING ERRCODE='22023';
 END IF;
 IF p_color IS NOT NULL AND p_color NOT IN ('lime','sun','sky','lilac','bubblegum','peach','tangerine','mint','butter','blush','coral','lavender','periwinkle','aqua','pistachio','sand','grape','cherry','ocean','ink') THEN
   RAISE EXCEPTION 'Invalid profile color' USING ERRCODE='22023';
 END IF;
 INSERT INTO profile_customization_private.appearance(user_id,initials,color) VALUES(who,p_initials,p_color)
 ON CONFLICT(user_id) DO UPDATE SET initials=EXCLUDED.initials,color=EXCLUDED.color;
 RETURN jsonb_build_object('initials',p_initials,'color',p_color);
END
$fn$;
REVOKE ALL ON FUNCTION public.disco_profile_styles(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_profile_styles(text) TO anon,authenticated;
REVOKE ALL ON FUNCTION public.disco_set_profile_style(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.disco_set_profile_style(text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
