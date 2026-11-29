-- Third scan fix, step 2/2: stuck runs, 20-chunk schedule, stale-run cleanup.
--
-- HOW TO VERIFY MANUALLY (fictitious data is NOT needed; use the real scan):
--  1. Trigger one chunk (admin/scan-monitor -> "Varredura Global", or POST daily-price-scan with
--     {"manual":true,"chunk":0}). Within 3 minutes:
--       SELECT id, run_status, finished_at, products_found, error_summary
--         FROM public.scan_runs ORDER BY created_at DESC LIMIT 3;
--     -> run_status is 'completed' or 'partial' (or 'failed' with a reason), finished_at is filled,
--        NEVER 'running'.
--  2. SELECT count(*) FROM public.chain_prices WHERE scanned_at > now() - interval '30 minutes';  -- > 0
--     SELECT count(*) FROM public.chain_price_history WHERE scanned_at > now() - interval '30 minutes'; -- > 0
--     (history is fed by the existing trigger on chain_prices).
--  3. Force the deadline: lower SCAN_DEADLINE_MS in daily-price-scan/index.ts (e.g. 8_000), run one
--     chunk: prices already scraped are saved and the run ends as 'partial' with
--     "Rede parcialmente processada: tempo limite do lote esgotado" in scan_chain_results.
--  4. INSERT a scan_runs row with run_status='running' and started_at = now() - interval '11 minutes',
--     then: SELECT public.close_stale_scan_runs();  -> row becomes 'failed' with
--     error_summary = 'Execução interrompida (tempo limite da função excedido)'.
--  5. Every chain_prices row comes from a real store response (no estimates/fill-ins in the code).

-- 1. close_stale_scan_runs: running for more than 10 minutes => failed ------------------------
-- Callable by the edge functions (scanner session, role admin), by pg_cron (postgres, no JWT) and by
-- admins in the UI. A caller WITH a JWT must be admin; pg_cron has no JWT (auth.uid() is null).
-- Side effect on supermarket_chains.scan_status ('running' -> 'error') is INTENDED: a chain left
-- 'running' by a killed function would otherwise show a spinner forever. It only touches chains
-- that are still 'running' at the moment the stale runs are closed, and only when at least one
-- stale run was closed (so a healthy concurrent scan is not flagged).
CREATE OR REPLACE FUNCTION public.close_stale_scan_runs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Forbidden: apenas Admin e Master Admin podem fechar varreduras travadas';
  END IF;

  UPDATE public.scan_runs
     SET run_status = 'failed',
         finished_at = COALESCE(finished_at, NOW()),
         duration_ms = COALESCE(
           duration_ms,
           GREATEST(0, (EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, created_at))) * 1000)::INTEGER)
         ),
         error_summary = 'Execução interrompida (tempo limite da função excedido)'
   WHERE run_status = 'running'
     AND COALESCE(started_at, created_at) < NOW() - INTERVAL '10 minutes';
  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    UPDATE public.supermarket_chains
       SET scan_status = 'error'
     WHERE scan_status::text = 'running';
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.close_stale_scan_runs() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_stale_scan_runs() FROM anon;
GRANT EXECUTE ON FUNCTION public.close_stale_scan_runs() TO authenticated, service_role;

-- 2. Index used by the anti-duplicate guard and by the cleanup ---------------------------------
CREATE INDEX IF NOT EXISTS idx_scan_runs_running_started
  ON public.scan_runs (started_at)
  WHERE run_status = 'running';

-- 3. Schedule: 20 chunks, one every 15 minutes (01:00 ... 05:45 UTC), no overlap ---------------
-- Each invocation is capped at SCAN_DEADLINE_MS (90 s) + save margin, so 15 min spacing never overlaps.
-- The inflation recalculation runs only after the LAST chunk (chunk 19), inside the function.
-- Also: close_stale_scan_runs every 15 minutes.
DO $$
DECLARE
  i INTEGER;
  v_minute INTEGER;
  v_hour INTEGER;
BEGIN
  BEGIN
    FOR i IN 0..19 LOOP
      IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-price-scan-chunk-' || i) THEN
        PERFORM cron.unschedule('daily-price-scan-chunk-' || i);
      END IF;
      v_hour := 1 + (i / 4);
      v_minute := (i % 4) * 15;
      PERFORM cron.schedule(
        'daily-price-scan-chunk-' || i,
        v_minute || ' ' || v_hour || ' * * *',
        format(
          $cmd$SELECT net.http_post(
            url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
            headers := public.scan_cron_headers(),
            body := '{"source":"cron","chunk":%s}'::jsonb
          );$cmd$,
          i
        )
      );
    END LOOP;

    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'close-stale-scan-runs') THEN
      PERFORM cron.unschedule('close-stale-scan-runs');
    END IF;
    PERFORM cron.schedule(
      'close-stale-scan-runs',
      '*/15 * * * *',
      $cmd$SELECT public.close_stale_scan_runs();$cmd$
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron nao disponivel ou falhou ao reagendar: %', SQLERRM;
  END;
END $$;
