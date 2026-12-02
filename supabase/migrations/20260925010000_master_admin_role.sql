-- NOTA DE SEGURANÇA (2026-12-02): as senhas literais que existiam neste arquivo foram removidas do repositório público.
-- Em um ambiente novo as contas recebem senha ALEATÓRIA (defina a senha pelo painel do Supabase). Produção não é afetada:
-- esta migração já foi aplicada e o histórico do git ainda contém o texto antigo, por isso as senhas foram rotacionadas.
-- ============================================================
-- Master Admin Role: max 2 users, scan progress tracking
-- ============================================================
-- NOTE: 'master_admin' enum value is added in migration
-- 20260925009900_add_master_admin_enum.sql (must run first)

-- 1. scan_progress table to track full scan progress
CREATE TABLE IF NOT EXISTS public.scan_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id TEXT NOT NULL DEFAULT 'latest',
  triggered_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  total_chunks INTEGER NOT NULL DEFAULT 10,
  completed_chunks INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'idle', -- idle | running | completed | error
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Unique index: only one row per scan_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_progress_scan_id ON public.scan_progress(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_progress_status ON public.scan_progress(status);

-- 2. Function to enforce max 2 master_admin users
CREATE OR REPLACE FUNCTION public.enforce_master_admin_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
BEGIN
  IF NEW.role::TEXT = 'master_admin' THEN
    IF (SELECT COUNT(*) FROM public.user_profiles WHERE role::TEXT = 'master_admin' AND id != NEW.id) >= 2 THEN
      RAISE EXCEPTION 'Maximum of 2 master_admin users allowed';
    END IF;
  END IF;
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS enforce_master_admin_limit_trigger ON public.user_profiles;
CREATE TRIGGER enforce_master_admin_limit_trigger
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_master_admin_limit();

-- 3. Helper function: check if current user is master_admin
CREATE OR REPLACE FUNCTION public.is_master_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role::TEXT = 'master_admin' AND is_active = true
  );
$$;

-- 4. Update has_min_role to include master_admin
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
            WHEN 'viewer'       THEN up.role::TEXT IN ('viewer','analyst','admin','master_admin')
            WHEN 'analyst'      THEN up.role::TEXT IN ('analyst','admin','master_admin')
            WHEN 'admin'        THEN up.role::TEXT IN ('admin','master_admin')
            WHEN 'master_admin' THEN up.role::TEXT = 'master_admin'
            ELSE false
          END
  );
$$;

-- 5. RLS for scan_progress
ALTER TABLE public.scan_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_read_scan_progress" ON public.scan_progress;
CREATE POLICY "admins_read_scan_progress"
ON public.scan_progress
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role::TEXT IN ('admin', 'master_admin') AND is_active = true
  )
);

DROP POLICY IF EXISTS "master_admin_write_scan_progress" ON public.scan_progress;
CREATE POLICY "master_admin_write_scan_progress"
ON public.scan_progress
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role::TEXT = 'master_admin' AND is_active = true
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role::TEXT = 'master_admin' AND is_active = true
  )
);

-- 6. Updated_at trigger for scan_progress
DROP TRIGGER IF EXISTS scan_progress_updated_at ON public.scan_progress;
CREATE TRIGGER scan_progress_updated_at
  BEFORE UPDATE ON public.scan_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Grants
GRANT SELECT ON public.scan_progress TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scan_progress TO service_role;

-- 8. Create 2 master admin users
DO $$
DECLARE
  master1_uuid UUID := gen_random_uuid();
  master2_uuid UUID := gen_random_uuid();
BEGIN
  -- Insert into auth.users (trigger will create user_profiles)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
    is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
    recovery_token, recovery_sent_at, email_change_token_new, email_change,
    email_change_sent_at, email_change_token_current, email_change_confirm_status,
    reauthentication_token, reauthentication_sent_at, phone, phone_change,
    phone_change_token, phone_change_sent_at
  ) VALUES
    (master1_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'master1@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Master Admin 1', 'role', 'master_admin'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'master_admin'),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (master2_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'master2@precobrdb.com', crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Master Admin 2', 'role', 'master_admin'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[], 'role', 'master_admin'),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null)
  ON CONFLICT (id) DO NOTHING;

  -- Update user_profiles role to master_admin
  UPDATE public.user_profiles
  SET role = 'master_admin'
  WHERE email IN ('master1@precobrdb.com', 'master2@precobrdb.com');

  -- Seed initial scan_progress row
  INSERT INTO public.scan_progress (scan_id, total_chunks, completed_chunks, status)
  VALUES ('latest', 10, 0, 'idle')
  ON CONFLICT (scan_id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Master admin creation skipped: %', SQLERRM;
END $$;
