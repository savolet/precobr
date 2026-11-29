-- Anomaly Detections Module
-- Stores statistically unusual price spikes detected vs. seasonal patterns

DROP TYPE IF EXISTS public.anomaly_severity CASCADE;
CREATE TYPE public.anomaly_severity AS ENUM ('low', 'medium', 'high', 'critical');

DROP TYPE IF EXISTS public.anomaly_status CASCADE;
CREATE TYPE public.anomaly_status AS ENUM ('open', 'reviewed', 'dismissed', 'confirmed');

CREATE TABLE IF NOT EXISTS public.anomaly_detections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT REFERENCES public.products(id) ON DELETE CASCADE,
  chain_id TEXT REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  current_price NUMERIC(10, 2) NOT NULL,
  baseline_price NUMERIC(10, 2) NOT NULL,
  seasonal_expected_price NUMERIC(10, 2),
  pct_deviation NUMERIC(8, 4) NOT NULL,
  z_score NUMERIC(8, 4),
  severity public.anomaly_severity NOT NULL DEFAULT 'medium',
  anomaly_status public.anomaly_status NOT NULL DEFAULT 'open',
  detection_method TEXT NOT NULL DEFAULT 'z_score',
  notes TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_anomaly_detections_product_id ON public.anomaly_detections(product_id);
CREATE INDEX IF NOT EXISTS idx_anomaly_detections_chain_id ON public.anomaly_detections(chain_id);
CREATE INDEX IF NOT EXISTS idx_anomaly_detections_detected_at ON public.anomaly_detections(detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomaly_detections_severity ON public.anomaly_detections(severity);
CREATE INDEX IF NOT EXISTS idx_anomaly_detections_status ON public.anomaly_detections(anomaly_status);

ALTER TABLE public.anomaly_detections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_anomaly_detections" ON public.anomaly_detections;
CREATE POLICY "authenticated_read_anomaly_detections"
ON public.anomaly_detections
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "analyst_manage_anomaly_detections" ON public.anomaly_detections;
CREATE POLICY "analyst_manage_anomaly_detections"
ON public.anomaly_detections
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('analyst', 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('analyst', 'admin')
  )
);

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.anomaly_detections TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.anomaly_detections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.anomaly_detections TO service_role;

-- Seed mock anomaly data using existing products and chains
DO $$
DECLARE
  v_product_id TEXT;
  v_product2_id TEXT;
  v_product3_id TEXT;
  v_chain_id TEXT;
  v_chain2_id TEXT;
  v_chain3_id TEXT;
BEGIN
  SELECT id INTO v_product_id FROM public.products ORDER BY name LIMIT 1;
  SELECT id INTO v_product2_id FROM public.products ORDER BY name OFFSET 1 LIMIT 1;
  SELECT id INTO v_product3_id FROM public.products ORDER BY name OFFSET 2 LIMIT 1;
  SELECT id INTO v_chain_id FROM public.supermarket_chains WHERE enabled = true ORDER BY name LIMIT 1;
  SELECT id INTO v_chain2_id FROM public.supermarket_chains WHERE enabled = true ORDER BY name OFFSET 1 LIMIT 1;
  SELECT id INTO v_chain3_id FROM public.supermarket_chains WHERE enabled = true ORDER BY name OFFSET 2 LIMIT 1;

  IF v_product_id IS NOT NULL AND v_chain_id IS NOT NULL THEN
    INSERT INTO public.anomaly_detections (
      product_id, chain_id, detected_at, current_price, baseline_price,
      seasonal_expected_price, pct_deviation, z_score, severity, anomaly_status, detection_method, notes
    ) VALUES
      (v_product_id, v_chain_id, now() - INTERVAL '2 hours', 18.90, 12.50, 13.20, 51.20, 3.82, 'critical', 'open', 'z_score', 'Pico abrupto detectado — possível erro de cadastro ou promoção revertida'),
      (v_product2_id, v_chain2_id, now() - INTERVAL '6 hours', 9.75, 7.80, 8.10, 25.00, 2.61, 'high', 'open', 'z_score', 'Desvio acima de 2,5σ em relação à média das últimas 8 semanas'),
      (v_product3_id, v_chain3_id, now() - INTERVAL '1 day', 5.20, 4.10, 4.30, 26.83, 2.45, 'high', 'reviewed', 'z_score', 'Confirmado: reajuste de fornecedor comunicado pela rede'),
      (v_product_id, v_chain2_id, now() - INTERVAL '2 days', 14.50, 12.50, 12.80, 16.00, 1.92, 'medium', 'open', 'seasonal', 'Variação acima do esperado para o período sazonal'),
      (v_product2_id, v_chain_id, now() - INTERVAL '3 days', 8.90, 7.80, 8.00, 14.10, 1.75, 'medium', 'dismissed', 'z_score', 'Descartado: promoção relâmpago confirmada pela rede'),
      (v_product3_id, v_chain_id, now() - INTERVAL '5 days', 4.80, 4.10, 4.25, 17.07, 1.88, 'medium', 'confirmed', 'z_score', 'Anomalia confirmada — encaminhada para análise de inflação'),
      (v_product_id, v_chain3_id, now() - INTERVAL '7 days', 13.20, 12.50, 12.70, 5.60, 1.21, 'low', 'reviewed', 'seasonal', 'Variação dentro do limite sazonal esperado'),
      (v_product2_id, v_chain3_id, now() - INTERVAL '10 days', 8.20, 7.80, 7.90, 5.13, 1.10, 'low', 'dismissed', 'z_score', 'Descartado: flutuação normal de mercado')
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Anomaly seed data failed: %', SQLERRM;
END $$;
