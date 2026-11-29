-- Add acknowledged column to threshold_alerts for the new triggered alerts screen
ALTER TABLE public.threshold_alerts
  ADD COLUMN IF NOT EXISTS acknowledged BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_threshold_alerts_acknowledged ON public.threshold_alerts(acknowledged);

-- Seed demo triggered alerts so the screen has data to display
-- Only insert if table is empty to keep idempotent
DO $$
DECLARE
  v_threshold_id UUID;
  v_product_id TEXT;
  v_chain_id TEXT;
BEGIN
  -- Get a real threshold id if available
  SELECT id INTO v_threshold_id FROM public.price_thresholds LIMIT 1;
  SELECT id INTO v_product_id FROM public.products LIMIT 1;
  SELECT id INTO v_chain_id FROM public.supermarket_chains LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.threshold_alerts LIMIT 1) AND v_threshold_id IS NOT NULL THEN
    INSERT INTO public.threshold_alerts
      (threshold_id, product_id, product_name, chain_id, chain_name, old_price, new_price, change_pct, change_brl, threshold_type, threshold_value, dismissed, acknowledged, triggered_at)
    VALUES
      (v_threshold_id, v_product_id, 'Arroz Tipo 1 5kg', v_chain_id, 'Atacadão', 22.90, 27.50, 20.09, 4.60, 'pct', 10.00, false, false, NOW() - INTERVAL '5 minutes'),
      (v_threshold_id, v_product_id, 'Óleo de Soja 900ml', v_chain_id, 'Assaí', 7.49, 9.99, 33.38, 2.50, 'pct', 15.00, false, false, NOW() - INTERVAL '22 minutes'),
      (v_threshold_id, v_product_id, 'Feijão Carioca 1kg', v_chain_id, 'Carrefour', 8.90, 11.20, 25.84, 2.30, 'pct', 10.00, false, true, NOW() - INTERVAL '1 hour'),
      (v_threshold_id, v_product_id, 'Leite Integral 1L', v_chain_id, 'Extra', 4.29, 5.49, 27.97, 1.20, 'pct', 20.00, false, false, NOW() - INTERVAL '3 hours'),
      (v_threshold_id, v_product_id, 'Açúcar Cristal 1kg', v_chain_id, 'Pão de Açúcar', 3.89, 5.20, 33.68, 1.31, 'pct', 15.00, false, true, NOW() - INTERVAL '6 hours'),
      (v_threshold_id, v_product_id, 'Farinha de Trigo 1kg', v_chain_id, 'Walmart', 4.50, 6.10, 35.56, 1.60, 'brl', 1.50, false, false, NOW() - INTERVAL '12 hours');
  END IF;
END $$;
