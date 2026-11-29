-- Ensures public.scan_progress exists (global scan queue tracking)

CREATE TABLE IF NOT EXISTS public.scan_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id TEXT NOT NULL DEFAULT 'latest',
  triggered_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  total_chunks INTEGER NOT NULL DEFAULT 10,
  completed_chunks INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'idle',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_progress_scan_id ON public.scan_progress(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_progress_status ON public.scan_progress(status);

CREATE OR REPLACE FUNCTION public.scan_progress_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $func$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$func$;

CREATE OR REPLACE FUNCTION public.scan_progress_is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role::TEXT IN ('admin', 'master_admin')
      AND up.is_active = true
  )
$$;

CREATE OR REPLACE FUNCTION public.scan_progress_is_master()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role::TEXT = 'master_admin'
      AND up.is_active = true
  )
$$;

ALTER TABLE public.scan_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_read_scan_progress" ON public.scan_progress;
CREATE POLICY "admins_read_scan_progress"
ON public.scan_progress
FOR SELECT
TO authenticated
USING (public.scan_progress_is_admin());

DROP POLICY IF EXISTS "master_admin_write_scan_progress" ON public.scan_progress;
CREATE POLICY "master_admin_write_scan_progress"
ON public.scan_progress
FOR ALL
TO authenticated
USING (public.scan_progress_is_master())
WITH CHECK (public.scan_progress_is_master());

DROP TRIGGER IF EXISTS scan_progress_updated_at ON public.scan_progress;
CREATE TRIGGER scan_progress_updated_at
BEFORE UPDATE ON public.scan_progress
FOR EACH ROW EXECUTE FUNCTION public.scan_progress_set_updated_at();

GRANT SELECT ON public.scan_progress TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_progress TO service_role;

INSERT INTO public.scan_progress (scan_id, total_chunks, completed_chunks, status)
VALUES ('latest', 10, 0, 'idle')
ON CONFLICT (scan_id) DO NOTHING;
