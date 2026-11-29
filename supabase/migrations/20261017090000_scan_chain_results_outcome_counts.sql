-- Outcome counters per chain for each scan run

ALTER TABLE public.scan_chain_results
    ADD COLUMN IF NOT EXISTS products_attempted INTEGER,
    ADD COLUMN IF NOT EXISTS products_matched INTEGER,
    ADD COLUMN IF NOT EXISTS prices_saved INTEGER,
    ADD COLUMN IF NOT EXISTS products_skipped INTEGER;
