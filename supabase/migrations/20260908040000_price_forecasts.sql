-- Price Forecasts table
-- Stores weekly price predictions per product and chain

CREATE TABLE IF NOT EXISTS public.price_forecasts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  chain_id        text NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  forecast_date   date NOT NULL,
  predicted_price numeric(10, 2) NOT NULL,
  lower_bound     numeric(10, 2),
  upper_bound     numeric(10, 2),
  confidence      numeric(5, 4) DEFAULT 0.80,
  trend           text CHECK (trend IN ('up', 'down', 'stable')),
  pct_change      numeric(6, 2),
  data_points     int DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_price_forecasts_product_chain
  ON public.price_forecasts (product_id, chain_id, forecast_date DESC);

CREATE INDEX IF NOT EXISTS idx_price_forecasts_date
  ON public.price_forecasts (forecast_date DESC);

-- RLS
ALTER TABLE public.price_forecasts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'price_forecasts' AND policyname = 'price_forecasts_select_all'
  ) THEN
    CREATE POLICY price_forecasts_select_all
      ON public.price_forecasts FOR SELECT
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'price_forecasts' AND policyname = 'price_forecasts_insert_admin'
  ) THEN
    CREATE POLICY price_forecasts_insert_admin
      ON public.price_forecasts FOR INSERT
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid() AND role IN ('admin', 'analyst')
        )
      );
  END IF;
END;
$$;

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.price_forecasts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_forecasts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_forecasts TO service_role;
