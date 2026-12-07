# Registro — Cesta Básica (itens 1 e 2 da fila do backlog)

Última atualização: 2026-12-05. Serve de log para retomar o trabalho sem depender de conversa ou memória.

## 1. Café do Zaffari (CONCLUÍDO em produção)

- **Sintoma:** a cesta mostrava café a R$ 48,60 (500 g) no Zaffari, o mais caro entre as redes.
- **Causa:** o Zaffari tem só 2 cafés casados: Nescafé Gold 250 g (R$ 33,70) e 3 Corações Extraforte 250 g (R$ 14,90).
  `percentile_cont(0.5)` de 2 valores é a média: (67,40 + 29,80) / 2 = 48,60 por 500 g — preço que nenhum produto tem.
- **Correção:** migração `supabase/migrations/20261205120000_cesta_median_discreta.sql` troca a mediana por rede para
  `percentile_disc(0.5)` (preço atual e mês anterior). A referência entre redes (`ref`) segue com `percentile_cont`.
- **Aplicação (2026-12-05):** `supabase db query --remote --yes -f <migração>` e depois `select public.refresh_cesta_basica_prices();`
  → `refreshed: true`, 92 linhas, 55 com variação mensal.
- **Efeito medido (antes x depois, 92 linhas):** 26 linhas mudaram, todas para baixo. Café: 10 redes (−3% a −38,7%);
  açúcar: 4 (−0,6% a −51,2%); óleo: 4; leite: 3; arroz: 3; farinha: 1; feijão: 1. Zaffari café 48,60 → 29,80.
- **Rollback:** reaplicar a função de `20261204170000_cesta_prev_month_window.sql` e rodar `refresh_cesta_basica_prices()`.
  O cron `refresh-cesta-basica` (19:10 UTC) recalcula todo dia.

## 2. Itens sem preço (carne, batata, tomate, pão francês, banana) — preço por kg de NOTA FISCAL (codificado 2026-12-05)

- **Problema:** `refresh_cesta_basica_prices()` só casa 8 dos 13 itens (arroz, feijão, farinha, açúcar, óleo, manteiga, leite, café). Os 5 acima não
  existem no catálogo coletado. Fontes de varredura: só Atacadão e Carrefour geram preço; Assaí e Pão de Açúcar com 0 preços desde 2026-10-16
  (API VTEX 404); Mateus e Tauste desativados; robots.txt do Tauste proíbe rastreadores (não raspar, nem fingir ser Googlebot).
- **Decisão do dono:** usar o preço POR KG das notas fiscais que ele mesmo importa em `/importar-nfe`.
- **Por que tabela separada:** a tela compara redes só nos itens que TODAS têm e exige >= 4 itens por rede (`src/lib/cestaComparison.ts`). Linhas de nota
  (2-4 itens por rede) não entrariam na comparação e poderiam derrubar redes válidas; API v1, planejador e cesta otimizada leem `cesta_basica_chain_prices`.
- **Migração:** `supabase/migrations/20261205140000_cesta_precos_nota_fiscal.sql` cria `nfe_rede_map` (CNPJ raiz de 8 dígitos -> rede: 65897910 Tauste,
  57508426 Coop), `cesta_basica_nfe_prices` (item, rede, preço/kg, nº itens, nº notas, data da nota mais recente), a função
  `refresh_cesta_nfe_prices()` e o cron `refresh-cesta-nfe` (19:20 UTC, após o refresh da cesta às 19:10).
- **Regras do cálculo:** só unidade KG; regex estrita por item com exclusões e limites plausíveis por kg (carne 15-200, batata 1-30, tomate 1-40,
  pão 5-60); mediana discreta dos últimos 180 dias; só notas importadas por usuários ativos master_admin/admin/analyst (dado público não pode ser
  envenenado por nota de usuário comum). Carne = só "músculo" (o item da cesta é "Carne Bovina (músculo)", referência DIEESE); cortes nobres inflariam.
  Banana fica sem preço por kg: o item da cesta é por dúzia (7,5 dz) e não há conversão dz<->kg definida (decisão pendente do dono).
- **Guarda só agregado:** nenhum user_id, nome de produto ou dado pessoal; CPF/nome do consumidor nunca são gravados.
- **Prévia (leitura, antes de aplicar):** 6 linhas — Coop: batata 5,94 (3 notas), carne 39,99, pão 15,88, tomate 7,96; Tauste: carne 51,58, pão 15,85 (2 notas, 01/12).
  Na prévia o pão do Tauste só apareceu depois de alargar a regra para "francês" em qualquer posição do nome (testado só com contagens, sem ler itens).
- **Tela:** bloco "Preços por kg de notas fiscais" (`CestaBasicaNfePrices.tsx`) abaixo da tabela principal, com data e nº de notas; some sozinho sem dados.
  Fica FORA do total e da comparação.
- **Limites:** amostra pequena (1-3 notas por item), notas da Coop são de jul-ago (mais de 100 dias). Mais notas importadas melhoram o dado; o cron recalcula
  todo dia e o `select refresh_cesta_nfe_prices();` recalcula na hora.
- **Rollback:** `select cron.unschedule('refresh-cesta-nfe'); drop function public.refresh_cesta_nfe_prices(); drop table public.cesta_basica_nfe_prices; drop table public.nfe_rede_map;`
- **Aberto:** conversão da banana (dz->kg); reparar scanners do Assaí/Pão de Açúcar; Tauste só com permissão escrita ou feed; mapear outras redes (basta uma linha em `nfe_rede_map`).

### Banana por peso e por unidade (2026-12-06)

- Pedido do dono: calcular a banana "pelos 2 tipos, peso e unidade, se der". Migração `20261206160000_cesta_nfe_banana_peso_unidade.sql` (APLICADA):
  `cesta_basica_nfe_prices` ganha `basis` ('kg' ou 'dz') na chave; a função calcula banana em kg (itens KG, limite 2 a 30) e em dúzia (itens DZ como estão, itens UN x 12,
  limite 3 a 40). NÃO há conversão kg<->dúzia (peso médio não inventado).
- Estado: todas as notas de banana são por KG (Coop 6,94 em 07/2026; Pão de Açúcar 5,29 em 10/2026; Tauste 6,98 em 05/2026, fora da janela de 180 dias).
  Nenhuma por unidade/dúzia, então a linha "por dúzia" fica "—" e aparece sozinha quando houver nota por unidade ou dúzia.
- Tela: a tabela "Preços de notas fiscais (por kg e por dúzia)" tem 2 linhas de banana.

## 3. Redes irmãs com preços copiados (CONCLUÍDO em produção, 2026-12-05)

- **Sintoma:** Muffato (3 ids), Super Nosso (2 ids) e GBarbosa/Cencosud (2 ids) apareciam com os mesmos valores em cesta, rankings e variação geográfica.
- **Causa:** a varredura consulta o site sem enviar região (CEP/canal de venda) e grava o preço padrão da vitrine sob todos os ids que
  apontam para o mesmo host (`STORE_CATALOGS`). Medido nos produtos em comum dos últimos 10 dias: 100% de preço e URL idênticos
  (Muffato x3: 55 produtos; Super Nosso: 45; GBarbosa/Cencosud: 42).
- **Decisão do dono:** manter 1 por site e apagar as cópias. Mantidas: `chain-muffato`, `chain-supernosso-df` (a que `catalog-discovery`
  e `price-scan-by-category` já usam) e `chain-gbarbosa-ba`. Desativadas (`enabled=false`): `chain-super-muffato-mt`,
  `chain-super-muffato-pe`, `chain-super-nosso-es`, `chain-cencosud`.
- **Migração:** `supabase/migrations/20261205130000_redes_irmas_duplicadas.sql`, aplicada com
  `supabase db query --remote --yes -f <arquivo>`, seguida de `refresh_cesta_basica_prices()`.
- **Apagado (só cópias derivadas):** chain_price_history 7.636; chain_prices 775; catalog_item_listings 2.462; catalog_price_history 718;
  catalog_prices 196; product_ean_map 45; cesta_basica_chain_prices 29; anomaly_detections 8.
  **Preservado:** cadastro das redes, `chain_store_configs`, `chain_scan_preferences`, `scan_chain_results`, `catalog_discovery_runs`.
- **Verificação pós-aplicação:** 0 linhas das 4 redes em todas as tabelas acima; as 4 com `enabled=false`; as 3 mantidas com `enabled=true`;
  cesta recalculada: 63 linhas (eram 92), 11 redes, 8 itens, 36 com variação mensal.
- **Não precisou de deploy:** as varreduras só leem redes com `enabled=true`.
- **Rollback:** `update supermarket_chains set enabled=true where id in (...)`; as cópias apagadas não voltam (eram duplicatas).
  **NÃO reativar** sem antes a varredura enviar a região (VTEX regionId/CEP), senão as cópias voltam.
- **Aberto (opcional):** preço regional de verdade exige a varredura enviar a região da loja; hoje o dado de Muffato/Super Nosso/GBarbosa é o da vitrine padrão do site, sem região.
- **Pendente de mesma natureza:** outros ids no mesmo host em `STORE_CATALOGS` (ex.: `chain-comper-go`/`ms`, `chain-fort-atacadista`/`-ms`,
  `chain-oba`/`chain-hortifruti`, `chain-gpa`/`chain-pao-de-acucar-pr`) não mostraram preços idênticos no teste de hoje (sem produtos em comum com dados), mas
  devem ser reconferidos quando tiverem preços.

## 4. Próximo da fila

Acessibilidade → agregação no servidor → `_shared` das Edge Functions + pin do
supabase-js → conta de serviço do cron → `features` por plano → testes de UI. Cartographer só ao fim da fila.

## Manutenção das Edge Functions (2026-12-06)

- `supabase-js` já está fixado em `@2.49.4` nas 9 funções (item "pin" da fila: concluído). pdf-lib em 1.17.1; `std@0.192.0` nas 4 que usam `serve`.
- Removida a cópia morta `daily-price-scan/storeCatalogs.ts` (239 linhas idênticas à da `weekly-price-scan`; nenhuma função a importava).
- **Duplicação que sobra, de propósito não mexida:** o mapa de hosts das redes (`STORE_CATALOGS`) existe em 5 lugares (`weekly-price-scan/storeCatalogs.ts` e `index.ts`, `daily-price-scan/index.ts`,
  `catalog-discovery`, `price-scan-by-category`) com SUBCONJUNTOS diferentes (ex.: `catalog-discovery` e `price-scan-by-category` só têm `chain-muffato` e `chain-supernosso-df`, as outras 2 funções têm também as redes irmãs
  desativadas). Unificar num `_shared/storeHosts.ts` exige decidir qual conjunto cada função varre (mudança de comportamento) e republicar as 9 funções; fazer junto com o endurecimento da conta de serviço do cron.
- CORS: o bloco se repete em 9 funções, mas com cabeçalhos diferentes (só as de varredura aceitam `x-scan-secret`); ganho de unificar é pequeno.

## Conta de serviço dedicada do cron (decisão técnica, 2026-12-06; tarefa do usuário)

- As funções `weekly-price-scan`, `daily-price-scan`, `catalog-discovery` e `price-scan-by-category` entram com `SCAN_USER_EMAIL`/`SCAN_USER_PASSWORD` (hoje a conta do master admin humano; a RLS só deixa
  `master_admin` iniciar scan). Enum de papéis: viewer, analyst, admin, master_admin (não existe papel "service").
- Melhoria viável SEM código: criar uma conta NÃO humana (ex.: `cron-scanner@<domínio do projeto>`) com papel master_admin em /admin/users ("Criar Novo Usuário"), com senha longa aleatória, e trocar os segredos:
  `supabase secrets set SCAN_USER_EMAIL=<novo e-mail> SCAN_USER_PASSWORD=<senha>` (a senha nunca passa pelo chat). Ganho: a senha da conta humana sai das Edge Functions, a auditoria separa quem iniciou o scan e a conta do cron
  pode ser girada sem afetar ninguém. Depois confirmar uma varredura (cron_job_log) e desativar a senha antiga.
- Melhoria maior (não feita): papel `service` com permissões mínimas (só as tabelas de varredura) exige criar o valor no enum e revisar as políticas de ~15 tabelas; fica para quando houver mais de um operador.

## `features` por plano da API (2026-12-06)

- Migração `20261206190000_api_gate_features.sql` (APLICADA): `api_gate` passa a aplicar `api_plans.features`. Com chave: endpoint fora do plano → 403 `feature_not_in_plan`, antes de contar limite ou
  cota. Sem chave: vale o plano free (products, chains); basket e price-trends exigem chave de plano pago. Lista de features vazia/nula = sem restrição (plano customizado não fica trancado).
- Alinha o servidor ao que `/api-planos` já prometia (free sem cesta básica e sem tendências). Nenhuma tela do site consome `/api/v1`.
- Testado com chaves de teste em transação desfeita: free recebe 403 em basket e price-trends e passa em products; pro passa em basket e price-trends e recebe 403 em bulk-export (só enterprise); as
  recusas não gastam cota (requests_this_month = 1 após 1 chamada permitida e 2 recusas). Chaves de teste não ficaram no banco.
- Rollback: reaplicar a função de `20261204120000_api_gate.sql` e `drop function public.api_plan_allows(jsonb, text)`.

### Segurança das features/planos da API (2 revisões automáticas, 2026-12-06; corrigidas e aplicadas)

- **Escalada de plano (HIGH, CONFIRMADA por teste):** as policies `api_keys_own_insert/update` só checavam o dono; qualquer usuário autenticado podia criar uma chave já no plano enterprise ou trocar `plan_id` da
  própria chave (provado como viewer em transação desfeita; vale desde antes das features). Correção `20261206200000_api_keys_escalation_fix.sql` (APLICADA): sem INSERT direto; UPDATE só em `name` e `status`
  (GRANT por coluna) + trigger `api_keys_guard` (não admin não muda plano, hash, dono, uso, validade; chave revogada não reativa). Provas pós-correção: UPDATE de plano, INSERT no enterprise e zerar
  uso/validade → `permission denied`; reativar revogada → bloqueada; renomear e revogar a própria chave e `create_api_key('x','free')` → funcionam; `create_api_key(…,'enterprise')` como usuário comum já era
  recusada pela função ("Only the free plan can be self-assigned"). Nenhuma chave de teste ficou no banco.
- **Falha aberta (MEDIUM):** `api_plan_allows` liberava tudo com lista nula/vazia. Agora NEGA por padrão; liberar tudo exige `"*"` na lista; chave com plano inexistente → 403; plano free ausente ou sem lista →
  só `products` e `chains`. Os 3 planos atuais têm lista explícita, então nada muda para eles. Observação: um plano customizado novo com `features = '[]'` fica sem acesso até receber lista ou `"*"`.
- Pendência de higiene: verificar outras tabelas com policy "own insert/update" que guardem campos de privilégio (plano, papel, cota) editáveis pelo dono; `user_profiles.role` já foi tratada em 04/12.

## Agregação no servidor (2026-12-07)
- Migração `20261207140000_chain_price_stats.sql` (APLICADA): RPC `get_chain_price_stats()` (SECURITY INVOKER, anon+authenticated) devolve por rede quantidade e soma dos preços em estoque de `chain_prices`.
- `/analytics-regional`: RegionalChainsTable, RegionalKPIStrip e StateComparisonChart usam `src/lib/chainPriceStats.ts` (uma chamada compartilhada, dedupe de 2 s) em vez de baixar ~2,6 mil linhas cada (9 pedidos paginados → 1). Médias/spread/estado são matematicamente idênticos (média ponderada = Σsoma/Σqtd). Conferido em produção: 11 redes, 2.612 linhas, soma R$ 37.502,40 igual à consulta direta.
- Não mexido: ExportRegionalReport e RegionalPriceReport (precisam das linhas por produto).
- Renomeadas 2 migrações com timestamp repetido: `20261207120000_email_crons_http_timeout.sql`, `20261207130000_nfe_rede_map_carrefour.sql` (Carrefour aplicado hoje).

## Testes de interface (E2E, 2026-12-07)
- Playwright 1.52.0 (`npm run e2e`), pasta `e2e/`, somente leitura contra https://precobr.com.br. Workflow `.github/workflows/e2e.yml`: após deploy da Vercel em main (evento `status`, context "Vercel" = success; a Vercel NÃO cria GitHub Deployments), diário 10:00 UTC e manual. Runner fixo `ubuntu-24.04` (Playwright 1.52 não suporta 26.04).
- Público (18 testes, verdes no CI): 4 páginas abertas, 4 com "Acesso Restrito", amostra que redireciona p/ /login, contagem das 66 rotas (`e2e/routes.ts` — rota nova = incluir lá), API v1 (products/chains 200; basket/price-trends 403 feature_not_in_plan).
- Viewer (só com segredos `E2E_EMAIL`/`E2E_PASSWORD`): 50 telas abrem sem erro JS e sem voltar ao login; 12 telas /admin redirecionam o viewer para /.
- SEGURANÇA: trace/vídeo/screenshot desligados e nenhum upload de artefato (repo público: o trace guardaria o token de sessão). Sessão salva em `e2e/.auth/` (gitignored).
- 2026-12-07: conta de teste `e2e-viewer@precobrdb.com` (viewer, sem dado pessoal) criada; segredos `E2E_EMAIL`/`E2E_PASSWORD` no GitHub. Primeira execução completa: **82/82 verdes** (18 públicos + login + 63 do viewer). Senha não existe fora do GitHub: para trocar, gerar outra e regravar o segredo.

## Achados "low" do cartographer — lote 1 (2026-12-07)
Reconferidos contra o código atual; já corrigidos antes: `+-2,1%` em marcas, `select('*')` na API v1 de produto, 404 que mascarava erro, AppLogo sem teclado, `is_active` no middleware, rótulo do orçamento.
- **LGPD:** `send-weekly-summary` devolvia o e-mail de cada destinatário na resposta HTTP, que o pg_net grava em `net._http_response`. Agora só `sent/failed/total/failure_reasons` (sem endereço). Deploy feito em 07/12 (v16, pelo usuário com `--yes`).
- `operacoes` › Taxa de sucesso por rede: `.limit(12)` escondia 8 das 20 redes ativas; removido (consulta seguinte já é paginada).
- `cesta-basica`: "13 itens DIEESE" vem de `items.length`; ordenar por preço de uma rede manda itens sem preço para o fim (antes contavam como R$ 0 e iam ao topo).
- `marcas`: botão de fechar do detalhe ganhou `aria-label` e `type="button"`.
- Removido código morto `weekly-price-scan/priceDataService.ts` (endpoint SEFAZ em `http://` e token de exemplo; nada importava).

## Achados "low" do cartographer — lote 2 (2026-12-07)
Já corrigidos antes (reconferidos): meses mais antigos no histórico salarial e no PDF, barras R$ 0 no gráfico de variação geográfica, "1.234,56" virando NaN no editor IBGE, timer do toast em detector-duplicados.
- `relatorios-salario`: tendência com 1º mês = 0 dava "Infinity%/NaN%" (tela e PDF); agora só calcula com base > 0. Mensagem técnica do Supabase não aparece mais ao usuário (vai para o console) nos 3 cartões.
- `cesta-otimizada`: economia por item "-12.50" → "-R$ 12,50" (formatBRL).
- `cesta-basica`: "Aguardando varredura" girava para sempre se a consulta falhasse ou viesse vazia; agora mostra "Carregando…" e depois "Sem coleta registrada".
- Não mexido de propósito: prévia HTML do editor de e-mail (`dangerouslySetInnerHTML`) — os templates não são gravados, o HTML é só o que o próprio admin digita; texto fixo de metodologia em comparacao-ibge ("divergência ~7–15%") é conteúdo, decidir com o usuário.

## Mapa de hosts das redes numa fonte só (2026-12-07)
- `supabase/functions/_shared/storeHosts.ts` exporta `STORE_CATALOGS` (27 redes) e `DISCOVERY_CHAINS` (13). Importado por daily-price-scan, weekly-price-scan, catalog-discovery e price-scan-by-category (estas duas como `STORE_CATALOGS as STORE_HOSTS`; só fazem consulta por id, então o mapa maior não muda o que é varrido). Removido `weekly-price-scan/storeCatalogs.ts` (sem uso).
- Conferido: as 3 cópias completas eram idênticas; as 2 menores eram subconjunto com os mesmos hosts; o arquivo novo bate com o original (27 e 13). `deno check` dá os MESMOS 14 erros antes e depois (tipagem antiga do SupabaseClient, pendência separada).
- Situação das redes no banco: 20 habilitadas, 4 desabilitadas (cencosud, super-muffato-mt/pe, super-nosso-es), 3 ids do mapa não existem na tabela.
