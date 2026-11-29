-- Migration: Schedule weekly price scan cron job via pg_cron
-- The Edge Function itself reads scan_config to verify the correct day/hour,
-- so the cron runs hourly and the function skips if it's not the right time.

-- Enable pg_cron extension (required for scheduled jobs)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

-- Grant usage on cron schema to postgres role
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- Remove any existing weekly-price-scan cron job before re-creating
SELECT cron.unschedule('weekly-price-scan-hourly-check')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'weekly-price-scan-hourly-check'
);

-- Schedule: run every hour at minute 0.
-- The Edge Function reads scan_config (scan_day, scan_hour) and skips
-- execution if the current UTC day/hour doesn't match the configured schedule.
-- This means the actual scan fires once per week at the configured day+hour.
SELECT cron.schedule(
  'weekly-price-scan-hourly-check',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/weekly-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"manual":false}'::jsonb
  );
  $$
);
