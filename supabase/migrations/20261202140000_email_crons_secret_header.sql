-- As Edge Functions send-weekly-summary e send-monthly-report agora exigem o segredo do cron
-- (header x-scan-secret) ou um admin logado; a chave anon pública não basta mais.
-- Os dois crons passam a autenticar via public.scan_cron_headers(), como os crons de varredura.
--
-- ORDEM DE APLICAÇÃO: (1) supabase functions deploy send-weekly-summary send-monthly-report send-price-alert-email
--                     (2) aplicar esta migração. Próximas execuções: segunda 08:00 UTC (semanal) e dia 1 08:00 UTC (mensal).
--                     Se aplicar só uma das etapas, o e-mail agendado da próxima janela falha (401) — nada é perdido além dessa janela.
--
-- ACCEPTANCE
--   SELECT jobname, schedule FROM cron.job WHERE jobname IN ('weekly-email-summary-monday','monthly-email-report-first-of-month');
--   -> schedules inalterados ('0 8 * * 1' e '0 8 1 * *'); command contém scan_cron_headers().
-- ROLLBACK
--   Reagendar os dois jobs com o header Authorization: Bearer <anon key> (definição anterior) e redeployar as funções anteriores.

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-email-summary-monday') THEN
    PERFORM cron.unschedule('weekly-email-summary-monday');
  END IF;
  PERFORM cron.schedule(
    'weekly-email-summary-monday',
    '0 8 * * 1',
    'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-weekly-summary'', '
      || 'headers := public.scan_cron_headers(), '
      || 'body := ''{"source":"cron"}''::jsonb);'
  );

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'monthly-email-report-first-of-month') THEN
    PERFORM cron.unschedule('monthly-email-report-first-of-month');
  END IF;
  PERFORM cron.schedule(
    'monthly-email-report-first-of-month',
    '0 8 1 * *',
    'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-monthly-report'', '
      || 'headers := public.scan_cron_headers(), '
      || 'body := ''{"source":"cron"}''::jsonb);'
  );
END
$do$;
