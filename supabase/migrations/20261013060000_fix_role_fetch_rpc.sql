-- ============================================================
-- Fix: provide a SECURITY DEFINER RPC so the client can always
-- read its own user_profiles row regardless of RLS state,
-- and fix has_min_role to include master_admin.
-- ============================================================

-- 1. Fix has_min_role to handle master_admin
CREATE OR REPLACE FUNCTION public.has_min_role(min_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND CASE min_role
            WHEN 'viewer'       THEN up.role IN ('viewer','analyst','admin','master_admin')
            WHEN 'analyst'      THEN up.role IN ('analyst','admin','master_admin')
            WHEN 'admin'        THEN up.role IN ('admin','master_admin')
            WHEN 'master_admin' THEN up.role = 'master_admin'
            ELSE false
          END
  );
$$;

-- 2. RPC: get_my_profile — returns the caller's own profile row
--    SECURITY DEFINER bypasses RLS so it always works even if
--    the RLS policy has a bug or the user's metadata is missing.
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS TABLE (
  id          UUID,
  email       TEXT,
  full_name   TEXT,
  role        TEXT,
  is_active   BOOLEAN,
  region      TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    up.id,
    up.email,
    up.full_name,
    up.role::TEXT,
    up.is_active,
    up.region
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
  LIMIT 1;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_min_role(TEXT) TO authenticated;
