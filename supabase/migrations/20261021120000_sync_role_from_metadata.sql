-- Self-healing role sync: align user_profiles.role with the trusted
-- server-side app_metadata role (only app_metadata, which end users cannot edit).

CREATE OR REPLACE FUNCTION public.sync_my_role_from_metadata()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  meta_role TEXT;
  current_role_text TEXT;
BEGIN
  SELECT au.raw_app_meta_data->>'role'
    INTO meta_role
  FROM auth.users au
  WHERE au.id = auth.uid();

  SELECT up.role::TEXT
    INTO current_role_text
  FROM public.user_profiles up
  WHERE up.id = auth.uid();

  IF meta_role IN ('admin', 'master_admin')
     AND current_role_text IS DISTINCT FROM meta_role
     AND current_role_text IN ('viewer', 'analyst', 'admin') THEN
    UPDATE public.user_profiles
    SET role = meta_role::public.app_role
    WHERE id = auth.uid();
    RETURN meta_role;
  END IF;

  RETURN current_role_text;
EXCEPTION
  WHEN OTHERS THEN
    RETURN current_role_text;
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_my_role_from_metadata() TO authenticated;

-- One-time repair: profiles whose trusted app_metadata says admin/master_admin
UPDATE public.user_profiles up
SET role = 'master_admin'::public.app_role
FROM auth.users au
WHERE up.id = au.id
  AND up.role::TEXT <> 'master_admin'
  AND (au.raw_app_meta_data->>'role') = 'master_admin';

UPDATE public.user_profiles up
SET role = 'master_admin'::public.app_role
WHERE up.email IN ('master1@precobrdb.com', 'master2@precobrdb.com')
  AND up.role::TEXT <> 'master_admin';
