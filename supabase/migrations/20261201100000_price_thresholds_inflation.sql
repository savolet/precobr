-- Allow general-inflation alerts in price_thresholds.
-- The UI already offers target_type = 'inflation' (percent only), but the CHECK only
-- allowed 'product' | 'category', so saving such an alert failed.
--
-- CHECK (read-only):
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'public.price_thresholds'::regclass AND contype = 'c';
-- ROLLBACK:
--   DELETE FROM public.price_thresholds WHERE target_type = 'inflation';
--   ALTER TABLE public.price_thresholds DROP CONSTRAINT price_thresholds_target_type_check;
--   ALTER TABLE public.price_thresholds ADD CONSTRAINT price_thresholds_target_type_check
--     CHECK (target_type IN ('product', 'category'));

ALTER TABLE public.price_thresholds DROP CONSTRAINT IF EXISTS price_thresholds_target_type_check;
ALTER TABLE public.price_thresholds ADD CONSTRAINT price_thresholds_target_type_check
  CHECK (target_type IN ('product', 'category', 'inflation'));

-- Inflation alerts are always percent-based (the UI hides the R$ option).
ALTER TABLE public.price_thresholds DROP CONSTRAINT IF EXISTS price_thresholds_inflation_pct_only;
ALTER TABLE public.price_thresholds ADD CONSTRAINT price_thresholds_inflation_pct_only
  CHECK (target_type <> 'inflation' OR threshold_type = 'pct');

NOTIFY pgrst, 'reload schema';
