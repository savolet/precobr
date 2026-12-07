-- Crons de e-mail usavam o timeout padrão do pg_net (5 s). O resumo semanal de
-- 2026-12-07 08:00 UTC ficou registrado como "Timeout of 5000 ms" em net._http_response,
-- sem o resultado da função (quantos e-mails saíram). A função continua rodando depois
-- que o cliente desiste, mas o retorno se perde. Aqui só se aumenta o tempo de espera
-- para 120 s; URL, cabeçalhos, corpo e horários continuam iguais.
-- Rollback: reagendar os 3 jobs com o mesmo comando sem timeout_milliseconds.

select cron.schedule(
  'weekly-email-summary-monday',
  '0 8 * * 1',
  $$select net.http_post(url := 'https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-weekly-summary', headers := public.scan_cron_headers(), body := '{"source":"cron"}'::jsonb, timeout_milliseconds := 120000);$$
);

select cron.schedule(
  'monthly-email-report-first-of-month',
  '0 8 1 * *',
  $$select net.http_post(url := 'https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-monthly-report', headers := public.scan_cron_headers(), body := '{"source":"cron"}'::jsonb, timeout_milliseconds := 120000);$$
);

select cron.schedule(
  'send-scheduled-exports-hourly',
  '5 * * * *',
  $$select net.http_post(url := 'https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/send-scheduled-exports', headers := public.scan_cron_headers(), body := '{"source":"cron"}'::jsonb, timeout_milliseconds := 120000);$$
);
