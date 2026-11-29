-- IBGE comparison module
-- Tables: ibge_strata, ibge_strata_items, ibge_reference_prices, ibge_quarterly_ipca
-- Function: get_ibge_comparison(quarter) computes PrecoBR basket totals from cesta_basica_chain_prices

-- ============================================================
-- 1. TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ibge_strata (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT,
  income_range TEXT,
  color TEXT NOT NULL DEFAULT '#64748b',
  population_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ibge_strata_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  strata_id TEXT NOT NULL REFERENCES public.ibge_strata(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  quantity_factor NUMERIC(8,3) NOT NULL DEFAULT 1,
  ibge_weight NUMERIC(6,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ibge_reference_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quarter TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  ibge_price NUMERIC(10,2) NOT NULL,
  source_note TEXT,
  updated_by UUID,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ibge_quarterly_ipca (
  quarter TEXT PRIMARY KEY,
  ipca_pct NUMERIC(6,3) NOT NULL,
  source_note TEXT,
  updated_by UUID,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 2. INDEXES
-- ============================================================

CREATE UNIQUE INDEX IF NOT EXISTS idx_ibge_strata_items_unique ON public.ibge_strata_items(strata_id, item_id);
CREATE INDEX IF NOT EXISTS idx_ibge_strata_items_strata ON public.ibge_strata_items(strata_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ibge_reference_prices_unique ON public.ibge_reference_prices(quarter, item_id);
CREATE INDEX IF NOT EXISTS idx_ibge_reference_prices_quarter ON public.ibge_reference_prices(quarter);

-- ============================================================
-- 3. FUNCTIONS (before policies)
-- ============================================================

-- Current quarter label, e.g. Q3-2026
CREATE OR REPLACE FUNCTION public.current_quarter_label()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT 'Q' || EXTRACT(QUARTER FROM CURRENT_DATE)::INT::TEXT || '-' || EXTRACT(YEAR FROM CURRENT_DATE)::INT::TEXT;
$$;

-- Item-level comparison for a quarter.
-- PrecoBR price = average of in-stock chain prices in cesta_basica_chain_prices (real scanned data).
-- IBGE price = admin-managed reference price for the quarter (NULL when not informed).
-- Prices are per cesta unit (price of the item as scanned) multiplied by the class quantity factor.
CREATE OR REPLACE FUNCTION public.get_ibge_comparison(p_quarter TEXT)
RETURNS TABLE(
  strata_id TEXT,
  item_id TEXT,
  item_name TEXT,
  category TEXT,
  unit TEXT,
  ibge_weight NUMERIC,
  quantity_factor NUMERIC,
  precobr_price NUMERIC,
  ibge_price NUMERIC,
  chains_count INTEGER,
  last_scanned_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    si.strata_id::TEXT,
    i.id::TEXT,
    i.name::TEXT,
    i.category::TEXT,
    i.unit::TEXT,
    si.ibge_weight::NUMERIC,
    si.quantity_factor::NUMERIC,
    ROUND(AVG(cp.price) FILTER (WHERE cp.in_stock), 2)::NUMERIC AS precobr_price,
    rp.ibge_price::NUMERIC,
    (COUNT(cp.id) FILTER (WHERE cp.in_stock))::INTEGER AS chains_count,
    MAX(cp.scanned_at) AS last_scanned_at
  FROM public.ibge_strata_items si
  JOIN public.cesta_basica_items i ON i.id = si.item_id
  LEFT JOIN public.cesta_basica_chain_prices cp ON cp.item_id = i.id
  LEFT JOIN public.ibge_reference_prices rp ON rp.item_id = i.id AND rp.quarter = p_quarter
  GROUP BY si.strata_id, i.id, i.name, i.category, i.unit, si.ibge_weight, si.quantity_factor, rp.ibge_price, i.sort_order
  ORDER BY si.strata_id, i.sort_order;
$$;

GRANT EXECUTE ON FUNCTION public.get_ibge_comparison(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_quarter_label() TO anon, authenticated;

-- ============================================================
-- 4. RLS
-- ============================================================

ALTER TABLE public.ibge_strata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibge_strata_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibge_reference_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibge_quarterly_ipca ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_ibge_strata" ON public.ibge_strata;
CREATE POLICY "public_read_ibge_strata" ON public.ibge_strata
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admins_manage_ibge_strata" ON public.ibge_strata;
CREATE POLICY "admins_manage_ibge_strata" ON public.ibge_strata
  FOR ALL TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "public_read_ibge_strata_items" ON public.ibge_strata_items;
CREATE POLICY "public_read_ibge_strata_items" ON public.ibge_strata_items
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admins_manage_ibge_strata_items" ON public.ibge_strata_items;
CREATE POLICY "admins_manage_ibge_strata_items" ON public.ibge_strata_items
  FOR ALL TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "public_read_ibge_reference_prices" ON public.ibge_reference_prices;
CREATE POLICY "public_read_ibge_reference_prices" ON public.ibge_reference_prices
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admins_manage_ibge_reference_prices" ON public.ibge_reference_prices;
CREATE POLICY "admins_manage_ibge_reference_prices" ON public.ibge_reference_prices
  FOR ALL TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "public_read_ibge_quarterly_ipca" ON public.ibge_quarterly_ipca;
CREATE POLICY "public_read_ibge_quarterly_ipca" ON public.ibge_quarterly_ipca
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admins_manage_ibge_quarterly_ipca" ON public.ibge_quarterly_ipca;
CREATE POLICY "admins_manage_ibge_quarterly_ipca" ON public.ibge_quarterly_ipca
  FOR ALL TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

-- ============================================================
-- 5. DATA API GRANTS
-- ============================================================

GRANT SELECT ON public.ibge_strata TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_strata TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_strata TO service_role;

GRANT SELECT ON public.ibge_strata_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_strata_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_strata_items TO service_role;

GRANT SELECT ON public.ibge_reference_prices TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_reference_prices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_reference_prices TO service_role;

GRANT SELECT ON public.ibge_quarterly_ipca TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_quarterly_ipca TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ibge_quarterly_ipca TO service_role;

-- ============================================================
-- 6. CONFIGURATION DATA (strata and basket composition only; no prices)
-- ============================================================

DO $$
BEGIN
  INSERT INTO public.ibge_strata (id, label, description, income_range, color, population_pct, sort_order) VALUES
    ('E', 'Classe E', 'Baixa renda',   'até R$ 1.518',          '#ef4444', 22, 1),
    ('D', 'Classe D', 'Média-baixa',   'R$ 1.518 – R$ 3.036',   '#f97316', 31, 2),
    ('C', 'Classe C', 'Média',         'R$ 3.036 – R$ 7.590',   '#eab308', 29, 3),
    ('B', 'Classe B', 'Média-alta',    'R$ 7.590 – R$ 15.180',  '#22c55e', 13, 4),
    ('A', 'Classe A', 'Alta renda',    'acima de R$ 15.180',    '#3b82f6',  5, 5)
  ON CONFLICT (id) DO NOTHING;

  -- Basket composition per class: all 13 DIEESE items; quantity_factor scales the basket
  -- (lower income spends proportionally more on staples) and ibge_weight is editable by admins.
  INSERT INTO public.ibge_strata_items (strata_id, item_id, quantity_factor, ibge_weight)
  SELECT s.id, i.id, 1, ROUND(100.0 / 13, 2)
  FROM public.ibge_strata s
  CROSS JOIN public.cesta_basica_items i
  ON CONFLICT (strata_id, item_id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'IBGE strata seed error: %', SQLERRM;
END $$;
