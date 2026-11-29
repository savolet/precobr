-- Fix: scans could never save prices because chain_prices had no unique key
-- matching upsert(onConflict: 'product_id,chain_id'). Also publishes the scan
-- tables to Realtime so open screens refresh as soon as a scan writes data.

-- 1. Remove duplicate (product_id, chain_id) rows, keeping the most recent one
DELETE FROM public.chain_prices cp
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY product_id, chain_id
           ORDER BY scanned_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
         ) AS rn
  FROM public.chain_prices
) d
WHERE cp.id = d.id
  AND d.rn > 1;

-- 2. Unique key required by ON CONFLICT (product_id, chain_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_chain_prices_product_chain
  ON public.chain_prices (product_id, chain_id);

-- 3. Make sure the edge functions (service role) can write everything they touch
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_prices TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_runs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inflation_metrics TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supermarket_chains TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_chain_results TO service_role;

-- 4. Realtime publication for the tables that screens listen to
DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'scan_runs',
      'chain_prices',
      'inflation_metrics',
      'products',
      'supermarket_chains',
      'scan_chain_results'
    ]
    LOOP
      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = t
      ) AND NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        EXCEPTION WHEN OTHERS THEN
          RAISE NOTICE 'Could not add % to realtime: %', t, SQLERRM;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

-- 5. Runs left in "running" for more than 30 minutes were killed by the edge
--    function time limit: close them so monitors stop showing a stuck scan.
DO $$
BEGIN
  BEGIN
    UPDATE public.scan_runs
       SET run_status = 'failed'
     WHERE run_status = 'running'
       AND created_at < NOW() - INTERVAL '30 minutes';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not close stale runs: %', SQLERRM;
  END;
END $$;

-- 6. Helper the app/edge functions can call to close stale runs
CREATE OR REPLACE FUNCTION public.close_stale_scan_runs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  UPDATE public.scan_runs
     SET run_status = 'failed'
   WHERE run_status = 'running'
     AND created_at < NOW() - INTERVAL '30 minutes';
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.supermarket_chains
     SET scan_status = 'error'
   WHERE scan_status::text = 'running';

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.close_stale_scan_runs() TO authenticated, service_role;

-- 7. Derived screens (competitiveness score, cartel alerts, anomalies) recomputed from
--    real chain_prices after every scan. Called by the edge functions via RPC.
CREATE OR REPLACE FUNCTION public.refresh_scan_derived_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scores   INTEGER := 0;
  v_cartel   INTEGER := 0;
  v_anom     INTEGER := 0;
  v_has_real BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.chain_prices WHERE url ~* '^https?://[^/]+/.+'
  ) INTO v_has_real;

  IF NOT v_has_real THEN
    RETURN jsonb_build_object('refreshed', false, 'reason', 'no real scanned prices yet');
  END IF;

  -- Seed rows (bare homepage URL) are not real history: keep only snapshots of products/chains
  -- whose current price came from a real store page, and only from the first real scan on.
  DELETE FROM public.chain_price_history h
  WHERE h.scanned_at < (
    SELECT MIN(scanned_at) FROM public.chain_prices WHERE url ~* '^https?://[^/]+/.+'
  );

  -- ── Competitiveness scores (per chain x state x category) ─────────────────
  -- score = 100 means the chain has the lowest average price index for the
  -- products it shares with other chains. Index = chain price / product mean price.
  DELETE FROM public.chain_competitiveness_scores;

  WITH base AS (
    SELECT cp.product_id,
           cp.chain_id,
           sc.name AS chain_name,
           COALESCE(NULLIF(sc.state, ''), 'ALL') AS st,
           COALESCE(NULLIF(p.category, ''), 'Outros') AS cat,
           cp.price,
           AVG(cp.price) OVER (PARTITION BY cp.product_id) AS prod_mean,
           COUNT(*) OVER (PARTITION BY cp.product_id) AS prod_chains
    FROM public.chain_prices cp
    JOIN public.supermarket_chains sc ON sc.id = cp.chain_id
    JOIN public.products p ON p.id = cp.product_id
    WHERE cp.in_stock = true
      AND cp.price > 0
      AND cp.url ~* '^https?://[^/]+/.+'
  ), shared AS (
    SELECT * FROM base WHERE prod_chains >= 2 AND prod_mean > 0
  ), scopes AS (
    SELECT chain_name, 'ALL'::TEXT AS state_code, cat AS category, price, prod_mean, product_id FROM shared
    UNION ALL
    SELECT chain_name, 'ALL', 'ALL', price, prod_mean, product_id FROM shared
    UNION ALL
    SELECT chain_name, st, cat, price, prod_mean, product_id FROM shared WHERE st <> 'ALL'
    UNION ALL
    SELECT chain_name, st, 'ALL', price, prod_mean, product_id FROM shared WHERE st <> 'ALL'
  ), agg AS (
    SELECT chain_name, state_code, category,
           AVG(price / prod_mean) AS idx,
           ROUND(AVG(price)::numeric, 2) AS avg_p,
           MIN(price) AS min_p,
           MAX(price) AS max_p,
           COUNT(DISTINCT product_id) AS n_products
    FROM scopes
    GROUP BY chain_name, state_code, category
  ), ranked AS (
    SELECT a.*,
           RANK() OVER (PARTITION BY state_code, category ORDER BY idx ASC) AS rk,
           COUNT(*) OVER (PARTITION BY state_code, category) AS total,
           MIN(idx) OVER (PARTITION BY state_code, category) AS best_idx,
           MAX(idx) OVER (PARTITION BY state_code, category) AS worst_idx
    FROM agg a
  )
  INSERT INTO public.chain_competitiveness_scores
    (chain_name, state_code, category, score, avg_price, min_price, max_price,
     product_count, rank_position, rank_total, computed_at, period_start, period_end)
  SELECT chain_name, state_code, category,
         ROUND(
           CASE WHEN worst_idx = best_idx THEN 100
                ELSE 100 - ((idx - best_idx) / NULLIF(worst_idx - best_idx, 0)) * 100
           END::numeric, 2),
         avg_p, min_p, max_p, n_products, rk, total,
         now(), now() - INTERVAL '30 days', now()
  FROM ranked;
  GET DIAGNOSTICS v_scores = ROW_COUNT;

  -- ── Cartel alerts: 3+ chains raised the same product >= 5% in the last 3 days ──
  DELETE FROM public.cartel_alerts WHERE status = 'open' AND notes IS NULL;

  WITH raised AS (
    SELECT cp.product_id,
           p.name AS product_name,
           p.category,
           sc.name AS chain_name,
           cp.price AS price_after,
           cp.price_change,
           cp.scanned_at,
           ROUND((cp.price / (1 + cp.price_change / 100.0))::numeric, 2) AS price_before
    FROM public.chain_prices cp
    JOIN public.products p ON p.id = cp.product_id
    JOIN public.supermarket_chains sc ON sc.id = cp.chain_id
    WHERE cp.price_change >= 5
      AND cp.scanned_at >= now() - INTERVAL '3 days'
      AND cp.url ~* '^https?://[^/]+/.+'
  ), grouped AS (
    SELECT product_id, product_name, category,
           ARRAY_AGG(DISTINCT chain_name) AS chains,
           COUNT(DISTINCT chain_name) AS n,
           ROUND(AVG(price_before), 2) AS pb,
           ROUND(AVG(price_after)::numeric, 2) AS pa,
           ROUND(AVG(price_change)::numeric, 2) AS pct,
           MIN(scanned_at) AS first_at,
           MAX(scanned_at) AS last_at
    FROM raised
    GROUP BY product_id, product_name, category
    HAVING COUNT(DISTINCT chain_name) >= 3
  )
  INSERT INTO public.cartel_alerts
    (product_id, product_name, category, chains_involved, chain_count, price_before, price_after,
     pct_change, time_window_minutes, first_change_at, last_change_at, state_code, severity, status)
  SELECT g.product_id, g.product_name, g.category, g.chains, g.n::int, g.pb, g.pa, g.pct,
         GREATEST(1, (EXTRACT(EPOCH FROM (g.last_at - g.first_at)) / 60)::int),
         g.first_at, g.last_at, 'ALL',
         CASE WHEN g.n >= 5 OR g.pct >= 20 THEN 'critical'
              WHEN g.n >= 4 OR g.pct >= 12 THEN 'high'
              ELSE 'medium' END,
         'open'
  FROM grouped g
  WHERE NOT EXISTS (
    SELECT 1 FROM public.cartel_alerts ca
    WHERE ca.product_id = g.product_id AND ca.created_at >= now() - INTERVAL '3 days'
  );
  GET DIAGNOSTICS v_cartel = ROW_COUNT;

  -- ── Anomalies: chain price jumped >= 15% vs the product average of the other chains ──
  INSERT INTO public.anomaly_detections
    (product_id, chain_id, detected_at, current_price, baseline_price, seasonal_expected_price,
     pct_deviation, z_score, severity, anomaly_status, detection_method, notes)
  SELECT x.product_id, x.chain_id, x.scanned_at, x.price,
         ROUND(x.prev_price::numeric, 2), ROUND(x.peer_avg::numeric, 2),
         ROUND(((x.price - x.prev_price) / x.prev_price * 100)::numeric, 4),
         NULL,
         CASE WHEN (x.price - x.prev_price) / x.prev_price >= 0.5 THEN 'critical'
              WHEN (x.price - x.prev_price) / x.prev_price >= 0.3 THEN 'high'
              WHEN (x.price - x.prev_price) / x.prev_price >= 0.2 THEN 'medium'
              ELSE 'low' END::public.anomaly_severity,
         'open'::public.anomaly_status,
         'scan_jump',
         'Variação detectada automaticamente na última varredura'
  FROM (
    SELECT cp.product_id, cp.chain_id, cp.price, cp.scanned_at,
           (cp.price / (1 + cp.price_change / 100.0)) AS prev_price,
           AVG(cp.price) OVER (PARTITION BY cp.product_id) AS peer_avg
    FROM public.chain_prices cp
    WHERE cp.price_change >= 15
      AND cp.scanned_at >= now() - INTERVAL '2 days'
      AND cp.url ~* '^https?://[^/]+/.+'
  ) x
  WHERE x.prev_price > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.anomaly_detections a
      WHERE a.product_id = x.product_id AND a.chain_id = x.chain_id
        AND a.detected_at >= now() - INTERVAL '2 days'
    );
  GET DIAGNOSTICS v_anom = ROW_COUNT;

  RETURN jsonb_build_object(
    'refreshed', true,
    'competitiveness_rows', v_scores,
    'cartel_alerts_added', v_cartel,
    'anomalies_added', v_anom
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.refresh_scan_derived_data() TO authenticated, service_role;
GRANT INSERT, DELETE, UPDATE, SELECT ON public.chain_competitiveness_scores TO service_role;
GRANT INSERT, DELETE, UPDATE, SELECT ON public.cartel_alerts TO service_role;
GRANT INSERT, DELETE, UPDATE, SELECT ON public.anomaly_detections TO service_role;

-- 8. Price history: chain_prices keeps ONE current row per product/chain, so every
--    scan write is also appended to chain_price_history (used by trend/history charts).
CREATE TABLE IF NOT EXISTS public.chain_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  chain_id TEXT NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  price NUMERIC(10,2) NOT NULL,
  in_stock BOOLEAN NOT NULL DEFAULT true,
  price_change NUMERIC(6,2),
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cph_product_scanned ON public.chain_price_history(product_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_cph_scanned ON public.chain_price_history(scanned_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cph_product_chain_scanned
  ON public.chain_price_history(product_id, chain_id, scanned_at);

ALTER TABLE public.chain_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_chain_price_history" ON public.chain_price_history;
CREATE POLICY "public_read_chain_price_history"
ON public.chain_price_history FOR SELECT TO public USING (true);

GRANT SELECT ON public.chain_price_history TO anon;
GRANT SELECT ON public.chain_price_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_price_history TO service_role;

CREATE OR REPLACE FUNCTION public.append_chain_price_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.chain_price_history (product_id, chain_id, price, in_stock, price_change, scanned_at)
  VALUES (NEW.product_id, NEW.chain_id, NEW.price, NEW.in_stock, NEW.price_change, COALESCE(NEW.scanned_at, now()))
  ON CONFLICT (product_id, chain_id, scanned_at) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_prices_history ON public.chain_prices;
CREATE TRIGGER trg_chain_prices_history
AFTER INSERT OR UPDATE OF price, scanned_at ON public.chain_prices
FOR EACH ROW EXECUTE FUNCTION public.append_chain_price_history();

-- Backfill: existing current rows become the first snapshot
INSERT INTO public.chain_price_history (product_id, chain_id, price, in_stock, price_change, scanned_at)
SELECT product_id, chain_id, price, in_stock, price_change, COALESCE(scanned_at, now())
FROM public.chain_prices
ON CONFLICT (product_id, chain_id, scanned_at) DO NOTHING;
