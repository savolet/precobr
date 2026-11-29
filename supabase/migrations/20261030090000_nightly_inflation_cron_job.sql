-- Round 5, part 1 of 4: make the repository match the database (these objects were applied MANUALLY).
-- Idempotent: safe to re-run. Nothing here is applied automatically by the platform.
--
-- Reproduces:
--   1. public._inflation_window(timestamptz, timestamptz, text) = 20261028220000 + outlier filter
--      (pairs with ABS((cur_price - base_price) / base_price * 100) > 50 are ignored).
--   2. public.cron_job_log (RLS enabled, no policies).
--   3. public.cron_refresh_inflation() RETURNS jsonb, SECURITY DEFINER, search_path public.
--      EXECUTE revoked from public, anon, authenticated.
--   4. pg_cron job 'inflation-refresh-nightly' at '30 6 * * *' (unscheduled and re-scheduled by name).
--
-- ACCEPTANCE
--   1. SELECT jobname, schedule FROM cron.job WHERE jobname = 'inflation-refresh-nightly';  -> 1 row,
--      and public.cron_job_log receives one row per night (job = 'cron_refresh_inflation').
--   2. No migration or edge function deployment is triggered by the platform.
--
-- This migration does NOT use current_setting('app.supabase_url') nor current_setting('app.supabase_anon_key'):
-- the job runs entirely inside the database (no HTTP call, no service-role key).

-- 1. Window helper with the >50% outlier filter ------------------------------------------------------
-- Same signature and return type as 20261028220000, so CREATE OR REPLACE is enough (no DROP).
CREATE OR REPLACE FUNCTION public._inflation_window(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_region TEXT DEFAULT NULL
)
RETURNS TABLE(value NUMERIC, samples INTEGER, newest TIMESTAMPTZ, span_days NUMERIC)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH chains AS (
    SELECT sc.id
    FROM public.supermarket_chains sc
    WHERE p_region IS NULL
       OR p_region = ''
       OR p_region = 'Nacional'
       OR sc.coverage_region = p_region
  ),
  cur AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id)
           h.product_id, h.chain_id, h.price AS cur_price, h.scanned_at AS cur_at
    FROM public.chain_price_history h
    JOIN chains c ON c.id = h.chain_id
    WHERE h.scanned_at > p_start
      AND h.scanned_at <= p_end
      AND h.price > 0
    ORDER BY h.product_id, h.chain_id, h.scanned_at DESC
  ),
  base_before AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id)
           h.product_id, h.chain_id, h.price AS base_price, h.scanned_at AS base_at
    FROM public.chain_price_history h
    JOIN cur ON cur.product_id = h.product_id AND cur.chain_id = h.chain_id
    WHERE h.scanned_at <= p_start
      AND h.price > 0
    ORDER BY h.product_id, h.chain_id, h.scanned_at DESC
  ),
  base_inside AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id)
           h.product_id, h.chain_id, h.price AS base_price, h.scanned_at AS base_at
    FROM public.chain_price_history h
    JOIN cur ON cur.product_id = h.product_id AND cur.chain_id = h.chain_id
    WHERE h.scanned_at > p_start
      AND h.scanned_at <= p_end
      AND h.price > 0
    ORDER BY h.product_id, h.chain_id, h.scanned_at ASC
  ),
  pairs AS (
    SELECT cur.cur_price,
           cur.cur_at,
           COALESCE(bb.base_price, bi.base_price) AS base_price,
           COALESCE(bb.base_at, bi.base_at) AS base_at,
           (bb.base_price IS NOT NULL) AS has_before
    FROM cur
    LEFT JOIN base_before bb ON bb.product_id = cur.product_id AND bb.chain_id = cur.chain_id
    LEFT JOIN base_inside bi ON bi.product_id = cur.product_id AND bi.chain_id = cur.chain_id
  ),
  valid AS (
    SELECT cur_price, cur_at, base_price, base_at
    FROM pairs
    WHERE base_price IS NOT NULL
      AND base_price > 0
      AND base_at < cur_at
      AND (has_before OR cur_at - base_at >= INTERVAL '24 hours')
      AND ABS((cur_price - base_price) / base_price * 100) <= 50
  )
  SELECT
    CASE WHEN COUNT(*) = 0 THEN NULL
         ELSE ROUND(AVG((cur_price - base_price) / base_price * 100)::NUMERIC, 4) END,
    COUNT(*)::INTEGER,
    MAX(cur_at),
    CASE WHEN COUNT(*) = 0 THEN NULL
         ELSE ROUND((AVG(EXTRACT(EPOCH FROM (cur_at - base_at))) / 86400.0)::NUMERIC, 1) END
  FROM valid;
$$;

GRANT EXECUTE ON FUNCTION public._inflation_window(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO anon, authenticated;

-- 2. Job log table (RLS enabled, intentionally NO policies: only SECURITY DEFINER / postgres access it) --
CREATE TABLE IF NOT EXISTS public.cron_job_log (
  id BIGSERIAL PRIMARY KEY,
  job TEXT NOT NULL,
  ran_at TIMESTAMPTZ DEFAULT now(),
  result JSONB
);

ALTER TABLE public.cron_job_log ENABLE ROW LEVEL SECURITY;

-- 3. Nightly refresh function ------------------------------------------------------------------------
-- The refresh_* functions check has_min_role('admin') through auth.uid(), so the job impersonates an active
-- admin (master_admin first) by setting the JWT claims LOCALLY (transaction scope). No service-role key.
CREATE OR REPLACE FUNCTION public.cron_refresh_inflation()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_region TEXT;
  v_regions JSONB;
  v_done INTEGER := 0;
  v_errors JSONB := '[]'::JSONB;
BEGIN
  SELECT up.id INTO v_admin
  FROM public.user_profiles up
  WHERE up.is_active = true
    AND up.role::TEXT IN ('admin', 'master_admin')
  ORDER BY CASE WHEN up.role::TEXT = 'master_admin' THEN 0 ELSE 1 END, up.created_at NULLS LAST, up.id
  LIMIT 1;

  IF v_admin IS NULL THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'regions_done', 0,
      'errors', jsonb_build_array('nenhum administrador ativo encontrado em user_profiles')
    );
  END IF;

  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_admin::TEXT, 'role', 'authenticated')::TEXT,
    TRUE
  );
  PERFORM set_config('request.jwt.claim.sub', v_admin::TEXT, TRUE);

  BEGIN
    PERFORM public.refresh_inflation_metrics(3);
  EXCEPTION WHEN OTHERS THEN
    v_errors := v_errors || to_jsonb('refresh_inflation_metrics: ' || SQLERRM);
  END;

  BEGIN
    v_regions := public.refresh_inflation_kpi_cache() -> 'regions';
  EXCEPTION WHEN OTHERS THEN
    v_regions := '[]'::JSONB;
    v_errors := v_errors || to_jsonb('refresh_inflation_kpi_cache: ' || SQLERRM);
  END;

  FOR v_region IN SELECT jsonb_array_elements_text(COALESCE(v_regions, '[]'::JSONB)) LOOP
    BEGIN
      PERFORM public.refresh_inflation_kpi_cache_region(v_region);
      v_done := v_done + 1;
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || to_jsonb('regiao ' || v_region || ': ' || SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'regions_done', v_done,
    'errors', v_errors
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cron_refresh_inflation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_refresh_inflation() FROM anon;
REVOKE ALL ON FUNCTION public.cron_refresh_inflation() FROM authenticated;

-- 4. pg_cron job (unschedule by name, then schedule again) -------------------------------------------

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'inflation-refresh-nightly') THEN
    PERFORM cron.unschedule('inflation-refresh-nightly');
  END IF;
END $$;

SELECT cron.schedule(
  'inflation-refresh-nightly',
  '30 6 * * *',
  $job$set statement_timeout = '20min'; with r as (select public.cron_refresh_inflation() as res) insert into public.cron_job_log (job, result) select 'cron_refresh_inflation', res from r;$job$
);
