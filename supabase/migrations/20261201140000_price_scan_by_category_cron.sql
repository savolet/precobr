-- Round 8 step 3: collect real catalog prices every day.
-- 20 chunks (price-scan-by-category TOTAL_CHUNKS = 20), one every 15 minutes from 12:30 to 17:15 UTC, after the
-- Mon/Wed/Fri discovery (07:00-10:45) and promotion (11:30). Auth via public.scan_cron_headers() (x-scan-secret);
-- the function signs in as the scanner service user (role admin). Manual starts remain master_admin only.
-- Already-done paths are skipped for 20 h (DONE_WINDOW_HOURS), so a daily cadence does not repeat work.
--
-- ACCEPTANCE
--   SELECT count(*) FROM cron.job WHERE jobname LIKE 'price-scan-by-category-chunk-%';   -> 20
--   After the first run: SELECT count(*), max(scanned_at) FROM catalog_prices;           -> > 0
-- ROLLBACK
--   SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname LIKE 'price-scan-by-category-chunk-%';

DO $do$
DECLARE
  n int;
  v_name text;
BEGIN
  FOR n IN 0..19 LOOP
    v_name := 'price-scan-by-category-chunk-' || n;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = v_name) THEN
      PERFORM cron.unschedule(v_name);
    END IF;
    PERFORM cron.schedule(
      v_name,
      (30 + (n % 4) * 15) % 60 || ' ' || (12 + ((n + 2) / 4))::text || ' * * *',
      'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/price-scan-by-category'', '
        || 'headers := public.scan_cron_headers(), '
        || 'body := ''{"source":"cron","chunk":' || n::text || '}''::jsonb);'
    );
  END LOOP;
END
$do$;
