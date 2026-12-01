-- Round 8 step 2: keep catalog_items.active up to date without manual SQL.
-- catalog_promote(p_min_chains) recomputes source_chain_count from catalog_item_listings and sets
-- active = (source_chain_count >= p_min_chains AND category_group IS NOT NULL AND gs1_valid(ean)). It never deletes.
-- Minimum chains = 3 (decision of 2026-12-01; 1638 active items at that date).
--
-- Discovery chunks run Mon/Wed/Fri 07:00-10:45 UTC, so promotion runs the same days at 11:30 UTC.
--
-- ACCEPTANCE
--   SELECT jobname, schedule FROM cron.job WHERE jobname = 'catalog-promote';   -> '30 11 * * 1,3,5'
--   After the first run: SELECT status FROM cron.job_run_details d JOIN cron.job j USING (jobid)
--     WHERE j.jobname = 'catalog-promote' ORDER BY d.start_time DESC LIMIT 1;   -> succeeded
-- ROLLBACK
--   SELECT cron.unschedule('catalog-promote');

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-promote') THEN
    PERFORM cron.unschedule('catalog-promote');
  END IF;
  PERFORM cron.schedule('catalog-promote', '30 11 * * 1,3,5', 'select public.catalog_promote(3);');
END
$do$;
