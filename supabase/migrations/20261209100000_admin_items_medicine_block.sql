-- NAO reaplicar sozinha: substituida por 20261209110000_admin_items_default_deny.sql (esta NAO cobria item sem NCM/PDF).
-- Admin nao le item de medicamento (NCM 3003-3006) de terceiros, em qualquer segmento (revisao final da Etapa 1).
-- Contexto: o bloqueio de 20261208150000 dependia so do segmento da nota. Nota de farmacia que escapa da regra de nome
-- (manipulacao, "Botica", hospital, clinica) e cujos itens 3003-3006 ficam abaixo de 50% do valor cai em outros/padrao;
-- importacao por PDF nao tem NCM (a regra por itens nunca pega); remedio comprado em nota de supermercado idem. Nesses
-- casos o admin lia os itens de medicamento. Agora a politica tambem exclui NCM 3003-3006 (mesma expressao de
-- is_shareable_item). Os proprios itens do admin continuam visiveis pela politica _select_mine.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (caso 6.9);
--             python scripts/run_guardrails.py -> exit 0 (bloco 12 exige 'sensivel' e '3003' na politica).
-- ROLLBACK:   recriar admins_view_all_nfe_product_prices como em 20261208150000 (secao 8), sem a condicao de NCM.

DROP POLICY IF EXISTS "admins_view_all_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "admins_view_all_nfe_product_prices" ON public.nfe_product_prices
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin')
         AND NOT EXISTS (SELECT 1 FROM public.market_segments s
                          WHERE s.id = nfe_product_prices.segmento AND s.sensivel)
         AND regexp_replace(coalesce(ncm, ''), '[^0-9]', '', 'g') !~ '^(3003|3004|3005|3006)');
