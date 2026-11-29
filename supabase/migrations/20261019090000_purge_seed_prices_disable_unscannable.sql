-- Step 5: real scan data only.
--  * disables chains that cannot be scanned from their own site
--  * removes seeded chain_prices / scan_runs / inflation_metrics / cesta_basica_chain_prices
--  * clears invented aggregate values on products that have no real price
-- Seed data is only removed once real scan data exists, so the app is never left blank.
-- The same logic is exposed as admin-only RPCs (public.disable_unscannable_chains,
-- public.purge_seed_price_data) so it can be re-run after the first real scan.

-- ── 0. Helper: does real (store-scanned) data exist? ─────────────────────────
-- A real chain_prices row links to a product page on the store (path beyond "/").
-- Seeded rows carry a bare homepage URL or no URL at all.
CREATE OR REPLACE FUNCTION public.is_real_price_url(p_url TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_url IS NOT NULL
     AND p_url ~* '^https?://[^/]+/.+'
$$;

CREATE OR REPLACE FUNCTION public.is_real_scan_run_id(p_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_id LIKE 'scan-auto-%' OR p_id LIKE 'daily-%' OR p_id LIKE 'scan-manual-%'
$$;

-- ── 1. Disable chains that cannot be scanned ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.disable_unscannable_chains_internal()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
  v_step  INTEGER := 0;
BEGIN
  -- 1a. No store site / scraper configured at all
  WITH no_site AS (
    SELECT sc.id
    FROM public.supermarket_chains sc
    LEFT JOIN public.chain_store_configs cfg ON cfg.chain_id = sc.id
    WHERE sc.enabled = true
      AND (cfg.chain_id IS NULL
           OR cfg.scraper_type = 'none'
           OR cfg.store_url IS NULL
           OR btrim(cfg.store_url) = '')
  ), upd_cfg AS (
    UPDATE public.chain_store_configs c
       SET is_active = false,
           notes = COALESCE(NULLIF(c.notes, ''), 'Desativada: sem catálogo online público para varredura')
      FROM no_site n
     WHERE c.chain_id = n.id
    RETURNING c.chain_id
  )
  UPDATE public.supermarket_chains sc
     SET enabled = false,
         scan_status = 'error',
         updated_at = CURRENT_TIMESTAMP
    FROM no_site n
   WHERE sc.id = n.id;
  GET DIAGNOSTICS v_step = ROW_COUNT;
  v_count := v_count + v_step;

  -- 1b. Store site exists but every recorded scan returned zero products
  --     (blocked / unreachable): at least 3 recorded results and never any data.
  WITH never_worked AS (
    SELECT r.chain_id
    FROM public.scan_chain_results r
    JOIN public.supermarket_chains sc ON sc.id = r.chain_id AND sc.enabled = true
    WHERE public.is_real_scan_run_id(r.run_id)
    GROUP BY r.chain_id
    HAVING COUNT(*) >= 3
       AND COALESCE(SUM(r.products_found), 0) = 0
  ), upd_cfg AS (
    UPDATE public.chain_store_configs c
       SET is_active = false,
           notes = COALESCE(NULLIF(c.notes, ''), 'Desativada: loja bloqueou ou não retornou produtos em varreduras reais')
      FROM never_worked n
     WHERE c.chain_id = n.chain_id
    RETURNING c.chain_id
  )
  UPDATE public.supermarket_chains sc
     SET enabled = false,
         scan_status = 'error',
         updated_at = CURRENT_TIMESTAMP
    FROM never_worked n
   WHERE sc.id = n.chain_id;
  GET DIAGNOSTICS v_step = ROW_COUNT;
  v_count := v_count + v_step;

  RETURN v_count;
END;
$$;

-- ── 2. Purge seeded data (only when real scan data exists) ───────────────────
CREATE OR REPLACE FUNCTION public.purge_seed_price_data_internal()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_real        BOOLEAN;
  v_first_real_scan TIMESTAMPTZ;
  v_prices          INTEGER := 0;
  v_runs            INTEGER := 0;
  v_metrics         INTEGER := 0;
  v_cesta           INTEGER := 0;
  v_products_reset  INTEGER := 0;
  v_products_recalc INTEGER := 0;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.chain_prices WHERE public.is_real_price_url(url)
  ) INTO v_has_real;

  IF NOT v_has_real THEN
    RETURN jsonb_build_object(
      'purged', false,
      'reason', 'Ainda não há preços reais varridos. Execute uma varredura e rode novamente.'
    );
  END IF;

  SELECT MIN(scanned_at) INTO v_first_real_scan
  FROM public.chain_prices
  WHERE public.is_real_price_url(url);

  -- 2a. Seeded chain_prices (bare homepage URL or none)
  DELETE FROM public.chain_prices WHERE NOT public.is_real_price_url(url);
  GET DIAGNOSTICS v_prices = ROW_COUNT;

  -- 2b. Seeded scan_runs (cascades to scan_chain_results)
  DELETE FROM public.scan_runs WHERE NOT public.is_real_scan_run_id(id);
  GET DIAGNOSTICS v_runs = ROW_COUNT;

  -- 2c. inflation_metrics for weeks that have no real scan run
  DELETE FROM public.inflation_metrics m
  WHERE NOT EXISTS (
    SELECT 1 FROM public.scan_runs r
    WHERE public.is_real_scan_run_id(r.id)
      AND r.run_date = m.week_date
  );
  GET DIAGNOSTICS v_metrics = ROW_COUNT;

  -- 2d. Seeded cesta básica prices (written before the first real scan)
  DELETE FROM public.cesta_basica_chain_prices
  WHERE scanned_at IS NULL OR scanned_at < v_first_real_scan;
  GET DIAGNOSTICS v_cesta = ROW_COUNT;

  -- 2e. Products that now have no real price: clear the invented values
  UPDATE public.products p
     SET avg_price = NULL,
         weekly_change = NULL,
         monthly_change = NULL,
         yearly_change = NULL,
         min_price = NULL,
         max_price = NULL,
         cheapest_chain = NULL,
         most_expensive_chain = NULL,
         price_spread = NULL,
         scan_count = 0
   WHERE NOT EXISTS (SELECT 1 FROM public.chain_prices cp WHERE cp.product_id = p.id);
  GET DIAGNOSTICS v_products_reset = ROW_COUNT;

  -- 2f. Products that still have real prices: recompute aggregates from them.
  --     Period changes (monthly/yearly) cannot be derived from a single scan, so they are cleared.
  WITH agg AS (
    SELECT cp.product_id,
           ROUND(AVG(cp.price)::numeric, 2) AS avg_p,
           MIN(cp.price) AS min_p,
           MAX(cp.price) AS max_p,
           (ARRAY_AGG(cp.chain_id ORDER BY cp.price ASC))[1]  AS cheap_id,
           (ARRAY_AGG(cp.chain_id ORDER BY cp.price DESC))[1] AS pricey_id
    FROM public.chain_prices cp
    WHERE cp.in_stock = true
    GROUP BY cp.product_id
  )
  UPDATE public.products p
     SET avg_price = agg.avg_p,
         min_price = agg.min_p,
         max_price = agg.max_p,
         price_spread = CASE WHEN agg.min_p > 0
                             THEN ROUND(((agg.max_p - agg.min_p) / agg.min_p * 100)::numeric, 2)
                             ELSE NULL END,
         cheapest_chain = (SELECT name FROM public.supermarket_chains WHERE id = agg.cheap_id),
         most_expensive_chain = (SELECT name FROM public.supermarket_chains WHERE id = agg.pricey_id),
         monthly_change = NULL,
         yearly_change = NULL,
         scan_count = (SELECT COUNT(*) FROM public.chain_prices x WHERE x.product_id = p.id)
    FROM agg
   WHERE agg.product_id = p.id;
  GET DIAGNOSTICS v_products_recalc = ROW_COUNT;

  RETURN jsonb_build_object(
    'purged', true,
    'chain_prices_removed', v_prices,
    'scan_runs_removed', v_runs,
    'inflation_metrics_removed', v_metrics,
    'cesta_prices_removed', v_cesta,
    'products_cleared', v_products_reset,
    'products_recalculated', v_products_recalc
  );
END;
$$;

-- ── 3. Admin-only RPC wrappers ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.disable_unscannable_chains()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Permissão negada' USING ERRCODE = '42501';
  END IF;
  RETURN public.disable_unscannable_chains_internal();
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_seed_price_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Permissão negada' USING ERRCODE = '42501';
  END IF;
  RETURN public.purge_seed_price_data_internal();
END;
$$;

REVOKE ALL ON FUNCTION public.disable_unscannable_chains_internal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_seed_price_data_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disable_unscannable_chains() TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_seed_price_data() TO authenticated;

-- ── 4. Run once now (safe: purge is a no-op until real prices exist) ─────────
DO $$
DECLARE
  v_disabled INTEGER;
  v_result   JSONB;
BEGIN
  v_disabled := public.disable_unscannable_chains_internal();
  RAISE NOTICE 'Chains disabled: %', v_disabled;
  v_result := public.purge_seed_price_data_internal();
  RAISE NOTICE 'Seed purge result: %', v_result;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Step 5 cleanup skipped: %', SQLERRM;
END $$;
