-- Migration: Add EAN column to products (if missing) and indexes for chain_prices
-- Safe to re-run (idempotent)

-- Ensure products.ean column exists (may already exist from initial schema)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'products'
      AND column_name = 'ean'
  ) THEN
    ALTER TABLE public.products ADD COLUMN ean TEXT;
  END IF;
END $$;

-- Index on products.ean for fast lookups during scan upserts
CREATE INDEX IF NOT EXISTS idx_products_ean ON public.products(ean);

-- Index on chain_prices(chain_id, scanned_at) for efficient per-chain queries
CREATE INDEX IF NOT EXISTS idx_chain_prices_chain_scanned
  ON public.chain_prices(chain_id, scanned_at DESC);

-- Index on chain_prices(product_id) for product detail page queries
CREATE INDEX IF NOT EXISTS idx_chain_prices_product
  ON public.chain_prices(product_id);

-- Partial index: only in-stock prices for dashboard queries
CREATE INDEX IF NOT EXISTS idx_chain_prices_in_stock
  ON public.chain_prices(chain_id, price)
  WHERE in_stock = true;
