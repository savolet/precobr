-- NOTA DE SEGURANÇA (2026-12-02): as senhas literais que existiam neste arquivo foram removidas do repositório público.
-- Em um ambiente novo as contas recebem senha ALEATÓRIA (defina a senha pelo painel do Supabase). Produção não é afetada:
-- esta migração já foi aplicada e o histórico do git ainda contém o texto antigo, por isso as senhas foram rotacionadas.
-- ============================================================
-- RBAC: user_profiles + role-based access control
-- ============================================================

-- 1. Role ENUM
DROP TYPE IF EXISTS public.app_role CASCADE;
CREATE TYPE public.app_role AS ENUM ('viewer', 'analyst', 'admin');

-- 2. user_profiles table
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role public.app_role NOT NULL DEFAULT 'viewer'::public.app_role,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles(email);

-- 4. Helper functions (BEFORE RLS policies)

-- Function: get current user role (reads from user_profiles, safe for non-user tables)
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT role::TEXT FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- Function: check if current user has at least a given role level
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
            WHEN 'viewer'  THEN up.role IN ('viewer','analyst','admin')
            WHEN 'analyst' THEN up.role IN ('analyst','admin')
            WHEN 'admin'   THEN up.role = 'admin'
            ELSE false
          END
  );
$$;

-- Function: auto-create user_profiles on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'viewer')::public.app_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- 5. Enable RLS
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies for user_profiles
-- Users can read/update their own profile (no function call to avoid recursion)
DROP POLICY IF EXISTS "users_manage_own_profile" ON public.user_profiles;
CREATE POLICY "users_manage_own_profile"
ON public.user_profiles
FOR ALL
TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

-- Admins can read all profiles (uses auth metadata to avoid recursion)
DROP POLICY IF EXISTS "admins_read_all_profiles" ON public.user_profiles;
CREATE POLICY "admins_read_all_profiles"
ON public.user_profiles
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
      AND (au.raw_user_meta_data->>'role' = 'admin'
           OR au.raw_app_meta_data->>'role' = 'admin')
  )
);

-- Admins can update any profile (role management)
DROP POLICY IF EXISTS "admins_update_all_profiles" ON public.user_profiles;
CREATE POLICY "admins_update_all_profiles"
ON public.user_profiles
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
      AND (au.raw_user_meta_data->>'role' = 'admin'
           OR au.raw_app_meta_data->>'role' = 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
      AND (au.raw_user_meta_data->>'role' = 'admin'
           OR au.raw_app_meta_data->>'role' = 'admin')
  )
);

-- 7. Trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 8. Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.user_profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles TO service_role;

-- 10. Mock users for all three roles
DO $$
DECLARE
  admin_uuid  UUID := gen_random_uuid();
  analyst_uuid UUID := gen_random_uuid();
  viewer_uuid UUID := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
    is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
    recovery_token, recovery_sent_at, email_change_token_new, email_change,
    email_change_sent_at, email_change_token_current, email_change_confirm_status,
    reauthentication_token, reauthentication_sent_at, phone, phone_change,
    phone_change_token, phone_change_sent_at
  ) VALUES
    (admin_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
     'admin@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Admin PrecoBR', 'role', 'admin'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'admin'),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (analyst_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
     'analista@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Carlos Mendes', 'role', 'analyst'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'analyst'),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (viewer_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
     'viewer@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Stakeholder Viewer', 'role', 'viewer'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'viewer'),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock user creation skipped: %', SQLERRM;
END $$;
