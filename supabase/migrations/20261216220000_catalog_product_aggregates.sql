-- Os 1.773 produtos cat-% (ponte do catálogo) tinham avg_price/min_price/max_price/price_spread/cheapest_chain/most_expensive_chain
-- NULOS: só a varredura antiga escrevia esses campos, então Busca, Marcas, exportações e a API v1 mostravam itens do catálogo sem preço.
-- Definição igual à dos produtos legados (verificada em 16/12): avg/min/max = preços em estoque vigentes (<= 7 dias);
-- price_spread = max - min em R$; cheapest/most_expensive = nome da rede, SÓ com >= 2 redes (com 1 rede não existe "mais barata");
-- last_updated = leitura mais recente. Sem preço vigente fica NULL (nunca 0). Só toca cat-%.
-- ACCEPTANCE: select refresh_catalog_product_aggregates(); -> products_with_price perto de 1.7k
-- ROLLBACK: update products set avg_price=null,min_price=null,max_price=null,price_spread=null,cheapest_chain=null,most_expensive_chain=null where id like 'cat-%'; select cron.unschedule('catalog-product-aggregates');
CREATE OR REPLACE FUNCTION public.refresh_catalog_product_aggregates()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_set int;
  v_cleared int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular os agregados';
  END IF;

  drop table if exists tmp_cat_agg;
  CREATE TEMP TABLE tmp_cat_agg ON COMMIT DROP AS
  WITH cur AS (
    SELECT cp.product_id, cp.chain_id, cp.price, cp.scanned_at, sc.name AS chain_name
      FROM public.chain_prices cp
      JOIN public.supermarket_chains sc ON sc.id = cp.chain_id
     WHERE cp.product_id LIKE 'cat-%' AND cp.in_stock AND cp.price > 0
       AND cp.scanned_at >= now() - interval '7 days'
  ),
  agg AS (
    SELECT product_id,
           round(avg(price), 2) AS avg_p, min(price) AS min_p, max(price) AS max_p,
           count(distinct chain_id) AS n_chains, max(scanned_at) AS last_at
      FROM cur GROUP BY product_id
  ),
  lo AS (SELECT DISTINCT ON (product_id) product_id, chain_name FROM cur ORDER BY product_id, price ASC, chain_name),
  hi AS (SELECT DISTINCT ON (product_id) product_id, chain_name FROM cur ORDER BY product_id, price DESC, chain_name)
  SELECT a.product_id, a.avg_p, a.min_p, a.max_p, a.n_chains, a.last_at,
         CASE WHEN a.n_chains >= 2 THEN a.max_p - a.min_p END AS spread,
         CASE WHEN a.n_chains >= 2 THEN lo.chain_name END AS cheapest,
         CASE WHEN a.n_chains >= 2 THEN hi.chain_name END AS priciest
    FROM agg a JOIN lo USING (product_id) JOIN hi USING (product_id);

  UPDATE public.products p
     SET avg_price = t.avg_p, min_price = t.min_p, max_price = t.max_p, price_spread = t.spread,
         cheapest_chain = t.cheapest, most_expensive_chain = t.priciest, last_updated = t.last_at
    FROM tmp_cat_agg t
   WHERE p.id = t.product_id
     AND (p.avg_price IS DISTINCT FROM t.avg_p OR p.min_price IS DISTINCT FROM t.min_p OR p.max_price IS DISTINCT FROM t.max_p
          OR p.price_spread IS DISTINCT FROM t.spread OR p.cheapest_chain IS DISTINCT FROM t.cheapest
          OR p.most_expensive_chain IS DISTINCT FROM t.priciest OR p.last_updated IS DISTINCT FROM t.last_at);
  GET DIAGNOSTICS v_set = ROW_COUNT;

  UPDATE public.products p
     SET avg_price = NULL, min_price = NULL, max_price = NULL, price_spread = NULL, cheapest_chain = NULL, most_expensive_chain = NULL
   WHERE p.id LIKE 'cat-%' AND p.avg_price IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM tmp_cat_agg t WHERE t.product_id = p.id);
  GET DIAGNOSTICS v_cleared = ROW_COUNT;

  RETURN jsonb_build_object('refreshed', true, 'products_changed', v_set, 'products_with_price', (SELECT count(*) FROM tmp_cat_agg), 'cleared', v_cleared);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_catalog_product_aggregates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_catalog_product_aggregates() TO authenticated;

-- 17:50 UTC: logo depois da ponte (17:45), antes do weekly_change (17:55)
SELECT cron.unschedule('catalog-product-aggregates') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-product-aggregates');
SELECT cron.schedule('catalog-product-aggregates', '50 17 * * *', $c$
  with r as (select public.refresh_catalog_product_aggregates() as res)
  insert into public.cron_job_log (job, result) select 'catalog_product_aggregates', res from r;
$c$);
