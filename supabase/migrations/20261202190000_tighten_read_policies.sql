-- Políticas cujo NOME prometia uma restrição de papel, mas cuja condição era apenas `true` (ou só "ser o autor"):
--   nfe_imports / nfe_product_prices  "analysts_view_all_*"        -> qualquer usuário logado lia as notas fiscais de TODOS
--                                                                     (chave da NF-e, CNPJ do emitente, itens e valores = dado de compra, LGPD)
--   monthly_report_logs               "admins_read_monthly_report_logs" -> qualquer usuário logado lia o histórico de envios
--   duplicate_merge_decisions         "analysts_*"                 -> qualquer usuário logado (inclusive viewer) gravava decisões de
--                                                                     unificação/descarte, que valem para todos
--
-- Depois desta migração:
--   * nfe_*: cada usuário lê/grava SÓ as próprias linhas (as políticas "dono" já existentes) e admin/master lê todas;
--   * monthly_report_logs: só admin lê (escrita continua só do service_role);
--   * duplicate_merge_decisions: só analyst+ lê e grava (a tela já exige analyst); UPDATE só das próprias decisões.
--   merge_products() é SECURITY DEFINER e continua gravando a decisão normalmente.
--
-- ACCEPTANCE (somente leitura):
--   SELECT policyname, cmd, qual FROM pg_policies WHERE tablename IN ('nfe_imports','nfe_product_prices','monthly_report_logs','duplicate_merge_decisions') ORDER BY 1;
--   -> nenhuma com qual = 'true' nem sem has_min_role/uid.
-- ROLLBACK: recriar as políticas antigas com USING (true) (SELECT) e WITH CHECK (decided_by = auth.uid()) (INSERT/UPDATE).

-- ── NF-e ─────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "analysts_view_all_nfe_imports" ON public.nfe_imports;
CREATE POLICY "admins_view_all_nfe_imports" ON public.nfe_imports
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS "analysts_view_all_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "admins_view_all_nfe_product_prices" ON public.nfe_product_prices
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

-- ── histórico de envios de e-mail ────────────────────────────────────────────
DROP POLICY IF EXISTS "admins_read_monthly_report_logs" ON public.monthly_report_logs;
CREATE POLICY "admins_read_monthly_report_logs" ON public.monthly_report_logs
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

-- ── decisões de duplicados ───────────────────────────────────────────────────
DROP POLICY IF EXISTS "analysts_read_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_read_merge_decisions" ON public.duplicate_merge_decisions
  FOR SELECT TO authenticated
  USING (public.has_min_role('analyst'));

DROP POLICY IF EXISTS "analysts_insert_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_insert_merge_decisions" ON public.duplicate_merge_decisions
  FOR INSERT TO authenticated
  WITH CHECK (public.has_min_role('analyst') AND decided_by = auth.uid());

DROP POLICY IF EXISTS "analysts_update_own_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_update_own_merge_decisions" ON public.duplicate_merge_decisions
  FOR UPDATE TO authenticated
  USING (public.has_min_role('analyst') AND decided_by = auth.uid())
  WITH CHECK (public.has_min_role('analyst') AND decided_by = auth.uid());
