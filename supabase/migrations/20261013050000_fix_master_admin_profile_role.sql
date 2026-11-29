-- ============================================================
-- Fix: sync user_profiles.role for users whose auth metadata
-- says master_admin but whose profile row still shows viewer
-- (happens when user was added via Supabase dashboard after
--  the master_admin enum value was already in place)
-- ============================================================

UPDATE public.user_profiles up
SET role = 'master_admin'::public.app_role
FROM auth.users au
WHERE up.id = au.id
  AND up.role::TEXT = 'viewer'
  AND (
    au.raw_user_meta_data->>'role' = 'master_admin'
    OR au.raw_app_meta_data->>'role' = 'master_admin'
  );

-- Also fix handle_new_user trigger to support master_admin enum value
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  requested_role TEXT;
BEGIN
  requested_role := COALESCE(NEW.raw_user_meta_data->>'role', 'viewer');
  -- Validate the role is a known value; default to viewer if unknown
  IF requested_role NOT IN ('viewer', 'analyst', 'admin', 'master_admin') THEN
    requested_role := 'viewer';
  END IF;

  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    requested_role::public.app_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
