-- Migration: Replace single daily-price-scan cron with 10 chunked jobs
-- Each job covers 10% of all products (chunk 0–9) spread across low-traffic hours
-- Low-traffic window: 01:00–05:30 UTC (every 30 minutes)
--
-- Schedule:
--   Chunk 0  → 01:00 UTC
--   Chunk 1  → 01:30 UTC
--   Chunk 2  → 02:00 UTC
--   Chunk 3  → 02:30 UTC
--   Chunk 4  → 03:00 UTC
--   Chunk 5  → 03:30 UTC
--   Chunk 6  → 04:00 UTC
--   Chunk 7  → 04:30 UTC
--   Chunk 8  → 05:00 UTC
--   Chunk 9  → 05:30 UTC
--
-- NOTE: pg_cron and pg_net extensions are already enabled by prior migrations.

-- Remove the old single daily-price-scan job if it exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-price-scan') THEN
    PERFORM cron.unschedule('daily-price-scan');
  END IF;
END $$;

-- Remove any pre-existing chunked jobs (idempotent re-run safety)
DO $$
DECLARE
  i INTEGER;
BEGIN
  FOR i IN 0..9 LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-price-scan-chunk-' || i) THEN
      PERFORM cron.unschedule('daily-price-scan-chunk-' || i);
    END IF;
  END LOOP;
END $$;

-- Chunk 0 — 01:00 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-0',
  '0 1 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":0}'::jsonb
  );
  $$
);

-- Chunk 1 — 01:30 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-1',
  '30 1 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":1}'::jsonb
  );
  $$
);

-- Chunk 2 — 02:00 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-2',
  '0 2 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":2}'::jsonb
  );
  $$
);

-- Chunk 3 — 02:30 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-3',
  '30 2 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":3}'::jsonb
  );
  $$
);

-- Chunk 4 — 03:00 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-4',
  '0 3 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":4}'::jsonb
  );
  $$
);

-- Chunk 5 — 03:30 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-5',
  '30 3 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":5}'::jsonb
  );
  $$
);

-- Chunk 6 — 04:00 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-6',
  '0 4 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":6}'::jsonb
  );
  $$
);

-- Chunk 7 — 04:30 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-7',
  '30 4 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":7}'::jsonb
  );
  $$
);

-- Chunk 8 — 05:00 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-8',
  '0 5 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":8}'::jsonb
  );
  $$
);

-- Chunk 9 — 05:30 UTC
SELECT cron.schedule(
  'daily-price-scan-chunk-9',
  '30 5 * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"source":"cron","chunk":9}'::jsonb
  );
  $$
);
