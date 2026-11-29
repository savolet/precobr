-- ============================================================
-- Scan intervals, per-chain frequency and coverage alert thresholds
-- ============================================================

-- 1. Global settings (single row, id = 1)
CREATE TABLE IF NOT EXISTS public.scan_global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  global_interval_hours INTEGER NOT NULL DEFAULT 24,
  coverage_warning_pct NUMERIC NOT NULL DEFAULT 85,
  coverage_critical_pct NUMERIC NOT NULL DEFAULT 70,
  coverage_drop_pct NUMERIC NOT NULL DEFAULT 5,
  coverage_window_days INTEGER NOT NULL DEFAULT 7,
  alert_email_enabled BOOLEAN NOT NULL DEFAULT true,
  alert_in_app_enabled BOOLEAN NOT NULL DEFAULT true,
  alert_cooldown_hours INTEGER NOT NULL DEFAULT 12,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT scan_global_settings_single_row CHECK (id = 1),
  CONSTRAINT scan_global_settings_interval_range CHECK (global_interval_hours >= 1 AND global_interval_hours <= 720),
  CONSTRAINT scan_global_settings_warning_range CHECK (coverage_warning_pct >= 0 AND coverage_warning_pct <= 100),
  CONSTRAINT scan_global_settings_critical_range CHECK (coverage_critical_pct >= 0 AND coverage_critical_pct <= 100),
  CONSTRAINT scan_global_settings_drop_range CHECK (coverage_drop_pct >= 1 AND coverage_drop_pct <= 100),
  CONSTRAINT scan_global_settings_window_range CHECK (coverage_window_days >= 1 AND coverage_window_days <= 90),
  CONSTRAINT scan_global_settings_cooldown_range CHECK (alert_cooldown_hours >= 0 AND alert_cooldown_hours <= 168)
);

-- 2. Per-chain preferences
CREATE TABLE IF NOT EXISTS public.chain_scan_preferences (
  chain_id TEXT PRIMARY KEY REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  use_global_interval BOOLEAN NOT NULL DEFAULT true,
  interval_hours INTEGER NOT NULL DEFAULT 24,
  priority TEXT NOT NULL DEFAULT 'normal',
  alert_drop_pct NUMERIC,
  alert_min_coverage_pct NUMERIC,
  alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chain_scan_preferences_interval_range CHECK (interval_hours >= 1 AND interval_hours <= 720),
  CONSTRAINT chain_scan_preferences_priority_check CHECK (priority IN ('low', 'normal', 'high')),
  CONSTRAINT chain_scan_preferences_drop_range CHECK (alert_drop_pct IS NULL OR (alert_drop_pct >= 1 AND alert_drop_pct <= 100)),
  CONSTRAINT chain_scan_preferences_min_cov_range CHECK (alert_min_coverage_pct IS NULL OR (alert_min_coverage_pct >= 0 AND alert_min_coverage_pct <= 100))
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_chain_scan_preferences_priority ON public.chain_scan_preferences(priority);

-- 4. Updated_at trigger function (already exists in project; recreate safely)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 5. Enable RLS
ALTER TABLE public.scan_global_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chain_scan_preferences ENABLE ROW LEVEL SECURITY;

-- 6. RLS policies (read: authenticated analysts+, write: admins+)
DROP POLICY IF EXISTS "scan_global_settings_select" ON public.scan_global_settings;
CREATE POLICY "scan_global_settings_select" ON public.scan_global_settings
  FOR SELECT TO authenticated USING (public.has_min_role('analyst'));

DROP POLICY IF EXISTS "scan_global_settings_insert" ON public.scan_global_settings;
CREATE POLICY "scan_global_settings_insert" ON public.scan_global_settings
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "scan_global_settings_update" ON public.scan_global_settings;
CREATE POLICY "scan_global_settings_update" ON public.scan_global_settings
  FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "chain_scan_preferences_select" ON public.chain_scan_preferences;
CREATE POLICY "chain_scan_preferences_select" ON public.chain_scan_preferences
  FOR SELECT TO authenticated USING (public.has_min_role('analyst'));

DROP POLICY IF EXISTS "chain_scan_preferences_insert" ON public.chain_scan_preferences;
CREATE POLICY "chain_scan_preferences_insert" ON public.chain_scan_preferences
  FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "chain_scan_preferences_update" ON public.chain_scan_preferences;
CREATE POLICY "chain_scan_preferences_update" ON public.chain_scan_preferences
  FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "chain_scan_preferences_delete" ON public.chain_scan_preferences;
CREATE POLICY "chain_scan_preferences_delete" ON public.chain_scan_preferences
  FOR DELETE TO authenticated USING (public.has_min_role('admin'));

-- 7. Triggers
DROP TRIGGER IF EXISTS scan_global_settings_updated_at ON public.scan_global_settings;
CREATE TRIGGER scan_global_settings_updated_at
  BEFORE UPDATE ON public.scan_global_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS chain_scan_preferences_updated_at ON public.chain_scan_preferences;
CREATE TRIGGER chain_scan_preferences_updated_at
  BEFORE UPDATE ON public.chain_scan_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Grants
GRANT SELECT, INSERT, UPDATE ON public.scan_global_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_scan_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_global_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chain_scan_preferences TO service_role;

-- 9. Seed defaults
INSERT INTO public.scan_global_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.chain_scan_preferences (chain_id)
SELECT sc.id FROM public.supermarket_chains sc
ON CONFLICT (chain_id) DO NOTHING;
