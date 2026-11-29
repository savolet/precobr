-- Second-round corrections for the real inflation KPIs (scraped prices only, no service-role key).
--
-- 1. get_inflation_kpis ONLY reads inflation_kpi_cache (no live calculation). It always returns the
--    real computed_at, adds is_stale (computed_at < now() - 36h) and returns NULLs (never zeros)
--    when the region has no cache row. Same behaviour for 'Nacional' and for regions.
--    _compute_inflation_kpi_payload keeps NO EXECUTE for anon/authenticated.
-- 2. The ineffective SET LOCAL statement_timeout / set_config('statement_timeout') calls are removed.
--    PostgreSQL arms the statement timer at the start of the OUTER statement (the RPC call), so a
--    timeout set inside a function body does not apply to the statement already running.
--    Heavy work is split instead:
--      * refresh_inflation_kpi_cache()                 -> only LISTS the regions (jsonb) to be recomputed
--      * refresh_inflation_kpi_cache_region(p_region)  -> recomputes ONE region per call (admin only)
--      * refresh_inflation_metrics(p_weeks, p_start_week) -> default 3 weeks; the 104-week backfill is
--        executed by the client in batches (e.g. 13 weeks per call, passing p_start_week).
--
-- If 8s (authenticated) is not enough for one region, the PROJECT OWNER may raise the timeout on the
-- role that runs the calls. This is documented here and is NOT executed by this migration:
--     -- ALTER ROLE authenticator SET statement_timeout = '30s';
--     -- (or the role used by the scanner/service user)
--     -- NOTIFY pgrst, 'reload config';

-- 0. Prerequisites (idempotent) -------------------------------------------------------------------------
-- This migration is self-contained: it (re)creates everything it depends on, so it applies cleanly even
-- when 20261028210000 was not applied or was only partially applied
-- (error 42883: function public._compute_inflation_kpi_payload(text) does not exist).

-- 0a. Indexes used by the window computation
-- EXPLAIN ANALYZE expectation (run manually after deploy):
--   EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.get_inflation_kpis('Nacional');
--     -> Index Scan using inflation_kpi_cache_pkey, < 5 ms (one cache row).
--   EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public._inflation_window(now() - interval '7 days', now(), NULL);
--     -> idx_cph_scanned_at for the "cur" range and idx_cph_pair_scanned for the baselines; a Seq Scan on
--        chain_price_history means these indexes are missing.
CREATE INDEX IF NOT EXISTS idx_cph_pair_scanned
  ON public.chain_price_history (product_id, chain_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_cph_scanned_at
  ON public.chain_price_history (scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_cph_product_chain_scanned_asc
  ON public.chain_price_history (product_id, chain_id, scanned_at);

-- 0b. computed_by marker + legacy week_date cleanup (only rows that are not a Monday and were not
--     produced by refresh_inflation_metrics)
ALTER TABLE public.inflation_metrics ADD COLUMN IF NOT EXISTS computed_by TEXT DEFAULT NULL;
ALTER TABLE public.inflation_metrics ALTER COLUMN ipca DROP NOT NULL;

DO $$
DECLARE
  v_removed INTEGER;
BEGIN
  DELETE FROM public.inflation_metrics
  WHERE EXTRACT(ISODOW FROM week_date) <> 1
    AND computed_by IS DISTINCT FROM 'refresh_inflation_metrics';
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  RAISE NOTICE 'inflation_metrics: % linha(s) com week_date legado (nao segunda-feira) removida(s)', v_removed;
END $$;

-- 0c. Window helper with span_days
DROP FUNCTION IF EXISTS public._inflation_window(TIMESTAMPTZ, TIMESTAMPTZ, TEXT);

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

-- 0d. KPI cache table (readable by anon/authenticated, writable only via SECURITY DEFINER functions)
CREATE TABLE IF NOT EXISTS public.inflation_kpi_cache (
  region TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.inflation_kpi_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inflation_kpi_cache_read" ON public.inflation_kpi_cache;
CREATE POLICY "inflation_kpi_cache_read" ON public.inflation_kpi_cache
  FOR SELECT TO anon, authenticated USING (true);

REVOKE ALL ON public.inflation_kpi_cache FROM PUBLIC;
REVOKE ALL ON public.inflation_kpi_cache FROM anon;
REVOKE ALL ON public.inflation_kpi_cache FROM authenticated;
GRANT SELECT ON public.inflation_kpi_cache TO anon, authenticated;

-- 0e. Internal payload computation (no EXECUTE for anon/authenticated).
-- Coverage rule: "normal" only when span_days >= 70% of the nominal window (7d -> 5, 30d -> 21,
-- 365d -> 255); otherwise flagged partial. Annual KPI with span < 30 days has no number.
CREATE OR REPLACE FUNCTION public._compute_inflation_kpi_payload(p_region TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  w1 RECORD; w2 RECORD;
  m1 RECORD; m2 RECORD;
  y1 RECORD; y2 RECORD;
  v_annual NUMERIC;
  v_annual_delta NUMERIC;
  v_newest TIMESTAMPTZ;
BEGIN
  SELECT * INTO w1 FROM public._inflation_window(v_now - INTERVAL '7 days', v_now, p_region);
  SELECT * INTO w2 FROM public._inflation_window(v_now - INTERVAL '14 days', v_now - INTERVAL '7 days', p_region);
  SELECT * INTO m1 FROM public._inflation_window(v_now - INTERVAL '30 days', v_now, p_region);
  SELECT * INTO m2 FROM public._inflation_window(v_now - INTERVAL '60 days', v_now - INTERVAL '30 days', p_region);
  SELECT * INTO y1 FROM public._inflation_window(v_now - INTERVAL '365 days', v_now, p_region);
  SELECT * INTO y2 FROM public._inflation_window(v_now - INTERVAL '730 days', v_now - INTERVAL '365 days', p_region);

  v_annual := CASE WHEN y1.value IS NOT NULL AND COALESCE(y1.span_days, 0) >= 30 THEN y1.value END;
  v_annual_delta := CASE WHEN v_annual IS NOT NULL AND y2.value IS NOT NULL THEN ROUND(y1.value - y2.value, 4) END;

  SELECT MAX(h.scanned_at) INTO v_newest
  FROM public.chain_price_history h
  JOIN public.supermarket_chains sc ON sc.id = h.chain_id
  WHERE p_region IS NULL OR p_region = '' OR p_region = 'Nacional' OR sc.coverage_region = p_region;

  RETURN jsonb_build_object(
    'weekly', w1.value,
    'weekly_delta', CASE WHEN w1.value IS NOT NULL AND w2.value IS NOT NULL THEN ROUND(w1.value - w2.value, 4) END,
    'weekly_samples', COALESCE(w1.samples, 0),
    'weekly_span_days', w1.span_days,
    'weekly_partial', (w1.value IS NOT NULL AND COALESCE(w1.span_days, 0) < 5),
    'monthly', m1.value,
    'monthly_delta', CASE WHEN m1.value IS NOT NULL AND m2.value IS NOT NULL THEN ROUND(m1.value - m2.value, 4) END,
    'monthly_samples', COALESCE(m1.samples, 0),
    'monthly_span_days', m1.span_days,
    'monthly_partial', (m1.value IS NOT NULL AND COALESCE(m1.span_days, 0) < 21),
    'annual', v_annual,
    'annual_delta', v_annual_delta,
    'annual_samples', COALESCE(y1.samples, 0),
    'annual_span_days', y1.span_days,
    'annual_partial', (v_annual IS NOT NULL AND COALESCE(y1.span_days, 0) < 255),
    'annual_insufficient', (y1.value IS NOT NULL AND COALESCE(y1.span_days, 0) < 30),
    'newest_observation', v_newest
  );
END;
$$;

-- 1. Cache-only KPI reader ------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_inflation_kpis(TEXT);

CREATE OR REPLACE FUNCTION public.get_inflation_kpis(p_region TEXT DEFAULT NULL)
RETURNS TABLE(
  weekly NUMERIC,
  weekly_delta NUMERIC,
  weekly_samples INTEGER,
  weekly_span_days NUMERIC,
  weekly_partial BOOLEAN,
  monthly NUMERIC,
  monthly_delta NUMERIC,
  monthly_samples INTEGER,
  monthly_span_days NUMERIC,
  monthly_partial BOOLEAN,
  annual NUMERIC,
  annual_delta NUMERIC,
  annual_samples INTEGER,
  annual_span_days NUMERIC,
  annual_partial BOOLEAN,
  annual_insufficient BOOLEAN,
  newest_observation TIMESTAMPTZ,
  computed_at TIMESTAMPTZ,
  from_cache BOOLEAN,
  is_stale BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := COALESCE(NULLIF(p_region, ''), 'Nacional');
  v_cached RECORD;
  v_payload JSONB;
  v_computed TIMESTAMPTZ;
BEGIN
  SELECT c.payload, c.computed_at INTO v_cached
  FROM public.inflation_kpi_cache c
  WHERE c.region = v_key;

  IF FOUND THEN
    -- Real cached value, even when old: the UI shows "desatualizado" instead of hiding the number
    v_payload := v_cached.payload;
    v_computed := v_cached.computed_at;
  ELSE
    v_payload := NULL; -- no cache row: NULLs, never zeros
    v_computed := NULL;
  END IF;

  weekly := (v_payload ->> 'weekly')::NUMERIC;
  weekly_delta := (v_payload ->> 'weekly_delta')::NUMERIC;
  weekly_samples := COALESCE((v_payload ->> 'weekly_samples')::INTEGER, 0);
  weekly_span_days := (v_payload ->> 'weekly_span_days')::NUMERIC;
  weekly_partial := COALESCE((v_payload ->> 'weekly_partial')::BOOLEAN, FALSE);
  monthly := (v_payload ->> 'monthly')::NUMERIC;
  monthly_delta := (v_payload ->> 'monthly_delta')::NUMERIC;
  monthly_samples := COALESCE((v_payload ->> 'monthly_samples')::INTEGER, 0);
  monthly_span_days := (v_payload ->> 'monthly_span_days')::NUMERIC;
  monthly_partial := COALESCE((v_payload ->> 'monthly_partial')::BOOLEAN, FALSE);
  annual := (v_payload ->> 'annual')::NUMERIC;
  annual_delta := (v_payload ->> 'annual_delta')::NUMERIC;
  annual_samples := COALESCE((v_payload ->> 'annual_samples')::INTEGER, 0);
  annual_span_days := (v_payload ->> 'annual_span_days')::NUMERIC;
  annual_partial := COALESCE((v_payload ->> 'annual_partial')::BOOLEAN, FALSE);
  annual_insufficient := COALESCE((v_payload ->> 'annual_insufficient')::BOOLEAN, FALSE);
  newest_observation := (v_payload ->> 'newest_observation')::TIMESTAMPTZ;
  computed_at := v_computed;
  from_cache := (v_payload IS NOT NULL);
  is_stale := (v_computed IS NOT NULL AND v_computed < now() - INTERVAL '36 hours');

  RETURN NEXT;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_inflation_kpis(TEXT) TO anon, authenticated;

-- _compute_inflation_kpi_payload stays internal: no EXECUTE for anon/authenticated (re-asserted)
REVOKE ALL ON FUNCTION public._compute_inflation_kpi_payload(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._compute_inflation_kpi_payload(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public._compute_inflation_kpi_payload(TEXT) FROM authenticated;

-- 2. Divisible cache refresh --------------------------------------------------------------------------
-- 2a. Recompute ONE region per call (admin only, SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.refresh_inflation_kpi_cache_region(p_region TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ok BOOLEAN;
  v_key TEXT := COALESCE(NULLIF(p_region, ''), 'Nacional');
  v_payload JSONB;
BEGIN
  SELECT public.has_min_role('admin') INTO v_ok;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden: apenas Admin e Master Admin podem atualizar o cache de KPIs';
  END IF;

  v_payload := public._compute_inflation_kpi_payload(v_key);

  INSERT INTO public.inflation_kpi_cache (region, payload, computed_at)
  VALUES (v_key, v_payload, now())
  ON CONFLICT (region) DO UPDATE
  SET payload = EXCLUDED.payload, computed_at = EXCLUDED.computed_at;

  RETURN jsonb_build_object('region', v_key, 'ok', TRUE);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_inflation_kpi_cache_region(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_inflation_kpi_cache_region(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.refresh_inflation_kpi_cache_region(TEXT) TO authenticated;

-- 2b. refresh_inflation_kpi_cache(): only lists the regions; the client calls them one at a time
DROP FUNCTION IF EXISTS public.refresh_inflation_kpi_cache();

CREATE OR REPLACE FUNCTION public.refresh_inflation_kpi_cache()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ok BOOLEAN;
  v_regions JSONB;
BEGIN
  SELECT public.has_min_role('admin') INTO v_ok;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden: apenas Admin e Master Admin podem atualizar o cache de KPIs';
  END IF;

  SELECT COALESCE(jsonb_agg(r ORDER BY (r <> 'Nacional'), r), '[]'::jsonb)
  INTO v_regions
  FROM (
    SELECT 'Nacional'::TEXT AS r
    UNION
    SELECT DISTINCT sc.coverage_region
    FROM public.supermarket_chains sc
    WHERE sc.coverage_region IS NOT NULL
      AND sc.coverage_region <> ''
  ) x;

  RETURN jsonb_build_object('regions', v_regions);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_inflation_kpi_cache() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_inflation_kpi_cache() FROM anon;
GRANT EXECUTE ON FUNCTION public.refresh_inflation_kpi_cache() TO authenticated;

-- 3. refresh_inflation_metrics: no ineffective SET LOCAL; batched backfill via p_start_week --------------
-- p_weeks default 3 (last 3 weeks). For a backfill the client passes p_start_week (a Monday) and
-- p_weeks (e.g. 13) and walks forward, one batch per call:
--   batch 1: p_start_week = <Monday 104 weeks ago>,        p_weeks = 13
--   batch 2: p_start_week = <batch 1 start + 13 weeks>,    p_weeks = 13   ... until the current week.
DROP FUNCTION IF EXISTS public.refresh_inflation_metrics(INTEGER);

CREATE OR REPLACE FUNCTION public.refresh_inflation_metrics(
  p_weeks INTEGER DEFAULT 3,
  p_start_week DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ok BOOLEAN;
  v_weeks INTEGER := LEAST(GREATEST(COALESCE(p_weeks, 3), 1), 104);
  v_last_monday DATE := date_trunc('week', now())::DATE;
  v_first DATE;
  v_last DATE;
  v_monday DATE;
  v_res RECORD;
  v_written INTEGER := 0;
  v_unchanged INTEGER := 0;
  v_skipped INTEGER := 0;
  v_rows INTEGER;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_has_history BOOLEAN;
BEGIN
  SELECT public.has_min_role('admin') INTO v_ok;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden: apenas Admin e Master Admin podem atualizar as métricas de inflação';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.chain_price_history LIMIT 1) INTO v_has_history;
  IF NOT v_has_history THEN
    RETURN jsonb_build_object('weeks_written', 0, 'weeks_unchanged', 0, 'weeks_skipped', 0,
                              'weeks_requested', v_weeks, 'reason', 'sem histórico de preços');
  END IF;

  IF p_start_week IS NULL THEN
    v_first := v_last_monday - ((v_weeks - 1) * 7);
    v_last := v_last_monday;
  ELSE
    v_first := date_trunc('week', p_start_week)::DATE;
    v_last := LEAST(v_first + ((v_weeks - 1) * 7), v_last_monday);
  END IF;

  v_monday := v_first;
  WHILE v_monday <= v_last LOOP
    v_start := v_monday::TIMESTAMP AT TIME ZONE 'UTC';
    v_end := LEAST(v_start + INTERVAL '7 days', now());
    IF v_end > v_start THEN
      SELECT * INTO v_res FROM public._inflation_window(v_start, v_end, NULL);
      IF v_res.value IS NOT NULL AND v_res.samples > 0 THEN
        INSERT INTO public.inflation_metrics (week_date, week_label, inflacao, ipca, produtos, computed_by)
        VALUES (
          v_monday,
          to_char(v_monday, 'DD/MM'),
          ROUND(v_res.value, 2),
          NULL,
          v_res.samples,
          'refresh_inflation_metrics'
        )
        ON CONFLICT (week_date) DO UPDATE
        SET inflacao = EXCLUDED.inflacao,
            week_label = EXCLUDED.week_label,
            produtos = EXCLUDED.produtos,
            computed_by = EXCLUDED.computed_by
        -- Never replace a week by a weaker (fewer samples) recomputation, and skip no-op rewrites
        WHERE (public.inflation_metrics.produtos IS NULL OR public.inflation_metrics.produtos <= EXCLUDED.produtos)
          AND (public.inflation_metrics.inflacao IS DISTINCT FROM EXCLUDED.inflacao
               OR public.inflation_metrics.produtos IS DISTINCT FROM EXCLUDED.produtos
               OR public.inflation_metrics.computed_by IS DISTINCT FROM EXCLUDED.computed_by);
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows > 0 THEN
          v_written := v_written + 1;
        ELSE
          v_unchanged := v_unchanged + 1;
        END IF;
      ELSE
        v_skipped := v_skipped + 1;
      END IF;
    END IF;
    v_monday := v_monday + 7;
  END LOOP;

  RETURN jsonb_build_object(
    'weeks_written', v_written,
    'weeks_unchanged', v_unchanged,
    'weeks_skipped', v_skipped,
    'weeks_requested', v_weeks,
    'start_week', v_first,
    'end_week', v_last
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_inflation_metrics(INTEGER, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_inflation_metrics(INTEGER, DATE) FROM anon;
GRANT EXECUTE ON FUNCTION public.refresh_inflation_metrics(INTEGER, DATE) TO authenticated;
