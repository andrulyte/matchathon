CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, display_name text NOT NULL DEFAULT '');
GRANT SELECT,UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own host profile" ON public.profiles FOR SELECT TO authenticated USING(id=auth.uid());
CREATE POLICY "Update own host profile" ON public.profiles FOR UPDATE TO authenticated USING(id=auth.uid()) WITH CHECK(id=auth.uid());
CREATE FUNCTION public.create_host_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.profiles(id,display_name) VALUES(NEW.id,COALESCE(NEW.raw_user_meta_data->>'display_name','')) ON CONFLICT(id) DO NOTHING; RETURN NEW; END $$;
CREATE TRIGGER matchathon_profile_on_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_host_profile();
INSERT INTO public.profiles(id,display_name) SELECT id,COALESCE(raw_user_meta_data->>'display_name','') FROM auth.users ON CONFLICT(id) DO NOTHING;
CREATE FUNCTION public.participant_self(_event_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.events; p jsonb; t jsonb; result jsonb;
BEGIN
IF auth.uid() IS NULL THEN RETURN NULL; END IF;
SELECT ev.* INTO e FROM public.events ev WHERE ev.event_code=upper(trim(_event_code)) AND NOT ev.archived;
IF e.id IS NULL THEN RETURN NULL; END IF;
SELECT item INTO p FROM jsonb_array_elements(e.data->'participants') item WHERE lower(trim(item->>'email'))=lower(auth.jwt()->>'email');
IF p IS NULL THEN RETURN NULL; END IF;
SELECT team INTO t FROM jsonb_array_elements(COALESCE(e.published_data->'teams','[]'::jsonb)) team WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(team->'members') m WHERE m->'participant'->>'id'=p->>'id');
result:=jsonb_build_object('event',e.name,'name',p->>'name','id',p->>'id','background',p->>'background','skills',p->'primarySkills','attendance',COALESCE(p->>'attendance','expected'),'team',NULL);
IF t IS NOT NULL THEN result:=result||jsonb_build_object('team',jsonb_build_object('name',t->>'name','challenge',t->>'challenge','description',(SELECT ch->>'description' FROM jsonb_array_elements(e.published_data->'config'->'challenges') ch WHERE ch->>'name'=t->>'challenge'),'members',(SELECT jsonb_agg(jsonb_build_object('name',m->'participant'->>'name','skills',m->'participant'->'primarySkills','roles',m->'roles')) FROM jsonb_array_elements(t->'members') m))); END IF;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.participant_self(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.participant_self(text) TO authenticated;
COMMENT ON TABLE public.participant_access IS 'Reserved for optional host-issued access codes. Current participant flow uses verified email.';