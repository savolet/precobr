-- Add role and region columns to dashboard_layouts for personalized layouts by role and region

ALTER TABLE public.dashboard_layouts
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS region TEXT DEFAULT NULL;

-- Index for efficient filtering by role and region
CREATE INDEX IF NOT EXISTS idx_dashboard_layouts_role ON public.dashboard_layouts(role);
CREATE INDEX IF NOT EXISTS idx_dashboard_layouts_region ON public.dashboard_layouts(region);
CREATE INDEX IF NOT EXISTS idx_dashboard_layouts_user_role_region ON public.dashboard_layouts(user_id, role, region);

-- DATA API GRANTS
GRANT SELECT ON public.dashboard_layouts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_layouts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_layouts TO service_role;
