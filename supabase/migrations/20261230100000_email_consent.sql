-- E-MAIL DE RELATORIOS SO COM PEDIDO DO USUARIO + CANCELAR COM UM LINK NO PROPRIO E-MAIL (30/12/2026, pedido urgente do dono).
-- Achado: send-weekly-summary mandava para TODOS os user_profiles ativos (sem inscricao, sem rodape de cancelamento), toda segunda 8h.
-- Agora: resumo semanal so para quem se inscreveu (weekly_email_subscriptions, padrao DESLIGADO); cada inscricao/agendamento tem um
-- token secreto (uuid) que cancela SEM login (email_unsubscribe) pelo link do e-mail; quem pode receber o que depende do perfil
-- (report_entitlements). "Assinatura": nao existe plano de relatorios ainda (api_plans e so da API); a tabela de direitos ja esta
-- pronta para ganhar uma coluna de plano.
-- ROLLBACK: drop function email_unsubscribe(uuid), can_receive_report(uuid,text); drop table report_entitlements, weekly_email_subscriptions;
--           alter table monthly_email_subscriptions drop column unsubscribe_token; alter table scheduled_exports drop column unsubscribe_token;
--           select cron.alter_job(jobid, active := true) from cron.job where jobname = 'weekly-email-summary-monday';  -- SO depois de revisar

CREATE TABLE IF NOT EXISTS public.weekly_email_subscriptions (
  user_id            uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  subscribed         boolean NOT NULL DEFAULT false,
  subscribed_at      timestamptz,
  unsubscribed_at    timestamptz,
  last_sent_at       timestamptz,
  unsubscribe_token  uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
);
ALTER TABLE public.weekly_email_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_weekly_subscription ON public.weekly_email_subscriptions;
CREATE POLICY own_weekly_subscription ON public.weekly_email_subscriptions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.weekly_email_subscriptions TO authenticated;

ALTER TABLE public.monthly_email_subscriptions ADD COLUMN IF NOT EXISTS unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS uq_monthly_unsub_token ON public.monthly_email_subscriptions (unsubscribe_token);
ALTER TABLE public.scheduled_exports ADD COLUMN IF NOT EXISTS unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS uq_exports_unsub_token ON public.scheduled_exports (unsubscribe_token);

-- o dono do token nao deve vazar para outros: leitura so da propria linha (RLS ja existente nas duas tabelas); nada novo a liberar.

-- ── quem pode receber o que (perfil minimo; plano pode virar coluna depois) ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.report_entitlements (
  kind     text PRIMARY KEY CHECK (kind IN ('weekly', 'monthly', 'export')),
  min_role text NOT NULL CHECK (min_role IN ('viewer', 'analyst', 'admin', 'master_admin'))
);
INSERT INTO public.report_entitlements (kind, min_role) VALUES ('weekly', 'viewer'), ('monthly', 'viewer'), ('export', 'analyst')
ON CONFLICT (kind) DO NOTHING;
ALTER TABLE public.report_entitlements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS read_report_entitlements ON public.report_entitlements;
CREATE POLICY read_report_entitlements ON public.report_entitlements FOR SELECT USING (true);
GRANT SELECT ON public.report_entitlements TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.role_level(p_role text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'viewer' THEN 1 WHEN 'analyst' THEN 2 WHEN 'admin' THEN 3 WHEN 'master_admin' THEN 4 ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION public.can_receive_report(p_user uuid, p_kind text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles u
      JOIN public.report_entitlements e ON e.kind = p_kind
     WHERE u.id = p_user AND u.is_active AND public.role_level(u.role::text) >= public.role_level(e.min_role)
  );
$$;
REVOKE ALL ON FUNCTION public.can_receive_report(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_receive_report(uuid, text) TO service_role;

-- ── cancelar pelo link do e-mail, SEM login: o token (uuid aleatorio) e a prova ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE n integer;
BEGIN
  IF p_token IS NULL THEN RETURN 'invalid'; END IF;
  UPDATE public.weekly_email_subscriptions SET subscribed = false, unsubscribed_at = now() WHERE unsubscribe_token = p_token;
  GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RETURN 'weekly'; END IF;
  UPDATE public.monthly_email_subscriptions SET subscribed = false, unsubscribed_at = now() WHERE unsubscribe_token = p_token;
  GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RETURN 'monthly'; END IF;
  UPDATE public.scheduled_exports SET export_status = 'paused' WHERE unsubscribe_token = p_token;
  GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RETURN 'export'; END IF;
  RETURN 'invalid';
END;
$$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
