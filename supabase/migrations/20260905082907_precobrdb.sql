-- PrecoBR Database Schema
-- Tables: supermarket_chains, products, chain_prices, scan_runs, inflation_metrics, price_alerts

-- ============================================================
-- 1. TYPES
-- ============================================================
DROP TYPE IF EXISTS public.scan_status_type CASCADE;
CREATE TYPE public.scan_status_type AS ENUM ('success', 'warning', 'error');

DROP TYPE IF EXISTS public.product_status_type CASCADE;
CREATE TYPE public.product_status_type AS ENUM ('tracked', 'flagged', 'new', 'archived');

DROP TYPE IF EXISTS public.scan_run_status_type CASCADE;
CREATE TYPE public.scan_run_status_type AS ENUM ('running', 'completed', 'partial', 'failed');

DROP TYPE IF EXISTS public.alert_status_type CASCADE;
CREATE TYPE public.alert_status_type AS ENUM ('active', 'triggered', 'dismissed');

-- ============================================================
-- 2. CORE TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.supermarket_chains (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  badge_class TEXT,
  color TEXT NOT NULL DEFAULT '#6B7280',
  revenue TEXT,
  stores INTEGER NOT NULL DEFAULT 0,
  last_scan TIMESTAMPTZ,
  scan_status public.scan_status_type NOT NULL DEFAULT 'success',
  coverage_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT true,
  estimated_duration TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT,
  subcategory TEXT,
  ean TEXT,
  unit TEXT,
  product_status public.product_status_type NOT NULL DEFAULT 'tracked',
  discovered_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  avg_price NUMERIC(10,2),
  weekly_change NUMERIC(6,2),
  monthly_change NUMERIC(6,2),
  yearly_change NUMERIC(6,2),
  min_price NUMERIC(10,2),
  max_price NUMERIC(10,2),
  cheapest_chain TEXT,
  most_expensive_chain TEXT,
  price_spread NUMERIC(6,2),
  last_updated TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  scan_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.chain_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  chain_id TEXT NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  price NUMERIC(10,2) NOT NULL,
  in_stock BOOLEAN NOT NULL DEFAULT true,
  price_change NUMERIC(6,2),
  url TEXT,
  scanned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.scan_runs (
  id TEXT PRIMARY KEY,
  run_date DATE NOT NULL,
  run_time TIME NOT NULL,
  chains_scanned INTEGER NOT NULL DEFAULT 0,
  products_found INTEGER NOT NULL DEFAULT 0,
  new_products INTEGER NOT NULL DEFAULT 0,
  price_changes INTEGER NOT NULL DEFAULT 0,
  avg_inflation NUMERIC(6,2),
  run_status public.scan_run_status_type NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.inflation_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_date DATE NOT NULL UNIQUE,
  week_label TEXT NOT NULL,
  inflacao NUMERIC(6,3) NOT NULL,
  ipca NUMERIC(6,3) NOT NULL,
  produtos INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.price_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  chain_id TEXT REFERENCES public.supermarket_chains(id) ON DELETE SET NULL,
  chain_name TEXT,
  threshold_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0,
  phone_number TEXT,
  alert_status public.alert_status_type NOT NULL DEFAULT 'active',
  last_triggered_at TIMESTAMPTZ,
  triggered_price NUMERIC(10,2),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.scan_config (
  id INTEGER PRIMARY KEY DEFAULT 1,
  scan_day INTEGER NOT NULL DEFAULT 3,
  scan_hour INTEGER NOT NULL DEFAULT 2,
  max_concurrent INTEGER NOT NULL DEFAULT 3,
  retry_on_error BOOLEAN NOT NULL DEFAULT true,
  notify_on_complete BOOLEAN NOT NULL DEFAULT true,
  sms_alerts_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 3. INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_chain_prices_product_id ON public.chain_prices(product_id);
CREATE INDEX IF NOT EXISTS idx_chain_prices_chain_id ON public.chain_prices(chain_id);
CREATE INDEX IF NOT EXISTS idx_chain_prices_scanned_at ON public.chain_prices(scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_status ON public.products(product_status);
CREATE INDEX IF NOT EXISTS idx_inflation_metrics_week_date ON public.inflation_metrics(week_date DESC);
CREATE INDEX IF NOT EXISTS idx_scan_runs_run_date ON public.scan_runs(run_date DESC);
CREATE INDEX IF NOT EXISTS idx_price_alerts_status ON public.price_alerts(alert_status);

-- ============================================================
-- 4. ENABLE RLS
-- ============================================================
ALTER TABLE public.supermarket_chains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chain_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inflation_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_config ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 5. RLS POLICIES (public read, no auth required for this app)
-- ============================================================
DROP POLICY IF EXISTS "public_read_chains" ON public.supermarket_chains;
CREATE POLICY "public_read_chains" ON public.supermarket_chains FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_chains" ON public.supermarket_chains;
CREATE POLICY "public_write_chains" ON public.supermarket_chains FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_products" ON public.products;
CREATE POLICY "public_read_products" ON public.products FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_products" ON public.products;
CREATE POLICY "public_write_products" ON public.products FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_chain_prices" ON public.chain_prices;
CREATE POLICY "public_read_chain_prices" ON public.chain_prices FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_chain_prices" ON public.chain_prices;
CREATE POLICY "public_write_chain_prices" ON public.chain_prices FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_scan_runs" ON public.scan_runs;
CREATE POLICY "public_read_scan_runs" ON public.scan_runs FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_scan_runs" ON public.scan_runs;
CREATE POLICY "public_write_scan_runs" ON public.scan_runs FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_inflation" ON public.inflation_metrics;
CREATE POLICY "public_read_inflation" ON public.inflation_metrics FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_inflation" ON public.inflation_metrics;
CREATE POLICY "public_write_inflation" ON public.inflation_metrics FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_alerts" ON public.price_alerts;
CREATE POLICY "public_read_alerts" ON public.price_alerts FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_alerts" ON public.price_alerts;
CREATE POLICY "public_write_alerts" ON public.price_alerts FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_scan_config" ON public.scan_config;
CREATE POLICY "public_read_scan_config" ON public.scan_config FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_write_scan_config" ON public.scan_config;
CREATE POLICY "public_write_scan_config" ON public.scan_config FOR ALL TO public USING (true) WITH CHECK (true);

-- ============================================================
-- 6. DATA API GRANTS (required from Oct 30 2026)
-- ============================================================
GRANT SELECT ON public.supermarket_chains TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supermarket_chains TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supermarket_chains TO service_role;

GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO service_role;

GRANT SELECT ON public.chain_prices TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_prices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_prices TO service_role;

GRANT SELECT ON public.scan_runs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_runs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_runs TO service_role;

GRANT SELECT ON public.inflation_metrics TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inflation_metrics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inflation_metrics TO service_role;

GRANT SELECT ON public.price_alerts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_alerts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_alerts TO service_role;

GRANT SELECT ON public.scan_config TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_config TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_config TO service_role;

-- ============================================================
-- 7. MOCK DATA
-- ============================================================
DO $$
BEGIN
  -- Supermarket chains (15 chains: original 10 + 5 new)
  INSERT INTO public.supermarket_chains (id, name, short_name, badge_class, color, revenue, stores, last_scan, scan_status, coverage_rate, enabled, estimated_duration)
  VALUES
    ('chain-carrefour', 'Grupo Carrefour Brasil', 'Carrefour', 'chain-badge-carrefour', '#003087', 'R$ 120,6 bi', 1007, '2026-09-05 02:14:00+00', 'success', 98.4, true, '~42 min'),
    ('chain-assai', 'Assaí Atacadista', 'Assaí', 'chain-badge-assai', '#E30613', 'R$ 80,57 bi', 302, '2026-09-05 02:21:00+00', 'success', 97.1, true, '~18 min'),
    ('chain-mateus', 'Grupo Mateus', 'Mateus', 'chain-badge-mateus', '#F97316', 'R$ 36,38 bi', 272, '2026-09-05 02:35:00+00', 'success', 94.6, true, '~16 min'),
    ('chain-bh', 'Supermercados BH', 'Sup. BH', 'chain-badge-bh', '#7C3AED', 'R$ 21,27 bi', 196, '2026-09-05 02:48:00+00', 'warning', 81.3, true, '~12 min'),
    ('chain-gpa', 'Grupo Pão de Açúcar', 'GPA', 'chain-badge-gpa', '#009B3A', 'R$ 20,04 bi', 726, '2026-09-05 02:52:00+00', 'success', 96.8, true, '~31 min'),
    ('chain-muffato', 'Muffato', 'Muffato', 'chain-badge-muffato', '#DC2626', 'R$ 17,4 bi', 168, '2026-09-05 03:01:00+00', 'success', 93.2, true, '~10 min'),
    ('chain-pereira', 'Grupo Pereira', 'Pereira', 'chain-badge-pereira', '#0369A1', 'R$ 15,3 bi', 145, '2026-09-05 03:09:00+00', 'error', 62.7, false, '~9 min'),
    ('chain-martminas', 'Mart Minas', 'Mart Minas', 'chain-badge-martminas', '#065F46', 'R$ 11,4 bi', 86, '2026-09-05 03:14:00+00', 'success', 95.1, true, '~8 min'),
    ('chain-cencosud', 'Cencosud Brasil', 'Cencosud', 'chain-badge-cencosud', '#1D4ED8', 'R$ 11,2 bi', 233, '2026-09-05 03:22:00+00', 'success', 91.5, true, '~7 min'),
    ('chain-koch', 'Koch Hipermercado', 'Koch', 'chain-badge-koch', '#92400E', 'R$ 10,3 bi', 80, '2026-09-05 03:31:00+00', 'success', 88.9, false, '~6 min'),
    ('chain-atacadao', 'Atacadão', 'Atacadão', 'chain-badge-atacadao', '#FF6B00', 'R$ 9,8 bi', 320, '2026-09-05 03:38:00+00', 'success', 92.3, true, '~14 min'),
    ('chain-tauste', 'Tauste Supermercados', 'Tauste', 'chain-badge-tauste', '#8B5CF6', 'R$ 4,2 bi', 48, '2026-09-05 03:44:00+00', 'success', 89.7, true, '~5 min'),
    ('chain-tenda', 'Tenda Atacado', 'Tenda', 'chain-badge-tenda', '#0891B2', 'R$ 6,1 bi', 185, '2026-09-05 03:49:00+00', 'warning', 78.4, true, '~8 min'),
    ('chain-oba', 'OBA Hortifruti', 'OBA', 'chain-badge-oba', '#16A34A', 'R$ 2,9 bi', 62, '2026-09-05 03:53:00+00', 'success', 94.1, true, '~4 min'),
    ('chain-spani', 'Spani Atacadista', 'Spani', 'chain-badge-spani', '#B45309', 'R$ 3,7 bi', 28, '2026-09-05 03:57:00+00', 'success', 91.8, true, '~3 min')
  ON CONFLICT (id) DO NOTHING;

  -- Products
  INSERT INTO public.products (id, name, brand, category, subcategory, ean, unit, product_status, avg_price, weekly_change, monthly_change, yearly_change, min_price, max_price, cheapest_chain, most_expensive_chain, price_spread, scan_count)
  VALUES
    ('prod-001', 'Arroz Tipo 1 Branco 5kg', 'Camil', 'Grãos e Cereais', 'Arroz', '7896006753034', '5kg', 'flagged', 28.47, 8.3, 11.2, 24.6, 24.9, 33.9, 'Assaí', 'Carrefour', 36.1, 134),
    ('prod-002', 'Óleo de Soja Refinado 900ml', 'Soya', 'Óleos e Gorduras', 'Óleo de Soja', '7891107101621', '900ml', 'flagged', 7.83, 6.1, 9.4, 31.2, 6.49, 9.19, 'Assaí', 'GPA', 41.6, 134),
    ('prod-003', 'Leite Integral UHT 1L', 'Italac', 'Laticínios', 'Leite UHT', '7898080641016', '1L', 'tracked', 4.29, -1.8, 2.3, 8.7, 3.79, 5.19, 'Mart Minas', 'Koch', 37.0, 134),
    ('prod-004', 'Feijão Carioca Tipo 1 1kg', 'Kicaldo', 'Grãos e Cereais', 'Feijão', '7896214500085', '1kg', 'flagged', 9.14, 5.7, 14.8, 42.3, 7.49, 11.89, 'Mateus', 'Carrefour', 58.7, 134),
    ('prod-005', 'Café Torrado Moído 500g', 'Pilão', 'Bebidas', 'Café', '7891021200108', '500g', 'flagged', 16.92, 4.9, 7.6, 38.4, 13.99, 20.49, 'Assaí', 'Cencosud', 46.5, 134),
    ('prod-006', 'Farinha de Trigo Especial 1kg', 'Dona Benta', 'Farinhas e Misturas', 'Farinha de Trigo', '7896007800218', '1kg', 'tracked', 5.37, -0.4, 1.1, 5.2, 4.69, 6.29, 'Muffato', 'GPA', 34.1, 134),
    ('prod-007', 'Açúcar Cristal 1kg', 'União', 'Açúcar e Adoçantes', 'Açúcar Cristal', '7891910000197', '1kg', 'new', 4.68, 2.2, 3.8, 12.1, 3.99, 5.79, 'Mart Minas', 'Koch', 45.1, 4),
    ('prod-008', 'Macarrão Espaguete 500g', 'Barilla', 'Massas', 'Espaguete', '8076808056281', '500g', 'tracked', 6.21, -2.1, -0.8, 3.4, 5.49, 7.39, 'Sup. BH', 'Pereira', 34.6, 134),
    ('prod-009', 'Sabão em Pó Omo 1,6kg', 'Omo', 'Limpeza', 'Sabão em Pó', '7891150031455', '1,6kg', 'tracked', 22.34, 1.3, 4.2, 15.8, 19.9, 25.9, 'Assaí', 'Carrefour', 30.2, 134),
    ('prod-010', 'Frango Inteiro Resfriado kg', 'Sadia', 'Proteínas', 'Frango', '7891167019102', 'kg', 'flagged', 11.78, 7.2, 12.1, 29.7, 9.89, 14.49, 'Mateus', 'GPA', 46.5, 134)
  ON CONFLICT (id) DO NOTHING;

  -- Scan runs
  INSERT INTO public.scan_runs (id, run_date, run_time, chains_scanned, products_found, new_products, price_changes, avg_inflation, run_status)
  VALUES
    ('scan-001', '2026-09-05', '03:31', 15, 23047, 156, 4312, 1.47, 'completed'),
    ('scan-002', '2026-08-29', '03:28', 15, 22891, 179, 3987, 1.34, 'completed'),
    ('scan-003', '2026-08-22', '03:41', 15, 22712, 145, 3754, 0.95, 'completed'),
    ('scan-004', '2026-08-15', '03:19', 15, 22567, 136, 3621, 0.83, 'completed'),
    ('scan-005', '2026-08-08', '03:52', 14, 22431, 133, 4108, 1.09, 'partial')
  ON CONFLICT (id) DO NOTHING;

  -- Inflation metrics (last 5 weeks for brevity)
  INSERT INTO public.inflation_metrics (week_date, week_label, inflacao, ipca, produtos)
  VALUES
    ('2026-09-05', '05/09', 1.47, 0.61, 23047),
    ('2026-08-29', '29/08', 1.34, 0.56, 22891),
    ('2026-08-22', '22/08', 0.95, 0.47, 22712),
    ('2026-08-15', '15/08', 0.83, 0.43, 22567),
    ('2026-08-08', '08/08', 1.09, 0.52, 22431),
    ('2026-08-01', '01/08', 0.77, 0.40, 22298),
    ('2026-07-25', '25/07', 0.52, 0.30, 22167),
    ('2026-07-18', '18/07', 0.64, 0.33, 22034),
    ('2026-07-11', '11/07', 0.88, 0.45, 21902),
    ('2026-07-04', '04/07', 1.21, 0.54, 21778)
  ON CONFLICT (week_date) DO NOTHING;

  -- Default scan config
  INSERT INTO public.scan_config (id, scan_day, scan_hour, max_concurrent, retry_on_error, notify_on_complete, sms_alerts_enabled)
  VALUES (1, 3, 2, 3, true, true, false)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion error: %', SQLERRM;
END $$;
