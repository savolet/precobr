-- Allow service role (Edge Function) to upsert cesta_basica_chain_prices during scans

-- Ensure scanned_at column exists (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'cesta_basica_chain_prices'
      AND column_name  = 'scanned_at'
  ) THEN
    ALTER TABLE public.cesta_basica_chain_prices
      ADD COLUMN scanned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
  END IF;
END $$;

-- Service role write policy for Edge Function upserts
DROP POLICY IF EXISTS "service_write_cesta_chain_prices" ON public.cesta_basica_chain_prices;
CREATE POLICY "service_write_cesta_chain_prices"
  ON public.cesta_basica_chain_prices
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Service role write policy for items (in case seeding is needed)
DROP POLICY IF EXISTS "service_write_cesta_items" ON public.cesta_basica_items;
CREATE POLICY "service_write_cesta_items"
  ON public.cesta_basica_items
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
