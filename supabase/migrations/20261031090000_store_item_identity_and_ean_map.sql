-- Round 5.2: every price remembers which store item it came from.
--  * chain_prices / chain_price_history get store_item_key, matched_name and ean (existing rows keep NULL).
--  * append_chain_price_history() copies the three columns into the history.
--  * product_ean_map: EAN -> catalog product, only from barcodes the STORE returned (never from products.ean).
--  * product_ean_conflicts: same EAN seen for two different catalog products (first mapping is kept).
-- Real data only. products.ean is never read-for-write or modified here. Idempotent.
-- No current_setting('app.*'), no service-role key: scans run with an admin session through RLS.

-- 1. New columns ---------------------------------------------------------------------------
ALTER TABLE public.chain_prices
  ADD COLUMN IF NOT EXISTS store_item_key text,
  ADD COLUMN IF NOT EXISTS matched_name text,
  ADD COLUMN IF NOT EXISTS ean text;

ALTER TABLE public.chain_price_history
  ADD COLUMN IF NOT EXISTS store_item_key text,
  ADD COLUMN IF NOT EXISTS matched_name text,
  ADD COLUMN IF NOT EXISTS ean text;

-- 2. History trigger copies the identity columns -----------------------------------------------
CREATE OR REPLACE FUNCTION public.append_chain_price_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.chain_price_history
    (product_id, chain_id, price, in_stock, price_change, scanned_at, store_item_key, matched_name, ean)
  VALUES
    (NEW.product_id, NEW.chain_id, NEW.price, NEW.in_stock, NEW.price_change, COALESCE(NEW.scanned_at, now()),
     NEW.store_item_key, NEW.matched_name, NEW.ean)
  ON CONFLICT (product_id, chain_id, scanned_at) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_prices_history ON public.chain_prices;
CREATE TRIGGER trg_chain_prices_history
AFTER INSERT OR UPDATE OF price, scanned_at ON public.chain_prices
FOR EACH ROW EXECUTE FUNCTION public.append_chain_price_history();

-- 3. product_ean_map ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_ean_map (
  ean           text PRIMARY KEY,
  product_id    text NOT NULL REFERENCES public.products(id),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz,
  chain_id      text,
  matched_name  text
);

CREATE INDEX IF NOT EXISTS idx_product_ean_map_product ON public.product_ean_map (product_id);

ALTER TABLE public.product_ean_map ENABLE ROW LEVEL SECURITY;

-- Admin sessions (the scan functions run as an admin user) may read, insert and update.
-- There is deliberately NO delete policy and no UPDATE of ean/product_id from the app:
-- mappings are never deleted or overwritten (the edge functions only touch last_seen_at).
REVOKE ALL ON public.product_ean_map FROM anon;
REVOKE ALL ON public.product_ean_map FROM authenticated;
GRANT SELECT, INSERT ON public.product_ean_map TO authenticated;
GRANT UPDATE (last_seen_at) ON public.product_ean_map TO authenticated;

DROP POLICY IF EXISTS "product_ean_map_admin_select" ON public.product_ean_map;
CREATE POLICY "product_ean_map_admin_select"
  ON public.product_ean_map FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS "product_ean_map_admin_insert" ON public.product_ean_map;
CREATE POLICY "product_ean_map_admin_insert"
  ON public.product_ean_map FOR INSERT TO authenticated
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "product_ean_map_admin_update" ON public.product_ean_map;
CREATE POLICY "product_ean_map_admin_update"
  ON public.product_ean_map FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

-- 4. product_ean_conflicts: same EAN seen for a different catalog product ---------------------------
CREATE TABLE IF NOT EXISTS public.product_ean_conflicts (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ean                   text NOT NULL,
  mapped_product_id     text NOT NULL REFERENCES public.products(id),
  conflicting_product_id text NOT NULL REFERENCES public.products(id),
  chain_id              text,
  matched_name          text,
  first_seen_at         timestamptz NOT NULL DEFAULT now(),
  last_seen_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ean, conflicting_product_id)
);

ALTER TABLE public.product_ean_conflicts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_ean_conflicts FROM anon;
REVOKE ALL ON public.product_ean_conflicts FROM authenticated;
GRANT SELECT, INSERT ON public.product_ean_conflicts TO authenticated;
GRANT UPDATE (last_seen_at) ON public.product_ean_conflicts TO authenticated;

DROP POLICY IF EXISTS "product_ean_conflicts_admin_select" ON public.product_ean_conflicts;
CREATE POLICY "product_ean_conflicts_admin_select"
  ON public.product_ean_conflicts FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS "product_ean_conflicts_admin_insert" ON public.product_ean_conflicts;
CREATE POLICY "product_ean_conflicts_admin_insert"
  ON public.product_ean_conflicts FOR INSERT TO authenticated
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "product_ean_conflicts_admin_update" ON public.product_ean_conflicts;
CREATE POLICY "product_ean_conflicts_admin_update"
  ON public.product_ean_conflicts FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

NOTIFY pgrst, 'reload schema';
