-- audit_logs: qualquer usuário logado podia inserir linhas com user_id de OUTRA pessoa (política WITH CHECK true),
-- falsificando a trilha de auditoria. Todos os escritores do app (auditLogger.ts, /api/stop-scans, /api/trigger-full-scan)
-- já gravam user_id = auth.uid(); logo a restrição não quebra nenhum fluxo conhecido.
-- Linhas escritas por service role / pg_cron (user_id nulo) não passam por RLS.
--
-- get_scan_health já recusa quem não é analyst (RAISE 'Forbidden'); retiramos o EXECUTE do anon por higiene.
-- get_supplier_* e scan_progress_is_* ficam como estão: as primeiras só devolvem preços já públicos (painel público,
-- decisão do usuário em 2026-12-02) e as segundas são usadas dentro de políticas RLS (revogar quebraria SELECT do anon).
--
-- ACCEPTANCE: SELECT with_check FROM pg_policies WHERE tablename='audit_logs' AND cmd='INSERT'  -> (user_id = auth.uid())
-- ROLLBACK: recriar a política com WITH CHECK (true).

DROP POLICY IF EXISTS "authenticated_insert_audit_logs" ON public.audit_logs;
CREATE POLICY "authenticated_insert_audit_logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

REVOKE EXECUTE ON FUNCTION public.get_scan_health(integer, integer) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_scan_health(integer, integer) TO authenticated;
