-- v1.3 Score de Competitividade por Rede
-- v1.4 Detecção de Cartel

-- ── 1. Tables ─────────────────────────────────────────────────────────────────

-- Competitiveness scores: per chain, category, state, computed periodically
CREATE TABLE IF NOT EXISTS public.chain_competitiveness_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chain_name TEXT NOT NULL,
    state_code TEXT NOT NULL,           -- e.g. 'SP', 'AL', 'ALL' for national
    category TEXT NOT NULL,             -- e.g. 'Laticínios', 'Carnes', 'ALL'
    score NUMERIC(5,2) NOT NULL,        -- 0–100 (100 = cheapest)
    avg_price NUMERIC(10,2),
    min_price NUMERIC(10,2),
    max_price NUMERIC(10,2),
    product_count INTEGER DEFAULT 0,
    rank_position INTEGER,
    rank_total INTEGER,
    computed_at TIMESTAMPTZ DEFAULT now(),
    period_start TIMESTAMPTZ,
    period_end TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Cartel alerts: suspicious simultaneous price increases
CREATE TABLE IF NOT EXISTS public.cartel_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    category TEXT,
    chains_involved TEXT[] NOT NULL,    -- array of chain names
    chain_count INTEGER NOT NULL,
    price_before NUMERIC(10,2),
    price_after NUMERIC(10,2),
    pct_change NUMERIC(6,2) NOT NULL,
    time_window_minutes INTEGER NOT NULL DEFAULT 60,
    first_change_at TIMESTAMPTZ NOT NULL,
    last_change_at TIMESTAMPTZ NOT NULL,
    state_code TEXT,
    severity TEXT NOT NULL DEFAULT 'medium', -- 'low','medium','high','critical'
    status TEXT NOT NULL DEFAULT 'open',     -- 'open','reviewed','dismissed','confirmed'
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ── 2. Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_comp_scores_chain ON public.chain_competitiveness_scores(chain_name);
CREATE INDEX IF NOT EXISTS idx_comp_scores_state ON public.chain_competitiveness_scores(state_code);
CREATE INDEX IF NOT EXISTS idx_comp_scores_category ON public.chain_competitiveness_scores(category);
CREATE INDEX IF NOT EXISTS idx_comp_scores_computed ON public.chain_competitiveness_scores(computed_at DESC);

CREATE INDEX IF NOT EXISTS idx_cartel_alerts_product ON public.cartel_alerts(product_id);
CREATE INDEX IF NOT EXISTS idx_cartel_alerts_status ON public.cartel_alerts(status);
CREATE INDEX IF NOT EXISTS idx_cartel_alerts_severity ON public.cartel_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_cartel_alerts_created ON public.cartel_alerts(created_at DESC);

-- ── 3. RLS ────────────────────────────────────────────────────────────────────

ALTER TABLE public.chain_competitiveness_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cartel_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_comp_scores" ON public.chain_competitiveness_scores;
CREATE POLICY "authenticated_read_comp_scores"
ON public.chain_competitiveness_scores
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated_read_cartel_alerts" ON public.cartel_alerts;
CREATE POLICY "authenticated_read_cartel_alerts"
ON public.cartel_alerts
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_manage_cartel_alerts" ON public.cartel_alerts;
CREATE POLICY "admin_manage_cartel_alerts"
ON public.cartel_alerts
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid() AND up.role IN ('admin', 'master_admin')
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid() AND up.role IN ('admin', 'master_admin')
    )
);

-- ── 4. Seed competitiveness scores ───────────────────────────────────────────

DO $$
DECLARE
    chains TEXT[] := ARRAY['Atacadão','Carrefour','Extra','Pão de Açúcar','Assaí','BIG','Mercadinho São Luiz','Bompreço','Hiper Bompreço','Nordestão'];
    categories TEXT[] := ARRAY['Laticínios','Carnes','Hortifruti','Padaria','Bebidas','Limpeza','Higiene','Congelados'];
    states TEXT[] := ARRAY['ALL','SP','RJ','MG','BA','PE','AL','CE','RS','PR'];
    c TEXT; cat TEXT; st TEXT;
    base_score NUMERIC;
    rank_pos INTEGER;
BEGIN
    FOREACH st IN ARRAY states LOOP
        FOREACH cat IN ARRAY categories LOOP
            rank_pos := 1;
            FOREACH c IN ARRAY chains LOOP
                base_score := 40 + (random() * 55)::NUMERIC;
                INSERT INTO public.chain_competitiveness_scores
                    (chain_name, state_code, category, score, avg_price, min_price, max_price, product_count, rank_position, rank_total, computed_at, period_start, period_end)
                VALUES (
                    c, st, cat,
                    ROUND(base_score, 2),
                    ROUND((5 + random() * 45)::NUMERIC, 2),
                    ROUND((3 + random() * 20)::NUMERIC, 2),
                    ROUND((20 + random() * 80)::NUMERIC, 2),
                    (10 + (random() * 40)::INTEGER),
                    rank_pos,
                    array_length(chains, 1),
                    now() - (random() * interval '2 days'),
                    now() - interval '30 days',
                    now()
                )
                ON CONFLICT (id) DO NOTHING;
                rank_pos := rank_pos + 1;
            END LOOP;
        END LOOP;
    END LOOP;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Seed competitiveness failed: %', SQLERRM;
END $$;

-- ── 5. Seed cartel alerts ─────────────────────────────────────────────────────

DO $$
BEGIN
    INSERT INTO public.cartel_alerts
        (product_id, product_name, category, chains_involved, chain_count, price_before, price_after, pct_change, time_window_minutes, first_change_at, last_change_at, state_code, severity, status)
    VALUES
        ('prod-001', 'Leite Integral 1L', 'Laticínios', ARRAY['Atacadão','Carrefour','Extra'], 3, 4.89, 5.79, 18.4, 45, now() - interval '2 days', now() - interval '2 days' + interval '45 min', 'SP', 'high', 'open'),
        ('prod-002', 'Arroz Branco 5kg', 'Grãos', ARRAY['Assaí','BIG','Atacadão','Carrefour'], 4, 22.90, 27.50, 20.1, 60, now() - interval '5 days', now() - interval '5 days' + interval '55 min', 'ALL', 'critical', 'open'),
        ('prod-003', 'Óleo de Soja 900ml', 'Óleos', ARRAY['Pão de Açúcar','Extra'], 2, 6.49, 7.29, 12.3, 30, now() - interval '7 days', now() - interval '7 days' + interval '28 min', 'RJ', 'medium', 'reviewed'),
        ('prod-004', 'Frango Congelado 1kg', 'Carnes', ARRAY['Bompreço','Hiper Bompreço','Nordestão'], 3, 14.90, 18.50, 24.2, 90, now() - interval '10 days', now() - interval '10 days' + interval '85 min', 'PE', 'high', 'confirmed'),
        ('prod-005', 'Açúcar Cristal 1kg', 'Mercearia', ARRAY['Atacadão','Assaí'], 2, 3.29, 3.79, 15.2, 20, now() - interval '1 day', now() - interval '1 day' + interval '18 min', 'MG', 'medium', 'open'),
        ('prod-006', 'Café Torrado 500g', 'Bebidas', ARRAY['Carrefour','Extra','Pão de Açúcar','BIG'], 4, 18.90, 23.90, 26.5, 75, now() - interval '3 days', now() - interval '3 days' + interval '70 min', 'SP', 'critical', 'open'),
        ('prod-007', 'Manteiga 200g', 'Laticínios', ARRAY['Mercadinho São Luiz','Nordestão'], 2, 8.99, 10.49, 16.7, 35, now() - interval '15 days', now() - interval '15 days' + interval '30 min', 'AL', 'low', 'dismissed')
    ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Seed cartel alerts failed: %', SQLERRM;
END $$;
