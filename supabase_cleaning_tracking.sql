-- Preserve completion history while resetting the active board every 14 days.
CREATE TABLE public.cleaning_cycle_config (id boolean PRIMARY KEY DEFAULT true CHECK(id), anchor timestamptz NOT NULL);
INSERT INTO public.cleaning_cycle_config VALUES (true,coalesce((SELECT max(completed_at) FROM public.cleaning_game_completions),now()));
ALTER TABLE public.cleaning_cycle_config ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.cleaning_cycle_config TO authenticated;
CREATE POLICY cleaning_cycle_read ON public.cleaning_cycle_config FOR SELECT TO authenticated USING(true);
CREATE FUNCTION public.cleaning_cycle_start() RETURNS timestamptz LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT date_bin(interval '14 days',now(),anchor) FROM public.cleaning_cycle_config WHERE id $$;
REVOKE ALL ON FUNCTION public.cleaning_cycle_start() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleaning_cycle_start() TO authenticated;
CREATE TABLE public.cleaning_tasks (task_key text PRIMARY KEY DEFAULT gen_random_uuid()::text,room_id text NOT NULL CHECK(room_id IN ('sohbet','cafe','antre','abdest','tuvalet','mutfak')),title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),points integer NOT NULL DEFAULT 20 CHECK(points BETWEEN 1 AND 100),created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.cleaning_tasks(task_key,room_id,title,points) VALUES ('sohbet-0','sohbet','Yeri süpür',15),
('sohbet-1','sohbet','Kürsü ve sahneyi sil',20),
('sohbet-2','sohbet','Kitaplıkların tozunu al',20),
('sohbet-3','sohbet','Balkonu süpür',15),
('cafe-0','cafe','Yeri süpür',15),
('cafe-1','cafe','Masaları sil',15),
('cafe-2','cafe','Pencere önünü sil',10),
('cafe-3','cafe','Balkondaki çay ocağını temizle',20),
('antre-0','antre','Yeri süpür',10),
('antre-1','antre','Ayakkabılığın tozunu al',10),
('abdest-0','abdest','Camları ve lavaboları sil',20),
('abdest-1','abdest','Bataryaları parlat',15),
('abdest-2','abdest','Havlupan ve çamaşır makinesi dolabını sil',15),
('abdest-3','abdest','Köşeleri temizle',10),
('tuvalet-0','tuvalet','Klozeti ve lavaboyu ovala',25),
('tuvalet-1','tuvalet','Camı silip parlat',15),
('tuvalet-2','tuvalet','Köşe bucak temizle',15),
('mutfak-0','mutfak','Tezgâh üzerindeki eşyaları yerlerine kaldır',20),
('mutfak-1','mutfak','Tezgâhı sil ve parlat',20),
('mutfak-2','mutfak','Mutfağı süpür',15),
('mutfak-3','mutfak','Çay köşesinin 3 rafını düzenle',25),
('mutfak-4','mutfak','Buzdolabını düzenle',25),
('mutfak-5','mutfak','Lavabo dolabını kontrol et',15);
ALTER TABLE public.cleaning_tasks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON public.cleaning_tasks TO authenticated;
CREATE POLICY cleaning_tasks_read ON public.cleaning_tasks FOR SELECT TO authenticated USING(true);
CREATE POLICY cleaning_tasks_admin_insert ON public.cleaning_tasks FOR INSERT TO authenticated WITH CHECK(public.is_admin());
ALTER TABLE public.cleaning_game_completions ADD COLUMN cycle_start timestamptz;
UPDATE public.cleaning_game_completions SET cycle_start=(SELECT anchor FROM public.cleaning_cycle_config WHERE id);
ALTER TABLE public.cleaning_game_completions ALTER COLUMN cycle_start SET NOT NULL;
ALTER TABLE public.cleaning_game_completions ALTER COLUMN cycle_start SET DEFAULT public.cleaning_cycle_start();
ALTER TABLE public.cleaning_game_completions DROP CONSTRAINT cleaning_game_user_task_unique;
ALTER TABLE public.cleaning_game_completions ADD CONSTRAINT cleaning_task_cycle_unique UNIQUE(task_key,cycle_start);
ALTER TABLE public.cleaning_game_completions ADD CONSTRAINT cleaning_completion_task_fk FOREIGN KEY(task_key) REFERENCES public.cleaning_tasks(task_key);
DROP POLICY "Users can save their own cleaning game scores" ON public.cleaning_game_completions;
CREATE POLICY cleaning_complete_current ON public.cleaning_game_completions FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()) AND cycle_start=public.cleaning_cycle_start());
-- Force the timestamp and period to server time, including writes from older clients.
CREATE FUNCTION public.stamp_cleaning_completion() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN NEW.completed_at=now(); NEW.cycle_start=public.cleaning_cycle_start(); RETURN NEW; END $$;
CREATE TRIGGER stamp_cleaning_completion BEFORE INSERT ON public.cleaning_game_completions FOR EACH ROW EXECUTE FUNCTION public.stamp_cleaning_completion();
UPDATE public.profiles SET role='admin' WHERE id IN(SELECT id FROM auth.users WHERE lower(email)='sinanbiyik1998@gmail.com');
-- Prevent profile owners from changing their own authorization role.
CREATE SCHEMA IF NOT EXISTS private;
CREATE FUNCTION private.protect_profile_role() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
IF current_user IN ('anon','authenticated') THEN
 IF TG_OP='INSERT' THEN NEW.role='user'; ELSIF NEW.role IS DISTINCT FROM OLD.role THEN RAISE EXCEPTION 'Role changes require server administration'; END IF;
END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION private.protect_profile_role() FROM PUBLIC;
CREATE TRIGGER protect_profile_role BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.protect_profile_role();
