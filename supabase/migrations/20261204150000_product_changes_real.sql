-- Variações de preço dos produtos com base REAL.
--
-- Problema (verificado em 04/12): products.monthly_change e yearly_change vinham do seed do cadastro (26 e 38 valores
-- distintos, média ~+2,5% mensal e ~+10% anual para TODOS os produtos) e nada os recalculava; só weekly_change vem das
-- varreduras. Telas de marcas, painel, top movers, detalhe do produto, exportações e a API mostravam isso como real.
--
-- O que esta migração faz:
--   * refresh_product_changes():
--       - monthly_change = MEDIANA, entre as séries do produto (rede + item da loja), da variação entre o preço atual
--         (últimos 3 dias) e a mediana de 25 a 35 dias atrás no histórico; séries com variação acima de 60% são descartadas
--         (ruído de casamento de produto). Produto sem série comparável fica NULL (não 0);
--       - yearly_change = NULL para todos: um ano não pode ser medido com ~35 dias de histórico. Volta a ser calculado
--         quando houver histórico suficiente;
--       - weekly_change não é tocado (vem das varreduras).
--     Segurança: se menos de 20 produtos tiverem variação calculada, NÃO altera nada (retorna skipped).
--   * cron 'refresh-product-changes' diário às 19:20 UTC, com log em cron_job_log.
--
-- ACCEPTANCE: select refresh_product_changes();  -> {"refreshed": true, "products_with_monthly": N>=20, ...}
--             select count(*) filter (where monthly_change is not null), count(*) filter (where yearly_change is not null) from products;
-- ROLLBACK:   select cron.unschedule('refresh-product-changes'); drop function public.refresh_product_changes();
--             (os valores antigos eram o seed das migrações 202610130001xx_seed_3000_products_part*.sql)

CREATE OR REPLACE FUNCTION public.refresh_product_changes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_rows       integer;
  v_cleared_m  integer;
  v_cleared_y  integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular as variações';
  END IF;

  CREATE TEMP TABLE tmp_monthly ON COMMIT DROP AS
  -- BEGIN-QUERY
  WITH cur AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id, COALESCE(h.store_item_key, ''))
           h.product_id, h.chain_id, COALESCE(h.store_item_key, '') AS k, h.price
      FROM public.chain_price_history h
     WHERE h.price > 0 AND h.in_stock AND h.scanned_at >= now() - interval '3 days'
     ORDER BY h.product_id, h.chain_id, COALESCE(h.store_item_key, ''), h.scanned_at DESC
  ),
  prev AS (
    SELECT h.product_id, h.chain_id, COALESCE(h.store_item_key, '') AS k,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY h.price))::numeric AS price
      FROM public.chain_price_history h
     WHERE h.price > 0 AND h.in_stock
       AND h.scanned_at BETWEEN now() - interval '35 days' AND now() - interval '25 days'
     GROUP BY 1, 2, 3
  ),
  pc AS (
    SELECT c.product_id, (c.price / p.price - 1) * 100 AS pct
      FROM cur c JOIN prev p USING (product_id, chain_id, k)
     WHERE abs(c.price / p.price - 1) <= 0.6
  )
  SELECT product_id, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY pct))::numeric, 2) AS monthly
    FROM pc GROUP BY product_id
  -- END-QUERY
  ;

  SELECT count(*) INTO v_rows FROM tmp_monthly;
  IF v_rows < 20 THEN
    RETURN jsonb_build_object('refreshed', false, 'reason', 'poucos produtos com histórico comparável (' || v_rows || '); nada alterado');
  END IF;

  UPDATE public.products p SET monthly_change = t.monthly
    FROM tmp_monthly t WHERE p.id = t.product_id AND p.monthly_change IS DISTINCT FROM t.monthly;

  UPDATE public.products p SET monthly_change = NULL
   WHERE p.monthly_change IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tmp_monthly t WHERE t.product_id = p.id);
  GET DIAGNOSTICS v_cleared_m = ROW_COUNT;

  UPDATE public.products SET yearly_change = NULL WHERE yearly_change IS NOT NULL;
  GET DIAGNOSTICS v_cleared_y = ROW_COUNT;

  RETURN jsonb_build_object(
    'refreshed', true,
    'products_with_monthly', v_rows,
    'monthly_cleared', v_cleared_m,
    'yearly_cleared', v_cleared_y
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_product_changes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_product_changes() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-product-changes') THEN
    PERFORM cron.unschedule('refresh-product-changes');
  END IF;
  PERFORM cron.schedule(
    'refresh-product-changes',
    '20 19 * * *',
    $cron$
    set statement_timeout = '5min';
    with r as (select public.refresh_product_changes() as res)
    insert into public.cron_job_log (job, result)
    select 'refresh_product_changes', res from r;
    $cron$
  );
END;
$$;
