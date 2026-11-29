-- Per-chain store URL + scraper configuration used by the price scan functions

-- 1. Table
CREATE TABLE IF NOT EXISTS public.chain_store_configs (
  chain_id TEXT PRIMARY KEY REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  store_url TEXT,
  scraper_type TEXT NOT NULL DEFAULT 'vtex',
  is_active BOOLEAN NOT NULL DEFAULT true,
  request_delay_ms INTEGER NOT NULL DEFAULT 150,
  max_requests INTEGER NOT NULL DEFAULT 80,
  notes TEXT,
  last_test_status TEXT,
  last_test_at TIMESTAMPTZ,
  last_test_message TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chain_store_configs_scraper_check CHECK (scraper_type IN ('vtex', 'custom', 'none')),
  CONSTRAINT chain_store_configs_test_status_check CHECK (last_test_status IS NULL OR last_test_status IN ('ok', 'blocked', 'error')),
  CONSTRAINT chain_store_configs_delay_range CHECK (request_delay_ms >= 0 AND request_delay_ms <= 10000),
  CONSTRAINT chain_store_configs_max_requests_range CHECK (max_requests >= 1 AND max_requests <= 1000)
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_chain_store_configs_active ON public.chain_store_configs(is_active);
CREATE INDEX IF NOT EXISTS idx_chain_store_configs_scraper ON public.chain_store_configs(scraper_type);

-- 3. updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chain_store_configs_updated_at ON public.chain_store_configs;
CREATE TRIGGER chain_store_configs_updated_at
  BEFORE UPDATE ON public.chain_store_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. RLS (read: analysts+, write: admins+)
ALTER TABLE public.chain_store_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chain_store_configs_select" ON public.chain_store_configs;
CREATE POLICY "chain_store_configs_select" ON public.chain_store_configs
  FOR SELECT TO authenticated USING (public.has_min_role('analyst'));

DROP POLICY IF EXISTS "chain_store_configs_insert" ON public.chain_store_configs;
CREATE POLICY "chain_store_configs_insert" ON public.chain_store_configs
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "chain_store_configs_update" ON public.chain_store_configs;
CREATE POLICY "chain_store_configs_update" ON public.chain_store_configs
  FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "chain_store_configs_delete" ON public.chain_store_configs;
CREATE POLICY "chain_store_configs_delete" ON public.chain_store_configs
  FOR DELETE TO authenticated USING (public.has_min_role('admin'));

-- 5. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_store_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_store_configs TO service_role;

-- 6. Seed: one row per chain, pre-filled with the known store hosts
INSERT INTO public.chain_store_configs (chain_id, store_url, scraper_type)
SELECT
  sc.id,
  h.host,
  CASE WHEN h.host IS NULL THEN 'none' ELSE 'vtex' END
FROM public.supermarket_chains sc
LEFT JOIN (
  VALUES
    ('chain-zaffari', 'www.zaffari.com.br'),
    ('chain-giassi', 'www.giassi.com.br'),
    ('chain-bistek', 'www.bistek.com.br'),
    ('chain-muffato', 'www.supermuffato.com.br'),
    ('chain-super-muffato-mt', 'www.supermuffato.com.br'),
    ('chain-super-muffato-pe', 'www.supermuffato.com.br'),
    ('chain-savegnago', 'www.savegnago.com.br'),
    ('chain-supernosso-df', 'www.supernosso.com'),
    ('chain-super-nosso-es', 'www.supernosso.com'),
    ('chain-prezunic', 'www.prezunic.com.br'),
    ('chain-oba', 'www.hortifruti.com.br'),
    ('chain-hortifruti', 'www.hortifruti.com.br'),
    ('chain-bretas-go', 'www.bretas.com.br'),
    ('chain-gbarbosa-ba', 'www.gbarbosa.com.br'),
    ('chain-cencosud', 'www.gbarbosa.com.br'),
    ('chain-mambo', 'www.mambo.com.br'),
    ('chain-superprix', 'www.superprix.com.br'),
    ('chain-carrefour', 'mercado.carrefour.com.br'),
    ('chain-assai', 'www.assai.com.br'),
    ('chain-atacadao', 'www.atacadao.com.br'),
    ('chain-gpa', 'www.paodeacucar.com'),
    ('chain-pao-de-acucar-pr', 'www.paodeacucar.com'),
    ('chain-comper-go', 'www.comper.com.br'),
    ('chain-comper-ms', 'www.comper.com.br'),
    ('chain-fort-atacadista', 'www.fortatacadista.com.br'),
    ('chain-fort-atacadista-ms', 'www.fortatacadista.com.br'),
    ('chain-tenda', 'www.tendaatacado.com.br')
) AS h(chain_id, host) ON h.chain_id = sc.id
ON CONFLICT (chain_id) DO NOTHING;
