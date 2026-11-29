-- ============================================================
-- v1.5 Previsão de Demanda — seasonality + regional holidays
-- v1.6 Crowdsourcing de Preços — user-reported prices
-- ============================================================

-- ── Regional holidays ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.regional_holidays (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  holiday_date  DATE NOT NULL,
  state_code    TEXT,                     -- NULL = national
  region        TEXT,
  holiday_type  TEXT NOT NULL DEFAULT 'public',  -- public | religious | commercial
  impact_level  TEXT NOT NULL DEFAULT 'medium',  -- low | medium | high
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_regional_holidays_date  ON public.regional_holidays (holiday_date);
CREATE INDEX IF NOT EXISTS idx_regional_holidays_state ON public.regional_holidays (state_code);

-- ── Demand / price seasonality patterns ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.demand_seasonality (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  month_of_year   SMALLINT NOT NULL CHECK (month_of_year BETWEEN 1 AND 12),
  week_of_month   SMALLINT CHECK (week_of_month BETWEEN 1 AND 5),
  state_code      TEXT,
  avg_price_index NUMERIC(6,4) NOT NULL DEFAULT 1.0,  -- 1.0 = baseline
  demand_index    NUMERIC(6,4) NOT NULL DEFAULT 1.0,
  sample_years    SMALLINT NOT NULL DEFAULT 1,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_demand_seasonality_unique
  ON public.demand_seasonality (product_id, month_of_year, COALESCE(week_of_month, 0), COALESCE(state_code, ''));

-- ── Demand forecasts (computed peaks) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.demand_forecasts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    chain_id            TEXT REFERENCES public.supermarket_chains(id) ON DELETE SET NULL,
  state_code          TEXT,
  forecast_date       DATE NOT NULL,
  base_price          NUMERIC(10,2),
  predicted_price     NUMERIC(10,2) NOT NULL,
  lower_bound         NUMERIC(10,2),
  upper_bound         NUMERIC(10,2),
  pct_change_expected NUMERIC(6,2),
  confidence          NUMERIC(4,2) DEFAULT 0.75,
  peak_risk           TEXT NOT NULL DEFAULT 'low',  -- low | medium | high | critical
  drivers             JSONB DEFAULT '[]',           -- ["holiday:Natal","cross_price:arroz","seasonality"]
  computed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_demand_forecasts
  ON public.demand_forecasts (product_id, COALESCE(chain_id, ''), COALESCE(state_code, ''), forecast_date);

CREATE INDEX IF NOT EXISTS idx_demand_forecasts_product  ON public.demand_forecasts (product_id);
CREATE INDEX IF NOT EXISTS idx_demand_forecasts_date     ON public.demand_forecasts (forecast_date);
CREATE INDEX IF NOT EXISTS idx_demand_forecasts_risk     ON public.demand_forecasts (peak_risk);

-- ── Cross-price correlations ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cross_price_correlations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_a_id    TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_b_id    TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  correlation     NUMERIC(5,4) NOT NULL,  -- -1 to 1
  lag_days        SMALLINT NOT NULL DEFAULT 0,
  sample_size     INT NOT NULL DEFAULT 0,
  computed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_a_id, product_b_id, lag_days)
);

-- ── v1.6 Crowdsourced price reports ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crowdsourced_prices (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id      TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  product_name    TEXT NOT NULL,          -- free-text if product_id is NULL
  barcode         TEXT,
    chain_id        TEXT REFERENCES public.supermarket_chains(id) ON DELETE SET NULL,
  chain_name      TEXT,                   -- free-text if chain_id is NULL
  city            TEXT,
  state_code      TEXT,
  price           NUMERIC(10,2) NOT NULL,
  unit            TEXT,
  purchase_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  photo_url       TEXT,
  notes           TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected | duplicate
  reviewed_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  upvotes         INT NOT NULL DEFAULT 0,
  downvotes       INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crowdsourced_product  ON public.crowdsourced_prices (product_id);
CREATE INDEX IF NOT EXISTS idx_crowdsourced_status   ON public.crowdsourced_prices (status);
CREATE INDEX IF NOT EXISTS idx_crowdsourced_user     ON public.crowdsourced_prices (user_id);
CREATE INDEX IF NOT EXISTS idx_crowdsourced_date     ON public.crowdsourced_prices (purchase_date DESC);

-- ── Crowdsourced votes ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crowdsourced_votes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id   UUID NOT NULL REFERENCES public.crowdsourced_prices(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vote        SMALLINT NOT NULL CHECK (vote IN (-1, 1)),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (report_id, user_id)
);

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE public.regional_holidays       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demand_seasonality      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demand_forecasts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cross_price_correlations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crowdsourced_prices     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crowdsourced_votes      ENABLE ROW LEVEL SECURITY;

-- Read-only for authenticated users
CREATE POLICY "auth_read_holidays"        ON public.regional_holidays        FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_seasonality"     ON public.demand_seasonality       FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_forecasts"       ON public.demand_forecasts         FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_correlations"    ON public.cross_price_correlations FOR SELECT TO authenticated USING (true);

-- Crowdsourced prices: users can insert/read their own; approved visible to all
CREATE POLICY "auth_insert_crowdsourced"  ON public.crowdsourced_prices FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "auth_read_crowdsourced"    ON public.crowdsourced_prices FOR SELECT TO authenticated USING (status = 'approved' OR auth.uid() = user_id);
CREATE POLICY "auth_update_own_crowdsourced" ON public.crowdsourced_prices FOR UPDATE TO authenticated USING (auth.uid() = user_id AND status = 'pending');

-- Votes
CREATE POLICY "auth_insert_vote"  ON public.crowdsourced_votes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "auth_read_votes"   ON public.crowdsourced_votes FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_delete_vote"  ON public.crowdsourced_votes FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ── Seed: regional holidays (Brazil 2026) ────────────────────────────────────
INSERT INTO public.regional_holidays (name, holiday_date, state_code, region, holiday_type, impact_level) VALUES
  ('Confraternização Universal',  '2026-01-01', NULL, NULL, 'public', 'high'),
  ('Carnaval',                    '2026-02-16', NULL, NULL, 'religious', 'high'),
  ('Carnaval',                    '2026-02-17', NULL, NULL, 'religious', 'high'),
  ('Quarta-feira de Cinzas',      '2026-02-18', NULL, NULL, 'religious', 'medium'),
  ('Tiradentes',                  '2026-04-21', NULL, NULL, 'public', 'medium'),
  ('Dia do Trabalho',             '2026-05-01', NULL, NULL, 'public', 'high'),
  ('Corpus Christi',              '2026-06-04', NULL, NULL, 'religious', 'medium'),
  ('Independência do Brasil',     '2026-09-07', NULL, NULL, 'public', 'medium'),
  ('Nossa Sra. Aparecida',        '2026-10-12', NULL, NULL, 'religious', 'medium'),
  ('Finados',                     '2026-11-02', NULL, NULL, 'religious', 'medium'),
  ('Proclamação da República',    '2026-11-15', NULL, NULL, 'public', 'medium'),
  ('Natal',                       '2026-12-25', NULL, NULL, 'religious', 'high'),
  ('Véspera de Natal',            '2026-12-24', NULL, NULL, 'commercial', 'high'),
  ('Véspera de Ano Novo',         '2026-12-31', NULL, NULL, 'commercial', 'high'),
  -- Regional
  ('Aniversário de SP',           '2026-01-25', 'SP', 'Sudeste', 'public', 'medium'),
  ('São João',                    '2026-06-24', 'AL', 'Nordeste', 'religious', 'high'),
  ('São João',                    '2026-06-24', 'PE', 'Nordeste', 'religious', 'high'),
  ('São João',                    '2026-06-24', 'BA', 'Nordeste', 'religious', 'high'),
  ('Farroupilha',                 '2026-09-20', 'RS', 'Sul', 'public', 'medium')
ON CONFLICT DO NOTHING;

-- ── Seed: demand forecasts (sample peaks) ────────────────────────────────────
INSERT INTO public.demand_forecasts (product_id, state_code, forecast_date, base_price, predicted_price, lower_bound, upper_bound, pct_change_expected, confidence, peak_risk, drivers)
SELECT
  p.id,
  NULL,
  CURRENT_DATE + (n * INTERVAL '7 days'),
  cp.avg_price,
  cp.avg_price * (1 + (RANDOM() * 0.15)),
  cp.avg_price * (1 + (RANDOM() * 0.05)),
  cp.avg_price * (1 + (RANDOM() * 0.25)),
  ROUND((RANDOM() * 15)::NUMERIC, 2),
  ROUND((0.6 + RANDOM() * 0.35)::NUMERIC, 2),
  CASE WHEN RANDOM() < 0.2 THEN 'high' WHEN RANDOM() < 0.5 THEN 'medium' ELSE 'low' END,
  '["seasonality"]'::JSONB
FROM public.products p
CROSS JOIN generate_series(1, 8) AS n
JOIN LATERAL (
  SELECT COALESCE(AVG(price), 10) AS avg_price
  FROM public.chain_prices
  WHERE product_id = p.id
) cp ON true
WHERE p.id IN (SELECT id FROM public.products LIMIT 10)
ON CONFLICT DO NOTHING;
