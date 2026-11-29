-- v1.2: Relatório Mensal por Email
-- Subscription table + cron job to send monthly summary on the 1st of each month

-- 1. Monthly email subscriptions table
CREATE TABLE IF NOT EXISTS public.monthly_email_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  subscribed BOOLEAN NOT NULL DEFAULT true,
  include_price_variations BOOLEAN NOT NULL DEFAULT true,
  include_top_movers BOOLEAN NOT NULL DEFAULT true,
  include_cheapest_chains BOOLEAN NOT NULL DEFAULT true,
  subscribed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  unsubscribed_at TIMESTAMPTZ,
  last_sent_at TIMESTAMPTZ,
  UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_monthly_email_subs_user_id ON public.monthly_email_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_monthly_email_subs_subscribed ON public.monthly_email_subscriptions(subscribed);

-- Enable RLS
ALTER TABLE public.monthly_email_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_manage_own_monthly_subscription" ON public.monthly_email_subscriptions;
CREATE POLICY "users_manage_own_monthly_subscription"
ON public.monthly_email_subscriptions FOR ALL TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Service role can read all (for the edge function)
DROP POLICY IF EXISTS "service_role_read_monthly_subscriptions" ON public.monthly_email_subscriptions;
CREATE POLICY "service_role_read_monthly_subscriptions"
ON public.monthly_email_subscriptions FOR SELECT TO service_role
USING (true);

DROP POLICY IF EXISTS "service_role_update_monthly_subscriptions" ON public.monthly_email_subscriptions;
CREATE POLICY "service_role_update_monthly_subscriptions"
ON public.monthly_email_subscriptions FOR UPDATE TO service_role
USING (true) WITH CHECK (true);

-- 2. Monthly report send log
CREATE TABLE IF NOT EXISTS public.monthly_report_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_month TEXT NOT NULL, -- e.g. '2026-10'
  recipients_count INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  triggered_by TEXT NOT NULL DEFAULT 'cron', -- 'cron' | 'manual'
  started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.monthly_report_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_read_monthly_report_logs" ON public.monthly_report_logs;
CREATE POLICY "admins_read_monthly_report_logs"
ON public.monthly_report_logs FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "service_role_manage_monthly_report_logs" ON public.monthly_report_logs;
CREATE POLICY "service_role_manage_monthly_report_logs"
ON public.monthly_report_logs FOR ALL TO service_role
USING (true) WITH CHECK (true);

-- 3. Schedule cron: 1st of every month at 08:00 UTC
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
  ) THEN
    CREATE EXTENSION pg_cron;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'monthly-email-report-first-of-month') THEN
    PERFORM cron.unschedule('monthly-email-report-first-of-month');
  END IF;
END;
$$;

SELECT cron.schedule(
  'monthly-email-report-first-of-month',
  '0 8 1 * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/send-monthly-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    ),
    body := '{"manual":false}'::jsonb
  );
  $$
);
