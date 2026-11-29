-- Cesta Básica Module
-- Tables: cesta_basica_items, cesta_basica_chain_prices

-- ============================================================
-- 1. TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.cesta_basica_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity NUMERIC(8,3) NOT NULL DEFAULT 1,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.cesta_basica_chain_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id TEXT NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  chain_id TEXT NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  price NUMERIC(10,2) NOT NULL,
  price_prev_month NUMERIC(10,2),
  price_prev_year NUMERIC(10,2),
  in_stock BOOLEAN NOT NULL DEFAULT true,
  scanned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 2. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_cesta_items_category ON public.cesta_basica_items(category);
CREATE INDEX IF NOT EXISTS idx_cesta_chain_prices_item ON public.cesta_basica_chain_prices(item_id);
CREATE INDEX IF NOT EXISTS idx_cesta_chain_prices_chain ON public.cesta_basica_chain_prices(chain_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cesta_chain_prices_unique ON public.cesta_basica_chain_prices(item_id, chain_id);

-- ============================================================
-- 3. RLS
-- ============================================================

ALTER TABLE public.cesta_basica_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cesta_basica_chain_prices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_cesta_items" ON public.cesta_basica_items;
CREATE POLICY "public_read_cesta_items" ON public.cesta_basica_items
FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "public_read_cesta_chain_prices" ON public.cesta_basica_chain_prices;
CREATE POLICY "public_read_cesta_chain_prices" ON public.cesta_basica_chain_prices
FOR SELECT TO public USING (true);

-- ============================================================
-- 4. DATA API GRANTS (required from Oct 30 2026)
-- ============================================================

GRANT SELECT ON public.cesta_basica_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cesta_basica_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cesta_basica_items TO service_role;

GRANT SELECT ON public.cesta_basica_chain_prices TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cesta_basica_chain_prices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cesta_basica_chain_prices TO service_role;

-- ============================================================
-- 5. MOCK DATA
-- ============================================================

DO $$
BEGIN
  -- Cesta Básica items (DIEESE standard 13 items)
  INSERT INTO public.cesta_basica_items (id, name, category, unit, quantity, description, sort_order) VALUES
    ('cb-arroz',      'Arroz',           'Cereais',    'kg',  6.0,  'Arroz branco tipo 1',                1),
    ('cb-feijao',     'Feijão',          'Leguminosas','kg',  4.5,  'Feijão carioca tipo 1',              2),
    ('cb-farinha',    'Farinha de Trigo','Cereais',    'kg',  3.0,  'Farinha de trigo especial',          3),
    ('cb-acucar',     'Açúcar',          'Condimentos','kg',  3.0,  'Açúcar cristal',                     4),
    ('cb-oleo',       'Óleo de Soja',    'Condimentos','l',   0.9,  'Óleo de soja refinado',              5),
    ('cb-manteiga',   'Manteiga',        'Laticínios', 'kg',  0.6,  'Manteiga com sal',                   6),
    ('cb-leite',      'Leite',           'Laticínios', 'l',   6.0,  'Leite integral UHT',                 7),
    ('cb-cafe',       'Café',            'Bebidas',    'g',   300.0,'Café torrado e moído',               8),
    ('cb-banana',     'Banana',          'Frutas',     'dz',  6.0,  'Banana prata ou nanica',             9),
    ('cb-batata',     'Batata',          'Hortaliças', 'kg',  6.0,  'Batata inglesa',                    10),
    ('cb-tomate',     'Tomate',          'Hortaliças', 'kg',  9.0,  'Tomate salada',                     11),
    ('cb-pao',        'Pão Francês',     'Panificação','kg',  6.0,  'Pão francês',                       12),
    ('cb-carne',      'Carne Bovina',    'Proteínas',  'kg',  6.0,  'Carne bovina (contrafilé)',          13)
  ON CONFLICT (id) DO NOTHING;

  -- Prices for Carrefour
  INSERT INTO public.cesta_basica_chain_prices (item_id, chain_id, price, price_prev_month, price_prev_year) VALUES
    ('cb-arroz',    'carrefour', 24.90, 23.50, 21.80),
    ('cb-feijao',   'carrefour', 18.90, 17.80, 15.20),
    ('cb-farinha',  'carrefour',  8.90,  8.50,  7.60),
    ('cb-acucar',   'carrefour', 12.90, 12.20, 10.80),
    ('cb-oleo',     'carrefour',  7.90,  7.50,  6.90),
    ('cb-manteiga', 'carrefour', 14.90, 14.20, 12.50),
    ('cb-leite',    'carrefour', 32.90, 31.50, 28.40),
    ('cb-cafe',     'carrefour', 18.90, 17.90, 15.80),
    ('cb-banana',   'carrefour', 12.90, 12.20, 10.90),
    ('cb-batata',   'carrefour', 19.90, 18.50, 16.20),
    ('cb-tomate',   'carrefour', 27.90, 25.80, 22.50),
    ('cb-pao',      'carrefour', 28.90, 27.50, 24.80),
    ('cb-carne',    'carrefour', 89.90, 85.50, 76.80)
  ON CONFLICT (item_id, chain_id) DO NOTHING;

  -- Prices for Assaí
  INSERT INTO public.cesta_basica_chain_prices (item_id, chain_id, price, price_prev_month, price_prev_year) VALUES
    ('cb-arroz',    'assai', 22.90, 21.80, 19.90),
    ('cb-feijao',   'assai', 16.90, 16.20, 13.80),
    ('cb-farinha',  'assai',  7.90,  7.60,  6.80),
    ('cb-acucar',   'assai', 11.90, 11.50,  9.90),
    ('cb-oleo',     'assai',  7.20,  6.90,  6.20),
    ('cb-manteiga', 'assai', 13.50, 12.90, 11.20),
    ('cb-leite',    'assai', 30.90, 29.80, 26.50),
    ('cb-cafe',     'assai', 17.50, 16.80, 14.50),
    ('cb-banana',   'assai', 11.90, 11.20,  9.80),
    ('cb-batata',   'assai', 17.90, 16.80, 14.50),
    ('cb-tomate',   'assai', 25.90, 24.20, 20.80),
    ('cb-pao',      'assai', 26.90, 25.50, 22.90),
    ('cb-carne',    'assai', 84.90, 80.50, 72.80)
  ON CONFLICT (item_id, chain_id) DO NOTHING;

  -- Prices for GPA (Pão de Açúcar)
  INSERT INTO public.cesta_basica_chain_prices (item_id, chain_id, price, price_prev_month, price_prev_year) VALUES
    ('cb-arroz',    'gpa', 26.90, 25.50, 23.20),
    ('cb-feijao',   'gpa', 19.90, 18.90, 16.50),
    ('cb-farinha',  'gpa',  9.50,  9.10,  8.20),
    ('cb-acucar',   'gpa', 13.50, 12.90, 11.50),
    ('cb-oleo',     'gpa',  8.50,  8.10,  7.40),
    ('cb-manteiga', 'gpa', 15.90, 15.20, 13.50),
    ('cb-leite',    'gpa', 34.90, 33.50, 30.20),
    ('cb-cafe',     'gpa', 19.90, 18.90, 16.80),
    ('cb-banana',   'gpa', 13.90, 13.20, 11.80),
    ('cb-batata',   'gpa', 21.90, 20.50, 17.80),
    ('cb-tomate',   'gpa', 29.90, 27.80, 24.50),
    ('cb-pao',      'gpa', 30.90, 29.50, 26.80),
    ('cb-carne',    'gpa', 94.90, 90.50, 82.80)
  ON CONFLICT (item_id, chain_id) DO NOTHING;

  -- Prices for Mateus
  INSERT INTO public.cesta_basica_chain_prices (item_id, chain_id, price, price_prev_month, price_prev_year) VALUES
    ('cb-arroz',    'mateus', 23.50, 22.50, 20.50),
    ('cb-feijao',   'mateus', 17.50, 16.80, 14.50),
    ('cb-farinha',  'mateus',  8.20,  7.90,  7.10),
    ('cb-acucar',   'mateus', 12.20, 11.80, 10.20),
    ('cb-oleo',     'mateus',  7.50,  7.20,  6.50),
    ('cb-manteiga', 'mateus', 14.20, 13.50, 11.80),
    ('cb-leite',    'mateus', 31.50, 30.20, 27.20),
    ('cb-cafe',     'mateus', 18.20, 17.20, 15.20),
    ('cb-banana',   'mateus', 12.20, 11.50, 10.20),
    ('cb-batata',   'mateus', 18.50, 17.50, 15.20),
    ('cb-tomate',   'mateus', 26.50, 24.80, 21.50),
    ('cb-pao',      'mateus', 27.50, 26.20, 23.50),
    ('cb-carne',    'mateus', 87.50, 83.20, 74.50)
  ON CONFLICT (item_id, chain_id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Cesta Basica mock data error: %', SQLERRM;
END $$;
