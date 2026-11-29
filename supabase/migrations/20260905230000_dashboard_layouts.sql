-- Dashboard Layouts: save and switch personalized dashboard layouts per user

CREATE TABLE IF NOT EXISTS public.dashboard_layouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dashboard_layouts_user_id ON public.dashboard_layouts(user_id);
CREATE INDEX IF NOT EXISTS idx_dashboard_layouts_user_default ON public.dashboard_layouts(user_id, is_default);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_dashboard_layouts_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dashboard_layouts_updated_at ON public.dashboard_layouts;
CREATE TRIGGER trg_dashboard_layouts_updated_at
  BEFORE UPDATE ON public.dashboard_layouts
  FOR EACH ROW EXECUTE FUNCTION public.set_dashboard_layouts_updated_at();

ALTER TABLE public.dashboard_layouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_manage_own_dashboard_layouts" ON public.dashboard_layouts;
CREATE POLICY "users_manage_own_dashboard_layouts"
  ON public.dashboard_layouts
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.dashboard_layouts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_layouts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_layouts TO service_role;
