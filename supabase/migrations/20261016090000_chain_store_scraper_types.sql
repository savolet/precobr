-- Extend chain_store_configs with more scraper types (Magento, custom HTML regex, chain-specific parsers)

-- 1. Widen the scraper_type constraint
ALTER TABLE public.chain_store_configs DROP CONSTRAINT IF EXISTS chain_store_configs_scraper_check;
ALTER TABLE public.chain_store_configs
  ADD CONSTRAINT chain_store_configs_scraper_check
  CHECK (scraper_type IN ('vtex', 'magento', 'html_regex', 'carrefour', 'assai', 'pao_de_acucar', 'custom', 'none'));

-- 2. Per-chain scraper options (search path, regex patterns, etc.)
ALTER TABLE public.chain_store_configs ADD COLUMN IF NOT EXISTS scraper_options JSONB;

-- 3. Use chain-specific parsers for the big groups that block the generic VTEX catalog API
UPDATE public.chain_store_configs SET scraper_type = 'carrefour'
WHERE chain_id = 'chain-carrefour' AND scraper_type = 'vtex';

UPDATE public.chain_store_configs SET scraper_type = 'assai'
WHERE chain_id = 'chain-assai' AND scraper_type = 'vtex';

UPDATE public.chain_store_configs SET scraper_type = 'pao_de_acucar'
WHERE chain_id IN ('chain-gpa', 'chain-pao-de-acucar-pr') AND scraper_type = 'vtex';
