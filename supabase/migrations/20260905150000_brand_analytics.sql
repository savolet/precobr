-- Brand Analytics Migration
-- Adds a view that aggregates product data by brand for the /marcas screen

-- ============================================================
-- 1. BRAND ANALYTICS VIEW
-- ============================================================
CREATE OR REPLACE VIEW public.brand_analytics AS
SELECT
  brand,
  COUNT(*)::integer                                                          AS product_count,
  ROUND(AVG(avg_price)::numeric, 2)                                         AS avg_price,
  ROUND(AVG(weekly_change)::numeric, 2)                                     AS avg_weekly_change,
  ROUND(AVG(monthly_change)::numeric, 2)                                    AS avg_monthly_change,
  ROUND(AVG(yearly_change)::numeric, 2)                                     AS avg_yearly_change,
  ROUND(MIN(avg_price)::numeric, 2)                                         AS min_price,
  ROUND(MAX(avg_price)::numeric, 2)                                         AS max_price,
  ROUND(AVG(price_spread)::numeric, 2)                                      AS avg_price_spread,
  COUNT(*) FILTER (WHERE product_status = 'flagged')::integer                AS flagged_count,
  COUNT(*) FILTER (WHERE product_status = 'new')::integer                   AS new_count,
  array_agg(DISTINCT category) FILTER (WHERE category IS NOT NULL)          AS categories,
  array_agg(id ORDER BY avg_price DESC NULLS LAST)                          AS product_ids,
  array_agg(name ORDER BY avg_price DESC NULLS LAST)                        AS product_names,
  array_agg(COALESCE(avg_price, 0) ORDER BY avg_price DESC NULLS LAST)      AS product_prices,
  array_agg(COALESCE(weekly_change, 0) ORDER BY avg_price DESC NULLS LAST)  AS product_weekly_changes,
  MAX(last_updated)                                                          AS last_updated
FROM public.products
WHERE brand IS NOT NULL
  AND product_status != 'archived'
GROUP BY brand;

-- ============================================================
-- 2. GRANT PUBLIC READ ON VIEW
-- ============================================================
GRANT SELECT ON public.brand_analytics TO public;
GRANT SELECT ON public.brand_analytics TO anon;
GRANT SELECT ON public.brand_analytics TO authenticated;
