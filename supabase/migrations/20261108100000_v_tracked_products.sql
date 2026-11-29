-- STEPS FOR ME
-- (a) check: SELECT count(*) FROM public.catalog_items WHERE active;  -> at least 2000
-- (b) check: SELECT count(*) FROM public.v_tracked_products WHERE avg_price IS NOT NULL;  -> greater than 0 after the first price scan
-- (c) switch: NOT in this prompt. The dashboard stays on products until I decide.
-- (d) rollback: DROP VIEW IF EXISTS public.v_tracked_products;  (nothing else was changed)

-- STEP 1 (read-only analysis): public.products columns, in order:
--   id text, name text, brand text, category text, subcategory text, ean text, unit text,
--   product_status public.product_status_type, discovered_at timestamptz, avg_price numeric(10,2),
--   weekly_change numeric(6,2), monthly_change numeric(6,2), yearly_change numeric(6,2),
--   min_price numeric(10,2), max_price numeric(10,2), cheapest_chain text, most_expensive_chain text,
--   price_spread numeric(6,2), last_updated timestamptz, scan_count integer, created_at timestamptz
--
-- STEP 2: view with the same column names, types and order as products.
-- Columns the catalogue does not have are exposed as typed NULL (no invented values).
-- ean is not repeated in the products-shaped block; it is exposed at the end as an extra column.

CREATE OR REPLACE VIEW public.v_tracked_products
WITH (security_invoker = false)
AS
SELECT
  ('cat-' || ci.id::text)::text                                AS id,
  ci.name::text                                                AS name,
  ci.brand::text                                               AS brand,
  ci.category_group::text                                      AS category,
  NULL::text                                                   AS subcategory,
  NULL::text                                                   AS unit,
  NULL::public.product_status_type                             AS product_status,
  NULL::timestamptz                                            AS discovered_at,
  (
    SELECT round(avg(cp.price), 2)
    FROM public.catalog_prices cp
    WHERE cp.catalog_item_id = ci.id
      AND cp.scanned_at >= now() - interval '7 days'
  )::numeric(10,2)                                             AS avg_price,
  NULL::numeric(6,2)                                           AS weekly_change,
  NULL::numeric(6,2)                                           AS monthly_change,
  NULL::numeric(6,2)                                           AS yearly_change,
  NULL::numeric(10,2)                                          AS min_price,
  NULL::numeric(10,2)                                          AS max_price,
  NULL::text                                                   AS cheapest_chain,
  NULL::text                                                   AS most_expensive_chain,
  NULL::numeric(6,2)                                           AS price_spread,
  NULL::timestamptz                                            AS last_updated,
  NULL::integer                                                AS scan_count,
  NULL::timestamptz                                            AS created_at,
  ci.ean::text                                                 AS ean,
  (
    SELECT count(DISTINCT cp2.chain_id)
    FROM public.catalog_prices cp2
    WHERE cp2.catalog_item_id = ci.id
      AND cp2.scanned_at >= now() - interval '7 days'
  )::integer                                                   AS chains_priced
FROM public.catalog_items ci
WHERE ci.active = true;

-- STEP 3: grants (the view exposes only aggregates and public catalogue data, no admin columns)
REVOKE ALL ON public.v_tracked_products FROM anon, authenticated;
GRANT SELECT ON public.v_tracked_products TO anon, authenticated;

-- STEP 4
NOTIFY pgrst, 'reload schema';
