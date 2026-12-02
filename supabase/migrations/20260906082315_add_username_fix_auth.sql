-- NOTA DE SEGURANÇA (2026-12-02): as senhas literais que existiam neste arquivo foram removidas do repositório público.
-- Em um ambiente novo as contas recebem senha ALEATÓRIA (defina a senha pelo painel do Supabase). Produção não é afetada:
-- esta migração já foi aplicada e o histórico do git ainda contém o texto antigo, por isso as senhas foram rotacionadas.
-- ============================================================
-- Add username column to user_profiles + fix demo auth users
-- ============================================================

-- 1. Add username column to user_profiles (case-insensitive lookup)
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS username TEXT;

-- 2. Create unique index on username (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_username_lower
ON public.user_profiles (LOWER(username))
WHERE username IS NOT NULL;

-- 3. Update handle_new_user trigger to populate username from metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role, username)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'viewer')::public.app_role,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO UPDATE SET
    username = COALESCE(EXCLUDED.username, split_part(NEW.email, '@', 1));
  RETURN NEW;
END;
$$;

-- 4. Upsert demo users in auth.users with correct password hashes
--    Uses ON CONFLICT (email) to update password if user already exists
DO $$
DECLARE
  admin_id  UUID;
  analyst_id UUID;
  viewer_id  UUID;
BEGIN
  -- Get or create admin
  SELECT id INTO admin_id FROM auth.users WHERE email = 'admin@precobrdb.com' LIMIT 1;
  IF admin_id IS NULL THEN
    admin_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated',
      'admin@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name', 'Admin PrecoBR', 'role', 'admin', 'username', 'Admin'),
      jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'admin'),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    );
  ELSE
    -- Update password and confirm email for existing user
    UPDATE auth.users SET
      encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name', 'Admin PrecoBR', 'role', 'admin', 'username', 'Admin'),
      raw_app_meta_data = jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'admin'),
      updated_at = now()
    WHERE id = admin_id;
  END IF;

  -- Get or create analyst
  SELECT id INTO analyst_id FROM auth.users WHERE email = 'analista@precobrdb.com' LIMIT 1;
  IF analyst_id IS NULL THEN
    analyst_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      analyst_id, '00000000-0000-0000-0000-000000000000', 'authenticated',
      'analista@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name', 'Carlos Mendes', 'role', 'analyst', 'username', 'analista'),
      jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'analyst'),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    );
  ELSE
    UPDATE auth.users SET
      encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name', 'Carlos Mendes', 'role', 'analyst', 'username', 'analista'),
      raw_app_meta_data = jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'analyst'),
      updated_at = now()
    WHERE id = analyst_id;
  END IF;

  -- Get or create viewer
  SELECT id INTO viewer_id FROM auth.users WHERE email = 'viewer@precobrdb.com' LIMIT 1;
  IF viewer_id IS NULL THEN
    viewer_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      viewer_id, '00000000-0000-0000-0000-000000000000', 'authenticated',
      'viewer@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name', 'Stakeholder Viewer', 'role', 'viewer', 'username', 'viewer'),
      jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'viewer'),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    );
  ELSE
    UPDATE auth.users SET
      encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name', 'Stakeholder Viewer', 'role', 'viewer', 'username', 'viewer'),
      raw_app_meta_data = jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'viewer'),
      updated_at = now()
    WHERE id = viewer_id;
  END IF;

  -- 5. Upsert user_profiles with usernames for all three demo users
  INSERT INTO public.user_profiles (id, email, full_name, role, username, is_active)
  VALUES
    (admin_id,   'admin@precobrdb.com',    'Admin PrecoBR',       'admin'::public.app_role,   'Admin',    true),
    (analyst_id, 'analista@precobrdb.com', 'Carlos Mendes',       'analyst'::public.app_role, 'analista', true),
    (viewer_id,  'viewer@precobrdb.com',   'Stakeholder Viewer',  'viewer'::public.app_role,  'viewer',   true)
  ON CONFLICT (id) DO UPDATE SET
    username   = EXCLUDED.username,
    is_active  = true;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo user setup error: %', SQLERRM;
END $$;
