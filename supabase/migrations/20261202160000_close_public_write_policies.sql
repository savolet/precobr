-- Auditoria de RLS (2026-12-02): 8 tabelas tinham política de escrita "ALL ... USING (true)" para o papel
-- {public}, ou seja, QUALQUER pessoa com a chave anon (que é pública, vai no JavaScript do site) podia
-- inserir, alterar e APAGAR: products, chain_prices, supermarket_chains, inflation_metrics (os dados que
-- sustentam o índice de inflação), scan_config, price_thresholds, threshold_alerts e price_alerts.
-- Além disso o papel anon tinha INSERT/UPDATE/DELETE/TRUNCATE em ~55 tabelas (a RLS era a única barreira).
--
-- Esta migração:
--   1) remove as políticas public_write_* e coloca no lugar quem realmente escreve;
--   2) retira de anon os privilégios de escrita (defesa em profundidade) e dos defaults de tabelas futuras.
--
-- QUEM ESCREVE HOJE (conferido no código):
--   * Edge Functions de varredura: usuário de serviço (role admin)      -> admin_scan_write_* (já existem)
--   * /busca (usuário logado) cria produto "Importado" + 1 preço          -> política de INSERT restrita abaixo
--   * telas de alertas/limiares (RoleGuard analyst)                       -> price_thresholds / threshold_alerts: analyst
--   * configuração de varredura e de redes (admin)                        -> scan_config: admin
--
-- LEITURA pública (public_read_*) é mantida: o site mostra preços sem login.
-- price_alerts guarda telefone (dado pessoal): sai a leitura pública e fica só admin (tabela hoje vazia).
--
-- ACCEPTANCE (somente leitura)
--   SELECT tablename, policyname FROM pg_policies WHERE schemaname='public' AND cmd IN ('ALL','INSERT','UPDATE','DELETE')
--     AND roles::text ~ '(public|anon)' AND coalesce(qual,'true')='true';          -> só api_keys_own_* (têm condição)
--   SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='anon' AND table_schema='public'
--     AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE');                 -> 0
-- TESTE FUNCIONAL depois de aplicar: (a) logar como viewer e buscar um produto externo em /busca (insere);
--   (b) como master admin, rodar uma varredura manual; (c) como analyst, criar/pausar um limiar em /configurar-alertas.
-- ROLLBACK: recriar as políticas public_write_* (CREATE POLICY ... FOR ALL TO public USING (true) WITH CHECK (true))
--   e GRANT INSERT, UPDATE, DELETE ON <tabela> TO anon.

-- ── 1) remover escrita pública ───────────────────────────────────────────────
DROP POLICY IF EXISTS "public_write_products"          ON public.products;
DROP POLICY IF EXISTS "public_write_chain_prices"      ON public.chain_prices;
DROP POLICY IF EXISTS "public_write_chains"            ON public.supermarket_chains;
DROP POLICY IF EXISTS "public_write_inflation"         ON public.inflation_metrics;
DROP POLICY IF EXISTS "public_write_scan_config"       ON public.scan_config;
DROP POLICY IF EXISTS "public_write_price_thresholds"  ON public.price_thresholds;
DROP POLICY IF EXISTS "public_write_threshold_alerts"  ON public.threshold_alerts;
DROP POLICY IF EXISTS "public_write_alerts"            ON public.price_alerts;
DROP POLICY IF EXISTS "public_read_alerts"             ON public.price_alerts;

-- ── 2) quem escreve passa a ser explícito ────────────────────────────────────
-- /busca: usuário logado cadastra produto encontrado fora, só como "Importado/new" (sem sobrescrever catálogo)
CREATE POLICY "authenticated_insert_imported_products" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (category = 'Importado' AND product_status = 'new');

-- ...e o preço observado nessa busca (um registro positivo, em estoque)
CREATE POLICY "authenticated_insert_observed_chain_prices" ON public.chain_prices
  FOR INSERT TO authenticated
  WITH CHECK (price > 0 AND product_id IN (SELECT id FROM public.products WHERE category = 'Importado'));

CREATE POLICY "admin_write_scan_config" ON public.scan_config
  FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

CREATE POLICY "analyst_write_price_thresholds" ON public.price_thresholds
  FOR ALL TO authenticated
  USING (public.has_min_role('analyst')) WITH CHECK (public.has_min_role('analyst'));

CREATE POLICY "analyst_write_threshold_alerts" ON public.threshold_alerts
  FOR ALL TO authenticated
  USING (public.has_min_role('analyst')) WITH CHECK (public.has_min_role('analyst'));

CREATE POLICY "admin_all_price_alerts" ON public.price_alerts
  FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- ── 3) anon nunca escreve ────────────────────────────────────────────────────
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon;

-- ── 4) funções SECURITY DEFINER que o anon conseguia chamar como RPC ─────────
-- refresh_scan_derived_data() não confere o papel de quem chama (recalcula dados derivados: custo/DoS por qualquer
-- pessoa com a chave anon). O weekly-price-scan a chama já autenticado como usuário de serviço.
-- As funções de trigger não devem ser expostas como RPC.
-- (purge_seed_price_data, run_system_backup, create_api_key, regenerate_api_key, disable_unscannable_chains e
--  get_scan_health JÁ checam o papel internamente; mantêm-se, mas sem EXECUTE para anon.)
REVOKE EXECUTE ON FUNCTION public.refresh_scan_derived_data() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.refresh_scan_derived_data() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.append_chain_price_history()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.append_catalog_price_history() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()              FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.purge_seed_price_data()        FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.run_system_backup(text)        FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.disable_unscannable_chains()   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_api_key(text, text)     FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.regenerate_api_key(uuid)       FROM PUBLIC, anon;
