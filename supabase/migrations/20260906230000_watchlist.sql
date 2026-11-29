-- Watchlist: users save products to track price trends
CREATE TABLE IF NOT EXISTS public.watchlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_category TEXT,
  product_ean TEXT,
  added_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  notes TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_watchlist_user_product
  ON public.watchlist (user_id, product_id);

CREATE INDEX IF NOT EXISTS idx_watchlist_user_id
  ON public.watchlist (user_id);

CREATE INDEX IF NOT EXISTS idx_watchlist_product_id
  ON public.watchlist (product_id);

ALTER TABLE public.watchlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_manage_own_watchlist" ON public.watchlist;
CREATE POLICY "users_manage_own_watchlist"
  ON public.watchlist
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.watchlist TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.watchlist TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.watchlist TO service_role;
