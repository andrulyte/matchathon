CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL DEFAULT auth.uid(), event_code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)), name text NOT NULL, archived boolean NOT NULL DEFAULT false, data jsonb NOT NULL DEFAULT '{}'::jsonb, published_data jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.events TO authenticated;
GRANT ALL ON public.events TO service_role;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hosts own events" ON public.events FOR ALL TO authenticated USING (owner_id=auth.uid()) WITH CHECK (owner_id=auth.uid());
CREATE TABLE public.participant_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE, participant_id text NOT NULL, email text NOT NULL, code_hash text NOT NULL, UNIQUE(event_id,participant_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.participant_access TO authenticated;
GRANT ALL ON public.participant_access TO service_role;
ALTER TABLE public.participant_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hosts manage private codes" ON public.participant_access FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.events e WHERE e.id=event_id AND e.owner_id=auth.uid())) WITH CHECK (EXISTS(SELECT 1 FROM public.events e WHERE e.id=event_id AND e.owner_id=auth.uid()));
CREATE OR REPLACE FUNCTION public.participant_portal(_event_code text,_email text,_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.events; p jsonb; t jsonb; result jsonb;
BEGIN
SELECT ev.* INTO e FROM public.events ev JOIN public.participant_access a ON a.event_id=ev.id WHERE ev.event_code=upper(trim(_event_code)) AND a.email=lower(trim(_email)) AND a.code_hash=encode(sha256(convert_to(_code,'UTF8')),'hex');
IF e.id IS NULL OR e.archived THEN RETURN NULL; END IF;
SELECT item INTO p FROM jsonb_array_elements(e.data->'participants') item WHERE item->>'id'=(SELECT participant_id FROM public.participant_access WHERE event_id=e.id AND email=lower(trim(_email)) AND code_hash=encode(sha256(convert_to(_code,'UTF8')),'hex'));
IF p IS NULL THEN RETURN NULL; END IF;
SELECT team INTO t FROM jsonb_array_elements(COALESCE(e.published_data->'teams','[]'::jsonb)) team WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(team->'members') m WHERE m->'participant'->>'id'=p->>'id');
result:=jsonb_build_object('event',e.name,'name',p->>'name','id',p->>'id','background',p->>'background','skills',p->'primarySkills','attendance',COALESCE(p->>'attendance','expected'),'team',NULL);
IF t IS NOT NULL THEN result:=result||jsonb_build_object('team',jsonb_build_object('name',t->>'name','challenge',t->>'challenge','description',(SELECT ch->>'description' FROM jsonb_array_elements(e.published_data->'config'->'challenges') ch WHERE ch->>'name'=t->>'challenge'),'members',(SELECT jsonb_agg(jsonb_build_object('name',m->'participant'->>'name','skills',m->'participant'->'primarySkills','roles',m->'roles')) FROM jsonb_array_elements(t->'members') m))); END IF;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.participant_portal(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.participant_portal(text,text,text) TO anon,authenticated;
CREATE TABLE public.demo_registrations (id integer PRIMARY KEY, name text NOT NULL, skill text NOT NULL, experience text NOT NULL);
GRANT SELECT ON public.demo_registrations TO anon,authenticated;
GRANT ALL ON public.demo_registrations TO service_role;
ALTER TABLE public.demo_registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Fictional demo is public" ON public.demo_registrations FOR SELECT TO anon,authenticated USING(true);
INSERT INTO public.demo_registrations(id,name,skill,experience) VALUES
(1,'Alva Demo','Software Engineer','expert'),(2,'Ben Demo','AI / ML Engineer','intermediate'),(3,'Cleo Demo','UX/UI Designer','beginner'),(4,'Dara Demo','Product Manager','expert'),(5,'Eli Demo','Data Scientist','intermediate'),(6,'Freya Demo','Software Engineer','beginner'),(7,'Gus Demo','AI / ML Engineer','expert'),(8,'Hana Demo','UX/UI Designer','intermediate'),(9,'Iris Demo','Project Manager','beginner'),(10,'Jules Demo','Founder','expert'),
(11,'Kai Demo','Software Engineer','intermediate'),(12,'Lena Demo','AI / ML Engineer','beginner'),(13,'Milo Demo','UX/UI Designer','expert'),(14,'Nora Demo','Product Manager','intermediate'),(15,'Otis Demo','Data Scientist','beginner'),(16,'Pia Demo','Software Engineer','expert'),(17,'Quinn Demo','AI / ML Engineer','intermediate'),(18,'Rami Demo','UX/UI Designer','beginner'),(19,'Sana Demo','Researcher','expert'),(20,'Tao Demo','Marketing / BizDev','intermediate'),
(21,'Uma Demo','Software Engineer','beginner'),(22,'Vera Demo','AI / ML Engineer','expert'),(23,'Wren Demo','UX/UI Designer','intermediate'),(24,'Xavi Demo','Product Manager','beginner'),(25,'Yara Demo','Data Scientist','expert'),(26,'Zane Demo','Software Engineer','intermediate'),(27,'Ada Demo','AI / ML Engineer','beginner'),(28,'Bo Demo','UX/UI Designer','expert'),(29,'Cora Demo','Project Manager','intermediate'),(30,'Dion Demo','Founder','beginner'),
(31,'Esme Demo','Software Engineer','expert'),(32,'Finn Demo','AI / ML Engineer','intermediate'),(33,'Gia Demo','UX/UI Designer','beginner'),(34,'Hugo Demo','Product Manager','expert'),(35,'Ines Demo','Data Scientist','intermediate'),(36,'Joel Demo','Software Engineer','beginner'),(37,'Kira Demo','AI / ML Engineer','expert'),(38,'Leon Demo','UX/UI Designer','intermediate'),(39,'Maya Demo','Researcher','beginner'),(40,'Noel Demo','Marketing / BizDev','expert'),
(41,'Oona Demo','Software Engineer','intermediate'),(42,'Pax Demo','AI / ML Engineer','beginner'),(43,'Rhea Demo','UX/UI Designer','expert'),(44,'Sol Demo','Product Manager','intermediate'),(45,'Tess Demo','Data Scientist','beginner'),(46,'Uri Demo','Software Engineer','expert'),(47,'Vio Demo','AI / ML Engineer','intermediate'),(48,'Wes Demo','UX/UI Designer','beginner'),(49,'Xena Demo','Project Manager','expert'),(50,'Yuki Demo','Founder','intermediate'),
(51,'Zola Demo','Software Engineer','beginner'),(52,'Ari Demo','AI / ML Engineer','expert'),(53,'Bea Demo','UX/UI Designer','intermediate'),(54,'Cam Demo','Product Manager','beginner'),(55,'Dee Demo','Data Scientist','expert'),(56,'Eden Demo','Software Engineer','intermediate'),(57,'Faye Demo','AI / ML Engineer','beginner'),(58,'Gray Demo','UX/UI Designer','expert'),(59,'Hope Demo','Researcher','intermediate'),(60,'Ivan Demo','Marketing / BizDev','beginner');