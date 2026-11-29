-- ============================================================
-- RPCs to read/write the caller's own alert settings without
-- depending on direct table privileges/RLS on user_profiles
-- (direct selects were returning 403).
-- ============================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS alert_frequency TEXT NOT NULL DEFAULT 'hourly',
  ADD COLUMN IF NOT EXISTS alert_spike_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00;

CREATE OR REPLACE FUNCTION public.get_my_alert_settings()
RETURNS TABLE (
  alert_frequency TEXT,
  alert_spike_threshold_pct NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT up.alert_frequency::TEXT, up.alert_spike_threshold_pct::NUMERIC
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.set_my_alert_settings(
  p_alert_frequency TEXT DEFAULT NULL,
  p_alert_spike_threshold_pct NUMERIC DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_profiles
  SET alert_frequency = COALESCE(p_alert_frequency, alert_frequency),
      alert_spike_threshold_pct = COALESCE(p_alert_spike_threshold_pct, alert_spike_threshold_pct),
      updated_at = CURRENT_TIMESTAMP
  WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_alert_settings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_alert_settings(TEXT, NUMERIC) TO authenticated;
