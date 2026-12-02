-- Alinha o repositório com produção: as RPCs de alert settings só devem ser
-- executáveis por usuários autenticados (CREATE FUNCTION concede EXECUTE a PUBLIC por padrão).
-- Já aplicado manualmente em produção em 2026-12-02; idempotente.
-- Rollback: GRANT EXECUTE ON FUNCTION public.get_my_alert_settings() TO PUBLIC;
--           GRANT EXECUTE ON FUNCTION public.set_my_alert_settings(TEXT, NUMERIC) TO PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_my_alert_settings() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_my_alert_settings(TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_alert_settings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_alert_settings(TEXT, NUMERIC) TO authenticated;
