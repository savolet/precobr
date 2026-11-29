-- v1.1: Cesta Personalizada por Perfil
-- Users can build their own monthly basket and receive alerts when total cost rises above a threshold

-- 1. Custom basket definitions (one per user, named)
CREATE TABLE IF NOT EXISTS public.custom_baskets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Minha Cesta',
  alert_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  alert_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Items inside each custom basket
CREATE TABLE IF NOT EXISTS public.custom_basket_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  basket_id UUID NOT NULL REFERENCES public.custom_baskets(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity NUMERIC(8,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'un',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (basket_id, product_id)
);

-- 3. Monthly cost snapshots for trend tracking
CREATE TABLE IF NOT EXISTS public.custom_basket_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  basket_id UUID NOT NULL REFERENCES public.custom_baskets(id) ON DELETE CASCADE,
  snapshot_month TEXT NOT NULL, -- e.g. '2026-10'
  total_cost NUMERIC(10,2) NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (basket_id, snapshot_month)
);

-- 4. Basket cost alerts (fired when threshold exceeded)
CREATE TABLE IF NOT EXISTS public.custom_basket_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  basket_id UUID NOT NULL REFERENCES public.custom_baskets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  previous_cost NUMERIC(10,2) NOT NULL,
  current_cost NUMERIC(10,2) NOT NULL,
  change_pct NUMERIC(5,2) NOT NULL,
  threshold_pct NUMERIC(5,2) NOT NULL,
  triggered_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  dismissed BOOLEAN NOT NULL DEFAULT false,
  dismissed_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_custom_baskets_user_id ON public.custom_baskets(user_id);
CREATE INDEX IF NOT EXISTS idx_custom_basket_items_basket_id ON public.custom_basket_items(basket_id);
CREATE INDEX IF NOT EXISTS idx_custom_basket_snapshots_basket_id ON public.custom_basket_snapshots(basket_id);
CREATE INDEX IF NOT EXISTS idx_custom_basket_alerts_user_id ON public.custom_basket_alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_custom_basket_alerts_basket_id ON public.custom_basket_alerts(basket_id);

-- Enable RLS
ALTER TABLE public.custom_baskets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_basket_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_basket_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_basket_alerts ENABLE ROW LEVEL SECURITY;

-- RLS Policies: custom_baskets
DROP POLICY IF EXISTS "users_manage_own_custom_baskets" ON public.custom_baskets;
CREATE POLICY "users_manage_own_custom_baskets"
ON public.custom_baskets FOR ALL TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- RLS Policies: custom_basket_items (via basket ownership)
DROP POLICY IF EXISTS "users_manage_own_custom_basket_items" ON public.custom_basket_items;
CREATE POLICY "users_manage_own_custom_basket_items"
ON public.custom_basket_items FOR ALL TO authenticated
USING (
  basket_id IN (SELECT id FROM public.custom_baskets WHERE user_id = auth.uid())
)
WITH CHECK (
  basket_id IN (SELECT id FROM public.custom_baskets WHERE user_id = auth.uid())
);

-- RLS Policies: custom_basket_snapshots
DROP POLICY IF EXISTS "users_manage_own_custom_basket_snapshots" ON public.custom_basket_snapshots;
CREATE POLICY "users_manage_own_custom_basket_snapshots"
ON public.custom_basket_snapshots FOR ALL TO authenticated
USING (
  basket_id IN (SELECT id FROM public.custom_baskets WHERE user_id = auth.uid())
)
WITH CHECK (
  basket_id IN (SELECT id FROM public.custom_baskets WHERE user_id = auth.uid())
);

-- RLS Policies: custom_basket_alerts
DROP POLICY IF EXISTS "users_manage_own_custom_basket_alerts" ON public.custom_basket_alerts;
CREATE POLICY "users_manage_own_custom_basket_alerts"
ON public.custom_basket_alerts FOR ALL TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Auto-update updated_at on custom_baskets
CREATE OR REPLACE FUNCTION public.update_custom_basket_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_custom_baskets_updated_at ON public.custom_baskets;
CREATE TRIGGER trg_custom_baskets_updated_at
BEFORE UPDATE ON public.custom_baskets
FOR EACH ROW EXECUTE FUNCTION public.update_custom_basket_updated_at();
