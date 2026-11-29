-- User Alert Settings Persistence
-- Adds alert_frequency and alert_spike_threshold_pct to user_profiles
-- so these settings survive across sessions and devices.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS alert_frequency TEXT NOT NULL DEFAULT 'hourly'
    CHECK (alert_frequency IN ('realtime', 'hourly', 'daily', 'weekly')),
  ADD COLUMN IF NOT EXISTS alert_spike_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00
    CHECK (alert_spike_threshold_pct >= 1 AND alert_spike_threshold_pct <= 100);
