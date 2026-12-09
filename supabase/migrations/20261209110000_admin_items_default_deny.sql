-- Admin le itens de terceiros SO em segmento compartilhavel e sem NCM de medicamento (negar por padrao).
-- Decisao do dono em 2026-12-09. Fecha a brecha residual de 20261209100000: item SEM NCM (importacao por PDF) de nota
-- de farmacia mal classificada (outros/padrao) continuava visivel ao admin, porque so o NCM 3003-3006 era excluido.
-- Agora a regra e positiva: o segmento da nota precisa ser compartilhavel (hoje so supermercado) E o item nao pode ter
-- NCM 3003-3006. Notas em 'outros', em segmento sensivel ou sem segmento ficam fora. Os proprios itens do admin
-- continuam visiveis pela politica nfe_product_prices_select_mine. Cabecalho da nota (nfe_imports) nao muda.
-- Substitui a politica de 20261209100000 (NAO reaplicar aquela sozinha).
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (casos 6.9a-h);
--             python scripts/run_guardrails.py -> exit 0 (bloco 12 exige 'compartilhavel' e '3003' na politica).
-- ROLLBACK:   reaplicar a politica de 20261209100000_admin_items_medicine_block.sql.

DROP POLICY IF EXISTS "admins_view_all_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "admins_view_all_nfe_product_prices" ON public.nfe_product_prices
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin')
         AND EXISTS (SELECT 1 FROM public.market_segments s
                      WHERE s.id = nfe_product_prices.segmento AND s.compartilhavel AND NOT s.sensivel)
         AND regexp_replace(coalesce(ncm, ''), '[^0-9]', '', 'g') !~ '^(3003|3004|3005|3006)');
