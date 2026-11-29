-- CHECK (after the next scan):
--   SELECT * FROM public._inflation_window(now() - interval '7 days', now(), NULL);
--   -> must return samples counting only same-key pairs (current and baseline rows share the same
--      chain_id and the same non-null store_item_key; each (chain_id, store_item_key) counted once).
--
-- Idempotent: CREATE OR REPLACE with the same signature and return columns as 20261030090000.
-- Keeps everything the current function does (region filter, baseline before/inside the window,
-- >= 24h span when the baseline is inside the window, ignore pairs with ABS(change) > 50%) and adds:
--   * a pair is valid only if both rows have the same non-null store_item_key (and same chain_id);
--   * rows with NULL store_item_key are ignored;
--   * catalog products sharing the same chain_id + store_item_key count as ONE item.
-- No current_setting('app.*'), no CREATE EXTENSION. Nothing is applied automatically.

CREATE OR REPLACE FUNCTION public._inflation_window(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_region TEXT DEFAULT NULL
)
RETURNS TABLE(value NUMERIC, samples INTEGER, newest TIMESTAMPTZ, span_days NUMERIC)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH chains AS (
    SELECT sc.id
    FROM public.supermarket_chains sc
    WHERE p_region IS NULL
       OR p_region = ''
       OR p_region = 'Nacional'
       OR sc.coverage_region = p_region
  ),
  cur AS (
    SELECT DISTINCT ON (h.chain_id, h.store_item_key)
           h.chain_id, h.store_item_key, h.price AS cur_price, h.scanned_at AS cur_at
    FROM public.chain_price_history h
    JOIN chains c ON c.id = h.chain_id
    WHERE h.scanned_at > p_start
      AND h.scanned_at <= p_end
      AND h.price > 0
      AND h.store_item_key IS NOT NULL
    ORDER BY h.chain_id, h.store_item_key, h.scanned_at DESC
  ),
  base_before AS (
    SELECT DISTINCT ON (h.chain_id, h.store_item_key)
           h.chain_id, h.store_item_key, h.price AS base_price, h.scanned_at AS base_at
    FROM public.chain_price_history h
    JOIN cur ON cur.chain_id = h.chain_id AND cur.store_item_key = h.store_item_key
    WHERE h.scanned_at <= p_start
      AND h.price > 0
      AND h.store_item_key IS NOT NULL
    ORDER BY h.chain_id, h.store_item_key, h.scanned_at DESC
  ),
  base_inside AS (
    SELECT DISTINCT ON (h.chain_id, h.store_item_key)
           h.chain_id, h.store_item_key, h.price AS base_price, h.scanned_at AS base_at
    FROM public.chain_price_history h
    JOIN cur ON cur.chain_id = h.chain_id AND cur.store_item_key = h.store_item_key
    WHERE h.scanned_at > p_start
      AND h.scanned_at <= p_end
      AND h.price > 0
      AND h.store_item_key IS NOT NULL
    ORDER BY h.chain_id, h.store_item_key, h.scanned_at ASC
  ),
  pairs AS (
    SELECT cur.cur_price,
           cur.cur_at,
           COALESCE(bb.base_price, bi.base_price) AS base_price,
           COALESCE(bb.base_at, bi.base_at) AS base_at,
           (bb.base_price IS NOT NULL) AS has_before
    FROM cur
    LEFT JOIN base_before bb ON bb.chain_id = cur.chain_id AND bb.store_item_key = cur.store_item_key
    LEFT JOIN base_inside bi ON bi.chain_id = cur.chain_id AND bi.store_item_key = cur.store_item_key
  ),
  valid AS (
    SELECT cur_price, cur_at, base_price, base_at
    FROM pairs
    WHERE base_price IS NOT NULL
      AND base_price > 0
      AND base_at < cur_at
      AND (has_before OR cur_at - base_at >= INTERVAL '24 hours')
      AND ABS((cur_price - base_price) / base_price * 100) <= 50
  )
  SELECT
    CASE WHEN COUNT(*) = 0 THEN NULL
         ELSE ROUND(AVG((cur_price - base_price) / base_price * 100)::NUMERIC, 4) END,
    COUNT(*)::INTEGER,
    MAX(cur_at),
    CASE WHEN COUNT(*) = 0 THEN NULL
         ELSE ROUND((AVG(EXTRACT(EPOCH FROM (cur_at - base_at))) / 86400.0)::NUMERIC, 1) END
  FROM valid;
$$;

GRANT EXECUTE ON FUNCTION public._inflation_window(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO anon, authenticated;
