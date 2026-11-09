-- Only the current Turkey calendar day can be inserted or updated by site users.
-- Restrictive policies also apply alongside any existing permissive policies.
CREATE POLICY reading_logs_today_insert ON public.reading_logs
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND log_date = (now() AT TIME ZONE 'Europe/Istanbul')::date);

CREATE POLICY reading_logs_today_update ON public.reading_logs
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND log_date = (now() AT TIME ZONE 'Europe/Istanbul')::date)
  WITH CHECK (auth.uid() = user_id AND log_date = (now() AT TIME ZONE 'Europe/Istanbul')::date);
