-- Price Spike Thresholds & Alert History
-- Allows users to set % or R$ thresholds on products/categories
-- Alerts are inserted by the Edge Function when thresholds are breached

-- ============================================================
-- 1. TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.price_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('product', 'category')),
  product_id TEXT REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT,
  category TEXT,
  threshold_type TEXT NOT NULL CHECK (threshold_type IN ('pct', 'brl')),
  threshold_value NUMERIC(10,2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.threshold_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  threshold_id UUID NOT NULL REFERENCES public.price_thresholds(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  chain_id TEXT REFERENCES public.supermarket_chains(id) ON DELETE SET NULL,
  chain_name TEXT,
  old_price NUMERIC(10,2),
  new_price NUMERIC(10,2) NOT NULL,
  change_pct NUMERIC(6,2),
  change_brl NUMERIC(10,2),
  threshold_type TEXT NOT NULL,
  threshold_value NUMERIC(10,2) NOT NULL,
  dismissed BOOLEAN NOT NULL DEFAULT false,
  triggered_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 2. INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_price_thresholds_active ON public.price_thresholds(active);
CREATE INDEX IF NOT EXISTS idx_price_thresholds_target ON public.price_thresholds(target_type);
CREATE INDEX IF NOT EXISTS idx_threshold_alerts_threshold_id ON public.threshold_alerts(threshold_id);
CREATE INDEX IF NOT EXISTS idx_threshold_alerts_dismissed ON public.threshold_alerts(dismissed);
CREATE INDEX IF NOT EXISTS idx_threshold_alerts_triggered_at ON public.threshold_alerts(triggered_at DESC);

-- ============================================================
-- 3. RLS
-- ============================================================
ALTER TABLE public.price_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.threshold_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_price_thresholds" ON public.price_thresholds;
CREATE POLICY "public_read_price_thresholds" ON public.price_thresholds FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_price_thresholds" ON public.price_thresholds;
CREATE POLICY "public_write_price_thresholds" ON public.price_thresholds FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_threshold_alerts" ON public.threshold_alerts;
CREATE POLICY "public_read_threshold_alerts" ON public.threshold_alerts FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_threshold_alerts" ON public.threshold_alerts;
CREATE POLICY "public_write_threshold_alerts" ON public.threshold_alerts FOR ALL TO public USING (true) WITH CHECK (true);

-- ============================================================
-- 4. SERVICE ROLE GRANTS (for Edge Function writes)
-- ============================================================
GRANT ALL ON public.price_thresholds TO service_role;
GRANT ALL ON public.threshold_alerts TO service_role;

-- ============================================================
-- 5. DATA API GRANTS (required from Oct 30 2026)
-- ============================================================
GRANT SELECT ON public.price_thresholds TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_thresholds TO authenticated;

GRANT SELECT ON public.threshold_alerts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.threshold_alerts TO authenticated;
