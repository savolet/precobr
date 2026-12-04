-- Aperta o filtro de ruído da variação mensal dos produtos (de ±60% para ±20% por série).
--
-- Achado ao conferir a tela de Marcas em produção (04/12): marcas com +15% a +23% em um mês enquanto a maioria estava em
-- 0,0%. Simulação em 127 produtos: com ±60% a média mensal era +1,83% (inflada por troca de produto casado); com ±20% é
-- +0,53%, compatível com alimentos, e apenas 4 produtos saem. 74 dos 127 não mudaram de preço (0,00%).
-- Mesma função da migração 20261204150000; só a constante muda. O cron existente não é alterado.
--
-- ACCEPTANCE: select refresh_product_changes();  -> products_with_monthly perto de 123
-- ROLLBACK:   reaplicar a função de 20261204150000_product_changes_real.sql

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
     WHERE abs(c.price / p.price - 1) <= 0.2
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
