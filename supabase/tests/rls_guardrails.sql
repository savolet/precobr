-- Guardrails de segurança do banco (SOMENTE LEITURA). Cada bloco devolve as VIOLAÇÕES; o resultado esperado é 0 linhas.
-- Rodar após qualquer migração:
--   supabase db query --remote --read-only -f supabase/tests/rls_guardrails.sql
-- (o CLI mostra o resultado do último comando; para ver todos, rode os blocos um a um ou use o painel SQL.)
-- Criado na auditoria de 2026-12-02 para impedir regressões dos problemas encontrados.

-- 1) anon não pode escrever em nenhuma tabela do schema public
select 'anon_write_grant' as violacao, table_name, string_agg(privilege_type, ',') privs
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
group by table_name;

-- 2) nenhuma política de escrita liberada a public/anon sem condição
select 'open_write_policy' as violacao, tablename, policyname
from pg_policies
where schemaname = 'public' and cmd in ('ALL','INSERT','UPDATE','DELETE')
  and roles::text ~ '(public|anon)'
  and (   (cmd = 'INSERT' and coalesce(with_check,'true') = 'true')
       or (cmd in ('UPDATE','DELETE') and coalesce(qual,'true') = 'true')
       or (cmd = 'ALL' and (coalesce(qual,'true') = 'true' or coalesce(with_check,'true') = 'true')));

-- 3) toda tabela de public tem RLS ligada
select 'rls_off' as violacao, relname
from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;

-- 4) nenhuma política confia em metadados editáveis pelo usuário
select 'trusts_user_metadata' as violacao, tablename, policyname
from pg_policies
where schemaname in ('public','storage')
  and (coalesce(qual,'') || coalesce(with_check,'')) ~* 'raw_user_meta_data|user_metadata';

-- 5) funções SECURITY DEFINER que o anon executa e não conferem o papel de quem chama
--    (lista de exceções esperadas: leitura pública/ auxiliares de RLS)
select 'anon_definer_unchecked' as violacao, p.proname
from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef
  and has_function_privilege('anon', p.oid, 'execute')
  and p.proname not in ('get_my_profile','get_user_role','has_min_role','scan_progress_is_admin','scan_progress_is_master',
                        'get_supplier_panel_products','get_supplier_product_chain_prices','get_supplier_product_trend',
                        'sync_my_role_from_metadata','api_gate',
                        -- leitura publica so de AGREGADOS (sem dado pessoal), janela limitada a 7/14/30 dias: pagina /metodologia
                        'get_inflation_comparison','get_inflation_by_state','get_chain_price_level');

-- 6) a trigger que protege role/is_active existe
select 'missing_role_trigger' as violacao
where not exists (select 1 from pg_trigger where tgname = 'user_profiles_protect_privileged' and not tgisinternal);

-- 7) usuário novo nasce viewer (handle_new_user não pode ler role de raw_user_meta_data)
select 'handle_new_user_trusts_metadata' as violacao
where pg_get_functiondef('public.handle_new_user()'::regprocedure) ~* 'raw_user_meta_data->>''role''';

-- 8) perfis privilegiados sem respaldo em app_metadata (informativo: a conta master criada pelo painel pode aparecer aqui)
select 'privileged_without_app_metadata' as aviso, up.role
from public.user_profiles up join auth.users au on au.id = up.id
where up.role in ('admin','master_admin') and (au.raw_app_meta_data->>'role') is distinct from up.role::text;

-- 9) políticas cujo NOME promete um papel (admin/analyst/master) mas cuja condição não confere papel nem dono
select 'policy_name_promises_role' as violacao, tablename, policyname
from pg_policies
where schemaname = 'public'
  and policyname ~* '(admin|analyst|master)'
  and coalesce(qual,'') !~* '(has_min_role|user_profiles|scan_progress_is|service_role)'
  and coalesce(with_check,'') !~* '(has_min_role|user_profiles|scan_progress_is|service_role)';

-- 10) leitura aberta (true) a usuários logados em tabelas com dado de pessoa
select 'open_read_personal_table' as violacao, tablename, policyname
from pg_policies
where schemaname = 'public' and cmd = 'SELECT' and coalesce(qual,'true') = 'true'
  and roles::text !~ '(service_role)'
  and tablename in ('nfe_imports','nfe_product_prices','monthly_email_subscriptions','price_alerts','user_profiles','audit_logs','api_keys','export_logs','supplier_products','watchlist');

-- 11) contadores da trava da API: sem acesso direto de anon/authenticated (só api_gate mexe nesta tabela)
select 'api_counters_exposed' violacao, g.grantee || ' ' || g.privilege_type detalhe
from information_schema.role_table_grants g
where g.table_schema = 'public' and g.table_name = 'api_rate_counters'
  and g.grantee in ('anon','authenticated');

-- 12) admin nao le itens de nota de segmento sensivel de terceiros (LGPD art. 11): toda politica SELECT de
--     nfe_product_prices que libera por papel admin precisa NEGAR POR PADRAO: so segmento compartilhavel e nao
--     sensivel (nota mal classificada em 'outros', inclusive PDF sem NCM, fica fora) E nunca NCM 3003-3006
select 'admin_reads_sensitive_items' as violacao, policyname
from pg_policies
where schemaname = 'public' and tablename = 'nfe_product_prices' and cmd in ('SELECT','ALL')
  and coalesce(qual,'') ~* 'has_min_role|user_profiles'
  and (coalesce(qual,'') !~* 'compartilhavel' or coalesce(qual,'') !~* 'sensivel'
       or coalesce(qual,'') !~ '3003');

-- 13) ponte do catalogo real: sem execucao nas ultimas 30 h, ou ultima execucao com 0 precos copiados
--     (aviso: a coleta pode ter parado ou o catalogo nao recebeu leituras novas; rodar e conferir cron_job_log)
select 'ponte_catalogo_parada' as aviso,
       coalesce('ultima execucao ' || to_char(max(ran_at), 'YYYY-MM-DD HH24:MI') || ' UTC', 'nunca executou') as detalhe
  from public.cron_job_log
 where job = 'catalog_bridge'
having max(ran_at) is null or max(ran_at) < now() - interval '30 hours';

select 'ponte_catalogo_zero_precos' as aviso, 'ultima execucao copiou 0 precos (' || to_char(ran_at, 'YYYY-MM-DD HH24:MI') || ' UTC)' as detalhe
  from (select ran_at, result from public.cron_job_log where job = 'catalog_bridge' order by ran_at desc limit 1) u
 where coalesce((result->>'precos_gravados')::int, 0) = 0;
