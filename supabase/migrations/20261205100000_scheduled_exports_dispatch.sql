-- Exportação agendada: envio real (Edge Function send-scheduled-exports).
-- ORDEM: (1) supabase functions deploy send-scheduled-exports  (2) aplicar esta migração.
-- ACCEPTANCE
--   select jobname, schedule from cron.job where jobname = 'send-scheduled-exports-hourly';  -> '5 * * * *'
--   select has_function_privilege('authenticated','public.claim_due_scheduled_exports(integer)','execute'); -> false
-- ROLLBACK
--   select cron.unschedule('send-scheduled-exports-hourly');
--   drop trigger trg_validate_scheduled_export on public.scheduled_exports;
--   drop function public.validate_scheduled_export(); drop function public.claim_due_scheduled_exports(integer);

CREATE OR REPLACE FUNCTION public.claim_due_scheduled_exports(p_limit integer DEFAULT 20)
RETURNS SETOF public.scheduled_exports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT s.id FROM public.scheduled_exports s
     WHERE s.export_status = 'active' AND s.next_send_at IS NOT NULL AND s.next_send_at <= now()
     ORDER BY s.next_send_at
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
       FOR UPDATE SKIP LOCKED
  )
  UPDATE public.scheduled_exports s
     SET next_send_at = public.compute_next_export_send(s.frequency, s.day_of_week, s.day_of_month, s.hour_of_day, now())
    FROM due WHERE s.id = due.id
  RETURNING s.*;
END;
$func$;

REVOKE ALL ON FUNCTION public.claim_due_scheduled_exports(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_scheduled_exports(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.validate_scheduled_export()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $func$
DECLARE r text; n integer;
BEGIN
  IF COALESCE(array_length(NEW.recipients, 1), 0) > 5 THEN
    RAISE EXCEPTION 'No máximo 5 destinatários por agendamento';
  END IF;
  IF NEW.recipients IS NOT NULL THEN
    FOREACH r IN ARRAY NEW.recipients LOOP
      IF length(r) > 254 OR r !~* '^[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,}$' THEN
        RAISE EXCEPTION 'E-mail inválido: %', left(r, 80);
      END IF;
    END LOOP;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT count(*) INTO n FROM public.scheduled_exports WHERE user_id = NEW.user_id;
    IF n >= 10 THEN RAISE EXCEPTION 'Limite de 10 agendamentos por usuário'; END IF;
  END IF;
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_validate_scheduled_export ON public.scheduled_exports;
CREATE TRIGGER trg_validate_scheduled_export
  BEFORE INSERT OR UPDATE OF recipients ON public.scheduled_exports
  FOR EACH ROW EXECUTE FUNCTION public.validate_scheduled_export();

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-scheduled-exports-hourly') THEN
    PERFORM cron.unschedule('send-scheduled-exports-hourly');
  END IF;
  PERFORM cron.schedule(
    'send-scheduled-exports-hourly', '5 * * * *',
    'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-scheduled-exports'', '
      || 'headers := public.scan_cron_headers(), body := ''{"source":"cron"}''::jsonb);'
  );
END
$do$;