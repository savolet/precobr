-- brand_analytics: product_weekly_changes devolvia 0 para produto SEM variação medida (COALESCE), o que a tela lia como "preço
-- não mudou". Passa a devolver NULL (a tela mostra "—"). Mesmas colunas e tipos; só muda o COALESCE do weekly.
-- Rollback: recriar a view com COALESCE(weekly_change, 0) (definição em 20260915083347_fix_brand_analytics_security_invoker.sql).
CREATE OR REPLACE VIEW public.brand_analytics AS
 SELECT brand,
    (count(*))::integer AS product_count,
    round(avg(avg_price), 2) AS avg_price,
    round(avg(weekly_change), 2) AS avg_weekly_change,
    round(avg(monthly_change), 2) AS avg_monthly_change,
    round(avg(yearly_change), 2) AS avg_yearly_change,
    round(min(avg_price), 2) AS min_price,
    round(max(avg_price), 2) AS max_price,
    round(avg(price_spread), 2) AS avg_price_spread,
    (count(*) FILTER (WHERE (product_status = 'flagged'::product_status_type)))::integer AS flagged_count,
    (count(*) FILTER (WHERE (product_status = 'new'::product_status_type)))::integer AS new_count,
    array_agg(DISTINCT category) FILTER (WHERE (category IS NOT NULL)) AS categories,
    array_agg(id ORDER BY products.avg_price DESC NULLS LAST) AS product_ids,
    array_agg(name ORDER BY products.avg_price DESC NULLS LAST) AS product_names,
    array_agg(COALESCE(avg_price, (0)::numeric) ORDER BY products.avg_price DESC NULLS LAST) AS product_prices,
    array_agg(weekly_change ORDER BY products.avg_price DESC NULLS LAST) AS product_weekly_changes,
    max(last_updated) AS last_updated
   FROM products
  WHERE ((brand IS NOT NULL) AND (product_status <> 'archived'::product_status_type))
  GROUP BY brand;

ALTER VIEW public.brand_analytics SET (security_invoker = true);
