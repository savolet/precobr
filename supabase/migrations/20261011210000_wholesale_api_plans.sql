-- v1.9: Wholesale chains coverage
-- v2.0: API access plans

-- Wholesale chains table
CREATE TABLE IF NOT EXISTS public.wholesale_chains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'atacado', -- 'atacado' | 'hipermarket'
  region text NOT NULL DEFAULT 'Nacional',
  avg_savings_pct numeric(5,2) DEFAULT 0,
  product_count integer DEFAULT 0,
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- Wholesale prices table
CREATE TABLE IF NOT EXISTS public.wholesale_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id uuid REFERENCES public.wholesale_chains(id) ON DELETE CASCADE,
  product_id text REFERENCES public.products(id) ON DELETE CASCADE,
  wholesale_price numeric(10,2) NOT NULL,
  retail_avg_price numeric(10,2),
  unit_description text,
  min_quantity integer DEFAULT 1,
  scanned_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wholesale_prices_chain ON public.wholesale_prices(chain_id);
CREATE INDEX IF NOT EXISTS idx_wholesale_prices_product ON public.wholesale_prices(product_id);
CREATE INDEX IF NOT EXISTS idx_wholesale_prices_scanned ON public.wholesale_prices(scanned_at DESC);

-- API plans table
CREATE TABLE IF NOT EXISTS public.api_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  price_brl numeric(10,2) DEFAULT 0,
  requests_per_month integer DEFAULT 1000,
  rate_limit_per_min integer DEFAULT 10,
  features jsonb DEFAULT '[]'::jsonb,
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- API keys table
CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.api_plans(id),
  name text NOT NULL DEFAULT 'Minha Chave',
  key_hash text NOT NULL UNIQUE,
  key_prefix text NOT NULL,
  requests_this_month integer DEFAULT 0,
  last_used_at timestamptz,
  status text NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
  created_at timestamptz DEFAULT now(),
  expires_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user ON public.api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON public.api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_keys_status ON public.api_keys(status);

-- API usage log
CREATE TABLE IF NOT EXISTS public.api_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  api_key_id uuid REFERENCES public.api_keys(id) ON DELETE SET NULL,
  endpoint text NOT NULL,
  method text NOT NULL DEFAULT 'GET',
  status_code integer,
  response_ms integer,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_usage_key ON public.api_usage_log(api_key_id);
CREATE INDEX IF NOT EXISTS idx_api_usage_created ON public.api_usage_log(created_at DESC);

-- RLS
ALTER TABLE public.wholesale_chains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wholesale_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_usage_log ENABLE ROW LEVEL SECURITY;

-- Wholesale chains: public read
CREATE POLICY "wholesale_chains_read" ON public.wholesale_chains
  FOR SELECT USING (true);

-- Wholesale prices: public read
CREATE POLICY "wholesale_prices_read" ON public.wholesale_prices
  FOR SELECT USING (true);

-- API plans: public read
CREATE POLICY "api_plans_read" ON public.api_plans
  FOR SELECT USING (true);

-- API keys: users manage their own
CREATE POLICY "api_keys_own_read" ON public.api_keys
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "api_keys_own_insert" ON public.api_keys
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "api_keys_own_update" ON public.api_keys
  FOR UPDATE USING (auth.uid() = user_id);

-- API usage: users see their own
CREATE POLICY "api_usage_own_read" ON public.api_usage_log
  FOR SELECT USING (
    api_key_id IN (SELECT id FROM public.api_keys WHERE user_id = auth.uid())
  );

-- Seed wholesale chains
INSERT INTO public.wholesale_chains (slug, name, type, region, avg_savings_pct, product_count) VALUES
  ('atacadao', 'Atacadão', 'atacado', 'Nacional', 18.4, 312),
  ('assai', 'Assaí Atacadista', 'atacado', 'Nacional', 16.9, 287),
  ('makro', 'Makro', 'atacado', 'Nacional', 15.2, 245),
  ('sams-club', 'Sam''s Club', 'hipermarket', 'Nacional', 14.1, 198),
  ('tenda', 'Tenda Atacado', 'atacado', 'Sul/Sudeste', 17.3, 221)
ON CONFLICT (slug) DO NOTHING;

-- Seed API plans
INSERT INTO public.api_plans (slug, name, price_brl, requests_per_month, rate_limit_per_min, features) VALUES
  ('free', 'Free', 0, 1000, 10, '["products","chains"]'::jsonb),
  ('pro', 'Pro', 149.00, 50000, 100, '["products","chains","basket","price-trends","wholesale","regional"]'::jsonb),
  ('enterprise', 'Enterprise', 0, -1, 1000, '["products","chains","basket","price-trends","wholesale","regional","webhooks","bulk-export"]'::jsonb)
ON CONFLICT (slug) DO NOTHING;
