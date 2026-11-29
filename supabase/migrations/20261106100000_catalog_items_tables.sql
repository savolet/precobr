-- CHECK 1: SELECT count(*) FROM public.catalog_items WHERE NOT public.gs1_valid(ean);  -> 0
-- CHECK 2: SELECT public.gs1_valid('7891000100103');  -> true   and   SELECT public.gs1_valid('7891000100104');  -> false
-- CHECK 3: SELECT tablename, rowsecurity FROM pg_tables WHERE tablename IN ('catalog_items','catalog_item_listings','catalog_discovery_runs');  -> rowsecurity true for all three

-- STEP 1: GS1 check digit validation
CREATE OR REPLACE FUNCTION public.gs1_valid(p text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p IS NULL OR p !~ '^\d+$' OR length(p) NOT IN (8, 12, 13, 14) THEN false
    ELSE (
      (10 - (
        (
          SELECT COALESCE(SUM(
            (substr(p, i, 1))::int * CASE WHEN ((length(p) - 1 - i) % 2) = 0 THEN 3 ELSE 1 END
          ), 0)
          FROM generate_series(1, length(p) - 1) AS i
        ) % 10
      )) % 10
    ) = (substr(p, length(p), 1))::int
  END;
$$;

-- STEP 2: catalog_items
CREATE TABLE IF NOT EXISTS public.catalog_items (
  id                 bigserial PRIMARY KEY,
  ean                text NOT NULL UNIQUE,
  brand              text,
  name               text NOT NULL,
  size_value         numeric,
  size_unit          text,
  category_group     text,
  ibge_item_code     text,
  legacy_product_id  text REFERENCES public.products(id),
  active             boolean NOT NULL DEFAULT false,
  first_seen_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at       timestamptz,
  source_chain_count integer NOT NULL DEFAULT 0,
  CONSTRAINT catalog_items_ean_format CHECK (ean ~ '^(789|790)[0-9]{10}$' AND public.gs1_valid(ean)),
  CONSTRAINT catalog_items_size_unit CHECK (size_unit IS NULL OR size_unit IN ('g','kg','ml','l','un')),
  CONSTRAINT catalog_items_group CHECK (category_group IS NULL OR category_group IN ('mercearia','laticinios_frios','bebidas','limpeza'))
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_active ON public.catalog_items (active);
CREATE INDEX IF NOT EXISTS idx_catalog_items_group ON public.catalog_items (category_group);

-- STEP 3: catalog_item_listings
CREATE TABLE IF NOT EXISTS public.catalog_item_listings (
  catalog_item_id  bigint NOT NULL REFERENCES public.catalog_items(id) ON DELETE CASCADE,
  chain_id         text NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  store_product_id text,
  store_sku_id     text,
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (catalog_item_id, chain_id)
);

CREATE INDEX IF NOT EXISTS idx_catalog_item_listings_chain ON public.catalog_item_listings (chain_id);

-- STEP 4: catalog_discovery_runs
CREATE TABLE IF NOT EXISTS public.catalog_discovery_runs (
  id                    bigserial PRIMARY KEY,
  started_at            timestamptz NOT NULL DEFAULT now(),
  finished_at           timestamptz,
  chain_id              text,
  category              text,
  pages_fetched         integer NOT NULL DEFAULT 0,
  items_seen            integer NOT NULL DEFAULT 0,
  items_with_valid_ean  integer NOT NULL DEFAULT 0,
  status                text,
  error_summary         text
);

CREATE INDEX IF NOT EXISTS idx_catalog_discovery_runs_chain ON public.catalog_discovery_runs (chain_id, finished_at DESC);

-- STEP 5: RLS and grants
ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_item_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_discovery_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.catalog_items FROM anon;
REVOKE ALL ON public.catalog_items FROM authenticated;
REVOKE ALL ON public.catalog_item_listings FROM anon;
REVOKE ALL ON public.catalog_item_listings FROM authenticated;
REVOKE ALL ON public.catalog_discovery_runs FROM anon;
REVOKE ALL ON public.catalog_discovery_runs FROM authenticated;

GRANT SELECT, INSERT ON public.catalog_items TO authenticated;
GRANT UPDATE (brand, name, size_value, size_unit, category_group, last_seen_at) ON public.catalog_items TO authenticated;

GRANT SELECT, INSERT ON public.catalog_item_listings TO authenticated;
GRANT UPDATE (store_product_id, store_sku_id, last_seen_at) ON public.catalog_item_listings TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.catalog_discovery_runs TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.catalog_discovery_runs_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.catalog_items_id_seq TO authenticated;

-- catalog_items policies
DROP POLICY IF EXISTS catalog_items_admin_select ON public.catalog_items;
CREATE POLICY catalog_items_admin_select ON public.catalog_items
  FOR SELECT TO authenticated USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_items_admin_insert ON public.catalog_items;
CREATE POLICY catalog_items_admin_insert ON public.catalog_items
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_items_admin_update ON public.catalog_items;
CREATE POLICY catalog_items_admin_update ON public.catalog_items
  FOR UPDATE TO authenticated USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- catalog_item_listings policies
DROP POLICY IF EXISTS catalog_item_listings_admin_select ON public.catalog_item_listings;
CREATE POLICY catalog_item_listings_admin_select ON public.catalog_item_listings
  FOR SELECT TO authenticated USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_item_listings_admin_insert ON public.catalog_item_listings;
CREATE POLICY catalog_item_listings_admin_insert ON public.catalog_item_listings
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_item_listings_admin_update ON public.catalog_item_listings;
CREATE POLICY catalog_item_listings_admin_update ON public.catalog_item_listings
  FOR UPDATE TO authenticated USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- catalog_discovery_runs policies
DROP POLICY IF EXISTS catalog_discovery_runs_admin_select ON public.catalog_discovery_runs;
CREATE POLICY catalog_discovery_runs_admin_select ON public.catalog_discovery_runs
  FOR SELECT TO authenticated USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_discovery_runs_admin_insert ON public.catalog_discovery_runs;
CREATE POLICY catalog_discovery_runs_admin_insert ON public.catalog_discovery_runs
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_discovery_runs_admin_update ON public.catalog_discovery_runs;
CREATE POLICY catalog_discovery_runs_admin_update ON public.catalog_discovery_runs
  FOR UPDATE TO authenticated USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- STEP 6
NOTIFY pgrst, 'reload schema';
