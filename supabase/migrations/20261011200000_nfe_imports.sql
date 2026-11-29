-- ── NF-e / SEFAZ Import Tables ────────────────────────────────────────────────
-- Migration: 20261011200000_nfe_imports.sql
-- Purpose: Store NF-e import records and extracted product prices

-- 1. NF-e Imports (header record per nota fiscal)
CREATE TABLE IF NOT EXISTS public.nfe_imports (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  chave_nfe           TEXT,
  numero_nf           TEXT,
  data_emissao        TIMESTAMPTZ,
  emitente_cnpj       TEXT NOT NULL,
  emitente_nome       TEXT NOT NULL,
  emitente_fantasia   TEXT,
  emitente_uf         TEXT,
  emitente_municipio  TEXT,
  valor_total         NUMERIC(12, 2) DEFAULT 0,
  produtos_importados INTEGER DEFAULT 0,
  status              TEXT DEFAULT 'imported',
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- 2. NF-e Product Prices (one row per product per nota)
CREATE TABLE IF NOT EXISTS public.nfe_product_prices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nfe_import_id       UUID REFERENCES public.nfe_imports(id) ON DELETE CASCADE,
  user_id             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  codigo_produto      TEXT,
  nome_produto        TEXT NOT NULL,
  ean_gtin            TEXT,
  ncm                 TEXT,
  cfop                TEXT,
  unidade             TEXT,
  quantidade          NUMERIC(12, 4) DEFAULT 1,
  preco_unitario      NUMERIC(12, 4) NOT NULL,
  valor_total_item    NUMERIC(12, 2),
  emitente_cnpj       TEXT,
  emitente_nome       TEXT,
  emitente_uf         TEXT,
  emitente_municipio  TEXT,
  data_emissao        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_nfe_imports_user_id
  ON public.nfe_imports(user_id);

CREATE INDEX IF NOT EXISTS idx_nfe_imports_emitente_cnpj
  ON public.nfe_imports(emitente_cnpj);

CREATE INDEX IF NOT EXISTS idx_nfe_imports_data_emissao
  ON public.nfe_imports(data_emissao);

CREATE INDEX IF NOT EXISTS idx_nfe_product_prices_nfe_import_id
  ON public.nfe_product_prices(nfe_import_id);

CREATE INDEX IF NOT EXISTS idx_nfe_product_prices_ean_gtin
  ON public.nfe_product_prices(ean_gtin)
  WHERE ean_gtin IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nfe_product_prices_nome_produto
  ON public.nfe_product_prices(nome_produto);

CREATE INDEX IF NOT EXISTS idx_nfe_product_prices_emitente_uf
  ON public.nfe_product_prices(emitente_uf);

CREATE INDEX IF NOT EXISTS idx_nfe_product_prices_data_emissao
  ON public.nfe_product_prices(data_emissao);

-- 4. Enable RLS
ALTER TABLE public.nfe_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nfe_product_prices ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies — nfe_imports
DROP POLICY IF EXISTS "users_manage_own_nfe_imports" ON public.nfe_imports;
CREATE POLICY "users_manage_own_nfe_imports"
  ON public.nfe_imports
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "analysts_view_all_nfe_imports" ON public.nfe_imports;
CREATE POLICY "analysts_view_all_nfe_imports"
  ON public.nfe_imports
  FOR SELECT
  TO authenticated
  USING (true);

-- 6. RLS Policies — nfe_product_prices
DROP POLICY IF EXISTS "users_manage_own_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "users_manage_own_nfe_product_prices"
  ON public.nfe_product_prices
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "analysts_view_all_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "analysts_view_all_nfe_product_prices"
  ON public.nfe_product_prices
  FOR SELECT
  TO authenticated
  USING (true);
