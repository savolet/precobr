-- Audit Logs Migration
-- Tracks: threshold changes, alert dismissals, report exports

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  user_email TEXT,
  user_name TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type ON public.audit_logs(entity_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Authenticated users can insert audit logs
DROP POLICY IF EXISTS "authenticated_insert_audit_logs" ON public.audit_logs;
CREATE POLICY "authenticated_insert_audit_logs"
ON public.audit_logs
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Analysts and admins can read audit logs
DROP POLICY IF EXISTS "analysts_read_audit_logs" ON public.audit_logs;
CREATE POLICY "analysts_read_audit_logs"
ON public.audit_logs
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('analyst', 'admin')
  )
);

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.audit_logs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.audit_logs TO service_role;

-- Seed a few demo audit log entries
DO $$
DECLARE
  existing_user_id UUID;
  existing_user_email TEXT;
  existing_user_name TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id, email, full_name
    INTO existing_user_id, existing_user_email, existing_user_name
    FROM public.user_profiles
    LIMIT 1;

    IF existing_user_id IS NOT NULL THEN
      INSERT INTO public.audit_logs (id, user_id, user_email, user_name, action, entity_type, entity_id, details, created_at)
      VALUES
        (gen_random_uuid(), existing_user_id, existing_user_email, existing_user_name,
         'threshold_created', 'price_threshold', gen_random_uuid()::TEXT,
         jsonb_build_object('label', 'Arroz +5%', 'threshold_value', 5, 'threshold_type', 'pct', 'target_type', 'product'),
         NOW() - INTERVAL '2 days'),
        (gen_random_uuid(), existing_user_id, existing_user_email, existing_user_name,
         'threshold_updated', 'price_threshold', gen_random_uuid()::TEXT,
         jsonb_build_object('label', 'Inflação Geral', 'threshold_value', 3, 'threshold_type', 'pct', 'target_type', 'inflation', 'previous_value', 5),
         NOW() - INTERVAL '1 day'),
        (gen_random_uuid(), existing_user_id, existing_user_email, existing_user_name,
         'alert_dismissed', 'threshold_alert', gen_random_uuid()::TEXT,
         jsonb_build_object('product_name', 'Arroz Tio João 5kg', 'chain_name', 'Carrefour', 'change_pct', 7.2),
         NOW() - INTERVAL '12 hours'),
        (gen_random_uuid(), existing_user_id, existing_user_email, existing_user_name,
         'report_exported', 'report', NULL,
         jsonb_build_object('format', 'CSV', 'sections', ARRAY['top-movers', 'inflation'], 'date_from', '2026-08-01', 'date_to', '2026-09-01'),
         NOW() - INTERVAL '6 hours'),
        (gen_random_uuid(), existing_user_id, existing_user_email, existing_user_name,
         'alert_acknowledged', 'threshold_alert', gen_random_uuid()::TEXT,
         jsonb_build_object('product_name', 'Óleo de Soja Liza 900ml', 'chain_name', 'Extra', 'change_pct', 4.5),
         NOW() - INTERVAL '3 hours')
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No users found for audit log seed data.';
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Audit log seed failed: %', SQLERRM;
END $$;
