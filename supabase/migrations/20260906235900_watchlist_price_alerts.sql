-- Add min/max price alert columns to watchlist
-- When a chain price crosses these thresholds, the item is flagged

ALTER TABLE public.watchlist
  ADD COLUMN IF NOT EXISTS alert_min NUMERIC(10,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS alert_max NUMERIC(10,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS alert_triggered BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS alert_triggered_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS alert_triggered_chain TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS alert_triggered_price NUMERIC(10,2) DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_watchlist_alert_triggered
  ON public.watchlist (user_id, alert_triggered)
  WHERE alert_triggered = true;
