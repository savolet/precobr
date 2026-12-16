-- products.weekly_change dos itens do catálogo (cat-%) nunca era preenchido: a ponte cria o produto mas só as varreduras
-- antigas escreviam weekly_change, então TopMovers, Marcas, Busca, API v1 etc. só enxergavam os ~148 produtos legados.
-- Método (igual ao índice robusto publicado): por item+rede+chave da loja, preço atual (últimas 72h) contra a MEDIANA do
-- preço 5–9 dias atrás; pares com salto > 50% descartados; por produto, mediana entre redes. Só toca cat-%.
-- Sem histórico comparável o campo fica NULL (as telas mostram "—", nunca zero inventado).
-- ACCEPTANCE: select refresh_catalog_weekly_change();  -> products_with_weekly > 1000
-- ROLLBACK:   update products set weekly_change = null where id like 'cat-%'; select cron.unschedule('catalog-weekly-change');

CREATE OR REPLACE FUNCTION public.refresh_catalog_weekly_change()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_rows int;
  v_cleared int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular as variações';
  END IF;

  drop table if exists tmp_cat_weekly;
  CREATE TEMP TABLE tmp_cat_weekly ON COMMIT DROP AS
  WITH cur AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id, COALESCE(h.store_item_key, ''))
           h.product_id, h.chain_id, COALESCE(h.store_item_key, '') AS k, h.price
      FROM public.chain_price_history h
     WHERE h.product_id LIKE 'cat-%' AND h.price > 0 AND h.in_stock
       AND h.scanned_at >= now() - interval '3 days'
     ORDER BY h.product_id, h.chain_id, COALESCE(h.store_item_key, ''), h.scanned_at DESC
  ),
  prev AS (
    SELECT h.product_id, h.chain_id, COALESCE(h.store_item_key, '') AS k,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY h.price))::numeric AS price
      FROM public.chain_price_history h
     WHERE h.product_id LIKE 'cat-%' AND h.price > 0 AND h.in_stock
       AND h.scanned_at BETWEEN now() - interval '9 days' AND now() - interval '5 days'
     GROUP BY 1, 2, 3
  ),
  pc AS (
    SELECT c.product_id, (c.price / p.price - 1) * 100 AS pct
      FROM cur c JOIN prev p USING (product_id, chain_id, k)
     WHERE abs(c.price / p.price - 1) <= 0.5
  )
  SELECT product_id, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY pct))::numeric, 2) AS weekly
    FROM pc GROUP BY product_id;

  SELECT count(*) INTO v_rows FROM tmp_cat_weekly;
  IF v_rows < 20 THEN
    RETURN jsonb_build_object('refreshed', false, 'reason', 'poucos itens com histórico comparável (' || v_rows || '); nada alterado');
  END IF;

  UPDATE public.products p SET weekly_change = t.weekly
    FROM tmp_cat_weekly t WHERE p.id = t.product_id AND p.weekly_change IS DISTINCT FROM t.weekly;

  UPDATE public.products p SET weekly_change = NULL
   WHERE p.id LIKE 'cat-%' AND p.weekly_change IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM tmp_cat_weekly t WHERE t.product_id = p.id);
  GET DIAGNOSTICS v_cleared = ROW_COUNT;

  RETURN jsonb_build_object('refreshed', true, 'products_with_weekly', v_rows, 'cleared', v_cleared);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_catalog_weekly_change() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_catalog_weekly_change() TO authenticated;

-- 17:55 UTC: logo depois da ponte (17:45) e antes do refresh-product-changes (19:20)
SELECT cron.unschedule('catalog-weekly-change') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-weekly-change');
SELECT cron.schedule('catalog-weekly-change', '55 17 * * *', $c$
  with r as (select public.refresh_catalog_weekly_change() as res)
  insert into public.cron_job_log (job, result) select 'catalog_weekly_change', res from r;
$c$);
