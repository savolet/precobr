-- Migration: Schedule daily price scan cron job via pg_cron
-- Runs every day at 03:00 UTC to update all chain prices
-- NOTE: pg_cron extension is already enabled by 20260905090000_weekly_scan_cron.sql

-- Remove any existing daily-price-scan cron job before re-creating
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-price-scan') THEN
    PERFORM cron.unschedule('daily-price-scan');
  END IF;
END $$;

-- Schedule: run every day at 03:00 UTC
SELECT cron.schedule(
  'daily-price-scan',
  '0 3 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron"}'::jsonb
  );
  $$
);
