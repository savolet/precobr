-- PrecoBR: Salary-Tier Intelligent Basket Reports
-- Tables: salary_basket_definitions, salary_basket_items, salary_basket_monthly_snapshots
-- Tracks Cesta, Cesta-10, Cesta-20, Cesta-30, Cesta-40, Cesta-50 per salary tier (1SM–5SM)

-- ============================================================
-- 1. TABLES
-- ============================================================

-- Basket type definitions per salary tier
CREATE TABLE IF NOT EXISTS public.salary_basket_definitions (
  id TEXT PRIMARY KEY,                          -- e.g. '1sm-cesta', '2sm-cesta-10'
  salary_tier INTEGER NOT NULL,                 -- 1, 2, 3, 4, 5 (multiples of SM)
  basket_type TEXT NOT NULL,                    -- 'cesta', 'cesta-10', 'cesta-20', 'cesta-30', 'cesta-40', 'cesta-50'
  extension_pct NUMERIC(5,2) NOT NULL DEFAULT 0, -- 0, 10, 20, 30, 40, 50
  label TEXT NOT NULL,                          -- display label
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Items composing each basket definition (product list)
CREATE TABLE IF NOT EXISTS public.salary_basket_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  basket_id TEXT NOT NULL REFERENCES public.salary_basket_definitions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  quantity_multiplier NUMERIC(8,3) NOT NULL DEFAULT 1.0, -- how much more than base quantity
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Monthly snapshots: records the total cost of each basket per month
CREATE TABLE IF NOT EXISTS public.salary_basket_monthly_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  basket_id TEXT NOT NULL REFERENCES public.salary_basket_definitions(id) ON DELETE CASCADE,
  snapshot_month DATE NOT NULL,                 -- first day of the month, e.g. 2026-09-01
  avg_total_cost NUMERIC(10,2) NOT NULL,        -- average across all chains
  min_total_cost NUMERIC(10,2),                 -- cheapest chain total
  max_total_cost NUMERIC(10,2),                 -- most expensive chain total
  cheapest_chain_id TEXT REFERENCES public.supermarket_chains(id),
  salary_value NUMERIC(10,2) NOT NULL,          -- SM value at time of snapshot
  pct_of_salary NUMERIC(6,2),                   -- avg_total_cost / salary_value * 100
  item_count INTEGER NOT NULL DEFAULT 13,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 2. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_sbd_salary_tier ON public.salary_basket_definitions(salary_tier);
CREATE INDEX IF NOT EXISTS idx_sbd_basket_type ON public.salary_basket_definitions(basket_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sbd_unique ON public.salary_basket_definitions(salary_tier, basket_type);

CREATE INDEX IF NOT EXISTS idx_sbi_basket_id ON public.salary_basket_items(basket_id);
CREATE INDEX IF NOT EXISTS idx_sbi_item_id ON public.salary_basket_items(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sbi_unique ON public.salary_basket_items(basket_id, item_id);

CREATE INDEX IF NOT EXISTS idx_sbms_basket_id ON public.salary_basket_monthly_snapshots(basket_id);
CREATE INDEX IF NOT EXISTS idx_sbms_month ON public.salary_basket_monthly_snapshots(snapshot_month);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sbms_unique ON public.salary_basket_monthly_snapshots(basket_id, snapshot_month);

-- ============================================================
-- 3. RLS
-- ============================================================

ALTER TABLE public.salary_basket_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_basket_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_basket_monthly_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_salary_basket_definitions" ON public.salary_basket_definitions;
CREATE POLICY "public_read_salary_basket_definitions" ON public.salary_basket_definitions
FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admin_write_salary_basket_definitions" ON public.salary_basket_definitions;
CREATE POLICY "admin_write_salary_basket_definitions" ON public.salary_basket_definitions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
);

DROP POLICY IF EXISTS "public_read_salary_basket_items" ON public.salary_basket_items;
CREATE POLICY "public_read_salary_basket_items" ON public.salary_basket_items
FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admin_write_salary_basket_items" ON public.salary_basket_items;
CREATE POLICY "admin_write_salary_basket_items" ON public.salary_basket_items
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
);

DROP POLICY IF EXISTS "public_read_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots;
CREATE POLICY "public_read_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots
FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "admin_write_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots;
CREATE POLICY "admin_write_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'admin' OR au.raw_app_meta_data->>'role' = 'admin')
  )
);

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.salary_basket_definitions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_definitions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_definitions TO service_role;

GRANT SELECT ON public.salary_basket_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_items TO service_role;

GRANT SELECT ON public.salary_basket_monthly_snapshots TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_monthly_snapshots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_basket_monthly_snapshots TO service_role;

-- ============================================================
-- 4. SEED DATA: Basket Definitions (1SM–5SM × 6 basket types)
-- ============================================================

DO $$
DECLARE
  tiers INTEGER[] := ARRAY[1, 2, 3, 4, 5];
  basket_types TEXT[] := ARRAY['cesta', 'cesta-10', 'cesta-20', 'cesta-30', 'cesta-40', 'cesta-50'];
  ext_pcts NUMERIC[] := ARRAY[0, 10, 20, 30, 40, 50];
  t INTEGER;
  bt TEXT;
  ep NUMERIC;
  bid TEXT;
  blabel TEXT;
  bdesc TEXT;
  i INTEGER;
  j INTEGER;
BEGIN
  FOR i IN 1..array_length(tiers, 1) LOOP
    t := tiers[i];
    FOR j IN 1..array_length(basket_types, 1) LOOP
      bt := basket_types[j];
      ep := ext_pcts[j];
      bid := t::TEXT || 'sm-' || bt;
      IF ep = 0 THEN
        blabel := t::TEXT || ' SM — Cesta Básica';
        bdesc := 'Cesta básica padrão DIEESE para renda de ' || t::TEXT || ' salário(s) mínimo(s)';
      ELSE
        blabel := t::TEXT || ' SM — Cesta +' || ep::INTEGER::TEXT || '%';
        bdesc := 'Cesta básica ampliada em ' || ep::INTEGER::TEXT || '% para renda de ' || t::TEXT || ' salário(s) mínimo(s)';
      END IF;

      INSERT INTO public.salary_basket_definitions (id, salary_tier, basket_type, extension_pct, label, description)
      VALUES (bid, t, bt, ep, blabel, bdesc)
      ON CONFLICT (salary_tier, basket_type) DO UPDATE SET
        label = EXCLUDED.label,
        description = EXCLUDED.description,
        updated_at = CURRENT_TIMESTAMP;
    END LOOP;
  END LOOP;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'salary_basket_definitions seed error: %', SQLERRM;
END $$;

-- ============================================================
-- 5. SEED DATA: Basket Items (all 13 DIEESE items per basket)
--    quantity_multiplier = 1 + extension_pct/100
-- ============================================================

DO $$
DECLARE
  tiers INTEGER[] := ARRAY[1, 2, 3, 4, 5];
  basket_types TEXT[] := ARRAY['cesta', 'cesta-10', 'cesta-20', 'cesta-30', 'cesta-40', 'cesta-50'];
  ext_pcts NUMERIC[] := ARRAY[0, 10, 20, 30, 40, 50];
  item_ids TEXT[] := ARRAY['cb-carne','cb-leite','cb-feijao','cb-arroz','cb-farinha','cb-batata','cb-tomate','cb-pao','cb-cafe','cb-banana','cb-acucar','cb-oleo','cb-manteiga'];
  t INTEGER;
  bt TEXT;
  ep NUMERIC;
  bid TEXT;
  qmult NUMERIC;
  iid TEXT;
  i INTEGER;
  j INTEGER;
  k INTEGER;
BEGIN
  FOR i IN 1..array_length(tiers, 1) LOOP
    t := tiers[i];
    FOR j IN 1..array_length(basket_types, 1) LOOP
      bt := basket_types[j];
      ep := ext_pcts[j];
      bid := t::TEXT || 'sm-' || bt;
      qmult := 1.0 + (ep / 100.0);

      FOR k IN 1..array_length(item_ids, 1) LOOP
        iid := item_ids[k];
        INSERT INTO public.salary_basket_items (basket_id, item_id, quantity_multiplier, sort_order)
        VALUES (bid, iid, qmult, k)
        ON CONFLICT (basket_id, item_id) DO UPDATE SET
          quantity_multiplier = EXCLUDED.quantity_multiplier;
      END LOOP;
    END LOOP;
  END LOOP;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'salary_basket_items seed error: %', SQLERRM;
END $$;

-- ============================================================
-- 6. SEED DATA: Monthly Snapshots for last 6 months
--    Uses avg prices from cesta_basica_chain_prices
-- ============================================================

DO $$
DECLARE
  tiers INTEGER[] := ARRAY[1, 2, 3, 4, 5];
  basket_types TEXT[] := ARRAY['cesta', 'cesta-10', 'cesta-20', 'cesta-30', 'cesta-40', 'cesta-50'];
  ext_pcts NUMERIC[] := ARRAY[0, 10, 20, 30, 40, 50];
  salario_minimo NUMERIC := 1518.00;
  months_back INTEGER[] := ARRAY[0, 1, 2, 3, 4, 5];
  t INTEGER;
  bt TEXT;
  ep NUMERIC;
  bid TEXT;
  qmult NUMERIC;
  snap_month DATE;
  base_avg NUMERIC;
  base_min NUMERIC;
  base_max NUMERIC;
  cheapest_chain TEXT;
  adj_avg NUMERIC;
  adj_min NUMERIC;
  adj_max NUMERIC;
  inflation_factor NUMERIC;
  i INTEGER;
  j INTEGER;
  m INTEGER;
BEGIN
  -- Get current base basket avg/min/max from existing chain prices
  SELECT
    AVG(chain_total),
    MIN(chain_total),
    MAX(chain_total),
    (SELECT chain_id FROM (
      SELECT chain_id, SUM(price) AS ct FROM public.cesta_basica_chain_prices GROUP BY chain_id ORDER BY ct ASC LIMIT 1
    ) sub)
  INTO base_avg, base_min, base_max, cheapest_chain
  FROM (
    SELECT chain_id, SUM(price) AS chain_total
    FROM public.cesta_basica_chain_prices
    GROUP BY chain_id
  ) chain_totals;

  IF base_avg IS NULL THEN
    base_avg := 650.00;
    base_min := 580.00;
    base_max := 720.00;
  END IF;

  FOR i IN 1..array_length(tiers, 1) LOOP
    t := tiers[i];
    FOR j IN 1..array_length(basket_types, 1) LOOP
      bt := basket_types[j];
      ep := ext_pcts[j];
      bid := t::TEXT || 'sm-' || bt;
      qmult := 1.0 + (ep / 100.0);

      FOR m IN 1..array_length(months_back, 1) LOOP
        snap_month := DATE_TRUNC('month', CURRENT_DATE - (months_back[m] || ' months')::INTERVAL)::DATE;
        -- Apply ~2% monthly deflation going back in time
        inflation_factor := POWER(0.975, months_back[m]);
        adj_avg := ROUND((base_avg * qmult * inflation_factor)::NUMERIC, 2);
        adj_min := ROUND((base_min * qmult * inflation_factor)::NUMERIC, 2);
        adj_max := ROUND((base_max * qmult * inflation_factor)::NUMERIC, 2);

        INSERT INTO public.salary_basket_monthly_snapshots
          (basket_id, snapshot_month, avg_total_cost, min_total_cost, max_total_cost, cheapest_chain_id, salary_value, pct_of_salary, item_count)
        VALUES (
          bid,
          snap_month,
          adj_avg,
          adj_min,
          adj_max,
          cheapest_chain,
          salario_minimo * t,
          ROUND((adj_avg / (salario_minimo * t) * 100)::NUMERIC, 2),
          13
        )
        ON CONFLICT (basket_id, snapshot_month) DO UPDATE SET
          avg_total_cost = EXCLUDED.avg_total_cost,
          min_total_cost = EXCLUDED.min_total_cost,
          max_total_cost = EXCLUDED.max_total_cost,
          pct_of_salary = EXCLUDED.pct_of_salary;
      END LOOP;
    END LOOP;
  END LOOP;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'salary_basket_snapshots seed error: %', SQLERRM;
END $$;
