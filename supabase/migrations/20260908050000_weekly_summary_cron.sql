-- Migration: Schedule weekly Monday email summary via pg_cron
-- Sends automated email summaries (top movers, inflation, watchlist, anomalies)
-- to all authenticated users every Monday at 08:00 UTC.

-- Ensure pg_cron extension is enabled only if not already present.
-- Using a DO block avoids the internal grant re-execution that Supabase triggers
-- on CREATE EXTENSION (even with IF NOT EXISTS), which causes "dependent privileges exist".
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
  ) THEN
    CREATE EXTENSION pg_cron;
  END IF;
END;
$$;

-- Remove any existing job with this name before re-creating (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-email-summary-monday') THEN
    PERFORM cron.unschedule('weekly-email-summary-monday');
  END IF;
END;
$$;

-- Schedule: every Monday at 08:00 UTC
-- Cron syntax: minute hour day-of-month month day-of-week
-- day-of-week 1 = Monday
SELECT cron.schedule(
  'weekly-email-summary-monday',
  '0 8 * * 1',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/send-weekly-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"manual":false}'::jsonb
  );
  $$
);
