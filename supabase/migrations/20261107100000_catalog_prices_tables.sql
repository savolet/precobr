-- CHECK 1: SELECT tablename, rowsecurity FROM pg_tables WHERE tablename IN ('catalog_prices','catalog_price_history'); -> true for both
-- CHECK 2: SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.catalog_prices'::regclass AND NOT tgisinternal; -> trg_catalog_prices_history

-- STEP 1: current price of one catalogue item in one chain
CREATE TABLE IF NOT EXISTS public.catalog_prices (
  catalog_item_id bigint NOT NULL REFERENCES public.catalog_items(id) ON DELETE CASCADE,
  chain_id        text   NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  price           numeric(10,2) NOT NULL CHECK (price > 0),
  in_stock        boolean NOT NULL DEFAULT true,
  price_change    numeric NOT NULL DEFAULT 0,
  url             text,
  store_item_key  text NOT NULL CHECK (store_item_key ~ '^ean:[0-9]{13}$'),
  sales_host      text,
  scanned_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (catalog_item_id, chain_id)
);

CREATE INDEX IF NOT EXISTS idx_catalog_prices_chain_scanned
  ON public.catalog_prices (chain_id, scanned_at DESC);

-- STEP 2: price history
CREATE TABLE IF NOT EXISTS public.catalog_price_history (
  id              bigserial PRIMARY KEY,
  catalog_item_id bigint NOT NULL REFERENCES public.catalog_items(id) ON DELETE CASCADE,
  chain_id        text   NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  price           numeric(10,2) NOT NULL,
  in_stock        boolean NOT NULL DEFAULT true,
  price_change    numeric NOT NULL DEFAULT 0,
  store_item_key  text NOT NULL,
  scanned_at      timestamptz NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cph2_item_chain_scanned
  ON public.catalog_price_history (catalog_item_id, chain_id, scanned_at);
CREATE INDEX IF NOT EXISTS idx_cph2_chain_key_scanned
  ON public.catalog_price_history (chain_id, store_item_key, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_cph2_scanned
  ON public.catalog_price_history (scanned_at DESC);

-- STEP 3: trigger function and trigger
CREATE OR REPLACE FUNCTION public.append_catalog_price_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.catalog_price_history (catalog_item_id, chain_id, price, in_stock, price_change, store_item_key, scanned_at)
  VALUES (NEW.catalog_item_id, NEW.chain_id, NEW.price, NEW.in_stock, NEW.price_change, NEW.store_item_key, COALESCE(NEW.scanned_at, now()))
  ON CONFLICT (catalog_item_id, chain_id, scanned_at) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_catalog_prices_history ON public.catalog_prices;
CREATE TRIGGER trg_catalog_prices_history
  AFTER INSERT OR UPDATE OF price, scanned_at ON public.catalog_prices
  FOR EACH ROW EXECUTE FUNCTION public.append_catalog_price_history();

-- STEP 4: RLS and grants
ALTER TABLE public.catalog_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_price_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.catalog_prices FROM anon;
REVOKE ALL ON public.catalog_prices FROM authenticated;
REVOKE ALL ON public.catalog_price_history FROM anon;
REVOKE ALL ON public.catalog_price_history FROM authenticated;

GRANT SELECT, INSERT ON public.catalog_prices TO authenticated;
GRANT UPDATE (catalog_item_id, chain_id, price, in_stock, price_change, url, store_item_key, sales_host, scanned_at)
  ON public.catalog_prices TO authenticated;

GRANT SELECT ON public.catalog_price_history TO authenticated;

DROP POLICY IF EXISTS catalog_prices_admin_select ON public.catalog_prices;
CREATE POLICY catalog_prices_admin_select ON public.catalog_prices
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_prices_admin_insert ON public.catalog_prices;
CREATE POLICY catalog_prices_admin_insert ON public.catalog_prices
  FOR INSERT TO authenticated
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_prices_admin_update ON public.catalog_prices;
CREATE POLICY catalog_prices_admin_update ON public.catalog_prices
  FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS catalog_price_history_admin_select ON public.catalog_price_history;
CREATE POLICY catalog_price_history_admin_select ON public.catalog_price_history
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

-- STEP 5
NOTIFY pgrst, 'reload schema';
