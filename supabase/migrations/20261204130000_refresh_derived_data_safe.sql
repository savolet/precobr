-- Torna refresh_scan_derived_data() segura e a agenda por cron.
--
-- DIAGNÓSTICO (04/12): scores de competitividade e alertas de cartel pararam em 11/10. A função funciona (rodada manual
-- devolveu competitiveness_rows=449, cartel_alerts_added=1), mas a varredura semanal a chama como 'authenticated', cujo
-- statement_timeout é de 8 s; o erro vai só para o log da Edge Function. Pelo pg_cron (papel postgres) não há esse limite.
--
-- MUDANÇAS NA FUNÇÃO (resto idêntico: scores de competitividade e alertas de cartel):
--   * REMOVIDO o DELETE em chain_price_history ("sementes anteriores à 1ª varredura real"): ele apaga todo histórico anterior
--     a MIN(scanned_at) de chain_prices; só era inofensivo porque ainda existe uma linha antiga (31/10). Se ela for
--     atualizada, o histórico inteiro some. A limpeza de seed já não é necessária.
--   * REMOVIDO o bloco de anomalias 'scan_jump': as anomalias agora vêm de detect_price_anomalies() (robust_z) e o bloco
--     antigo duplicaria os mesmos saltos com outro método.
--   * statement_timeout de 10 min na própria função.
-- CRON: 'refresh-derived-data' diariamente às 18:50 UTC (depois da coleta e da detecção de anomalias das 18:30).
--
-- ACCEPTANCE: select * from cron.job where jobname = 'refresh-derived-data';
--             (após 18:50 UTC) select * from cron_job_log where job = 'refresh_scan_derived_data' order by ran_at desc limit 1;
-- ROLLBACK:   select cron.unschedule('refresh-derived-data');
--             e recriar a função com a definição de supabase/migrations/20261021090000_fix_chain_prices_upsert_realtime.sql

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

  -- (anomalias: agora geradas por detect_price_anomalies(), método robust_z; este bloco foi removido)

  RETURN jsonb_build_object(
    'refreshed', true,
    'competitiveness_rows', v_scores,
    'cartel_alerts_added', v_cartel,
    'anomalies_added', v_anom
  );
END;
$function$;


DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-derived-data') THEN
    PERFORM cron.unschedule('refresh-derived-data');
  END IF;
  PERFORM cron.schedule(
    'refresh-derived-data',
    '50 18 * * *',
    $cron$
    set statement_timeout = '10min';
    with r as (select public.refresh_scan_derived_data() as res)
    insert into public.cron_job_log (job, result)
    select 'refresh_scan_derived_data', res from r;
    $cron$
  );
END;
$$;
