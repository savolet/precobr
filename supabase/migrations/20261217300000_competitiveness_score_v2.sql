-- Score de competitividade v2 (ver comentário no bloco). Só o trecho do score muda; o resto da função é igual ao ao vivo.
CREATE OR REPLACE FUNCTION public.refresh_scan_derived_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10min'
AS $function$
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

  -- ── Competitiveness scores (per chain x state x category) ─────────────────
  -- score = 100 means the chain has the lowest average price index for the
  -- products it shares with other chains. Index = chain price / product mean price.
  -- Índice de preço por rede (v2, 17/12/2026): preço da rede / média do MESMO produto nas redes que o vendem.
  --  * só preços em estoque e lidos nos últimos 14 dias; produto em 3+ redes; relação fora de 0,4-2,5 descartada
  --  * rede só entra no ranking com produtos comparáveis suficientes (30 no geral, 10 por categoria/estado)
  --    — antes uma rede com 13 produtos (índice 2,89) tirava 0 e comprimia a escala de todas as outras
  --  * score ABSOLUTO: 50 = preço igual à média das redes; +2,5 pontos para cada 1% abaixo da média (0 a 100)
  --    — antes era min-max (melhor=100, pior=0 sempre), que exagera diferenças de 1% como se fossem enormes
  DELETE FROM public.chain_competitiveness_scores;

  WITH base AS (
    SELECT cp.product_id,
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
      AND cp.scanned_at >= now() - INTERVAL '14 days'
      AND cp.url ~* '^https?://[^/]+/.+'
  ), shared AS (
    SELECT * FROM base
    WHERE prod_chains >= 3 AND prod_mean > 0 AND price / prod_mean BETWEEN 0.4 AND 2.5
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
    HAVING COUNT(DISTINCT product_id) >= CASE WHEN category = 'ALL' AND state_code = 'ALL' THEN 30 ELSE 10 END
  ), ranked AS (
    SELECT a.*,
           RANK() OVER (PARTITION BY state_code, category ORDER BY idx ASC) AS rk,
           COUNT(*) OVER (PARTITION BY state_code, category) AS total
    FROM agg a
  )
  INSERT INTO public.chain_competitiveness_scores
    (chain_name, state_code, category, score, avg_price, min_price, max_price,
     product_count, rank_position, rank_total, computed_at, period_start, period_end)
  SELECT chain_name, state_code, category,
         ROUND(GREATEST(0, LEAST(100, 50 - (idx - 1) * 250))::numeric, 2),
         avg_p, min_p, max_p, n_products, rk, total,
         now(), now() - INTERVAL '14 days', now()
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

  -- (anomalias: agora geradas por detect_price_anomalies(), método robust_z; este bloco foi removido)

  RETURN jsonb_build_object(
    'refreshed', true,
    'competitiveness_rows', v_scores,
    'cartel_alerts_added', v_cartel,
    'anomalies_added', v_anom
  );
END;
$function$;
