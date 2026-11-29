-- ============================================================
-- Fix: Sync user_profiles.role from auth.users metadata
-- Ensures admin/analyst users whose profiles were created with
-- the default 'viewer' role get the correct role from metadata.
-- ============================================================

-- Update user_profiles.role from raw_user_meta_data when metadata
-- has a higher-privilege role than what is stored in user_profiles.
UPDATE public.user_profiles up
SET role = (au.raw_user_meta_data->>'role')::public.app_role,
    updated_at = CURRENT_TIMESTAMP
FROM auth.users au
WHERE up.id = au.id
  AND au.raw_user_meta_data->>'role' IN ('admin', 'analyst')
  AND up.role != (au.raw_user_meta_data->>'role')::public.app_role;

-- Also sync from raw_app_meta_data if raw_user_meta_data didn't have it
UPDATE public.user_profiles up
SET role = (au.raw_app_meta_data->>'role')::public.app_role,
    updated_at = CURRENT_TIMESTAMP
FROM auth.users au
WHERE up.id = au.id
  AND au.raw_app_meta_data->>'role' IN ('admin', 'analyst')
  AND up.role = 'viewer'
  AND (au.raw_user_meta_data->>'role' IS NULL OR au.raw_user_meta_data->>'role' = 'viewer');

-- Update the handle_new_user trigger to also check app_metadata for role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  resolved_role TEXT;
BEGIN
  -- Prefer raw_user_meta_data role, fall back to raw_app_meta_data, then default to viewer
  resolved_role := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'role', ''),
    NULLIF(NEW.raw_app_meta_data->>'role', ''),
    'viewer'
  );

  -- Validate the role value
  IF resolved_role NOT IN ('viewer', 'analyst', 'admin') THEN
    resolved_role := 'viewer';
  END IF;

  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    resolved_role::public.app_role
  )
  ON CONFLICT (id) DO UPDATE
    SET role = EXCLUDED.role,
        updated_at = CURRENT_TIMESTAMP
    WHERE public.user_profiles.role = 'viewer'
      AND EXCLUDED.role IN ('analyst', 'admin');

  RETURN NEW;
END;
$$;
