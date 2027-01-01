-- Alertas de preço por e-mail: link de cancelamento sem login (01/01/2027, pendente H4 do relatório vivo).
-- Sem linha = continua recebendo (criar o limiar já é o pedido do usuário); com o link do e-mail, a pessoa desliga.
-- ROLLBACK: restaurar email_unsubscribe da migração 20261230100000 (sem o ramo 'alert'); drop table public.alert_email_preferences;

CREATE TABLE IF NOT EXISTS public.alert_email_preferences (
  user_id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled           boolean NOT NULL DEFAULT true,
  unsubscribed_at   timestamptz,
  unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
);
ALTER TABLE public.alert_email_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_alert_email_pref ON public.alert_email_preferences;
CREATE POLICY own_alert_email_pref ON public.alert_email_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.alert_email_preferences TO authenticated;

-- Só o serviço (Edge Function) obtém/cria o token do destinatário e sabe se ele desligou.
CREATE OR REPLACE FUNCTION public.alert_email_gate(p_email text)
RETURNS TABLE (allowed boolean, token uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE uid uuid; r public.alert_email_preferences;
BEGIN
  SELECT id INTO uid FROM public.user_profiles WHERE lower(email) = lower(p_email) AND is_active LIMIT 1;
  IF uid IS NULL THEN RETURN QUERY SELECT true, NULL::uuid; RETURN; END IF;  -- sem conta: sem como cancelar por token
  INSERT INTO public.alert_email_preferences (user_id) VALUES (uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO r FROM public.alert_email_preferences WHERE user_id = uid;
  RETURN QUERY SELECT r.enabled, r.unsubscribe_token;
END;
$$;
REVOKE ALL ON FUNCTION public.alert_email_gate(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.alert_email_gate(text) TO service_role;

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
  UPDATE public.alert_email_preferences SET enabled = false, unsubscribed_at = now() WHERE unsubscribe_token = p_token;
  GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RETURN 'alert'; END IF;
  RETURN 'invalid';
END;
$$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
