# Registro — Inflação por Rede (backlog `inflation-by-chain`)

Última atualização: 2026-12-06. Proposta e método completos estão no item do backlog (`/admin/backlog`).

## Etapa 1 — tabela de observações (APLICADA em produção em 2026-12-06)

- `supabase/migrations/20261206100000_price_observations.sql`: tabela `price_observations` (fonte, rede, produto, unidade, dia, preço, nº de amostras),
  função `refresh_price_observations()` (idempotente, upsert) e cron `refresh-price-observations` às 19:30 UTC (depois do refresh da cesta 19:10 e do de notas 19:20).
- Fontes: **coleta** (`chain_price_history` + `chain_prices`, mediana do dia em America/Sao_Paulo; chave `prod:<products.id>`, porque os EANs do catálogo
  coletado são sintéticos) e **nfe** (`nfe_product_prices`; preço unitário da nota, o desconto vale só no total; chave `ean:<gtin>` ou `cod:<código da loja>`;
  rede = `nfe_rede_map.chain_id` ou `nfe:<cnpj raiz>`; só notas de usuários master_admin/admin/analyst ativos). Unidade faz parte da chave.
- Carga inicial: 21.816 linhas de coleta (11 redes, 2.617 séries, 31/10 a 06/12) e 712 de notas (4 redes, 522 séries, 08/01 a 01/12).
- LGPD: sem `user_id` nem referência à nota; RLS só admin lê as linhas (loja+dia+produtos pode reconstruir uma compra). O público verá só índices agregados.
- Rollback: `select cron.unschedule('refresh-price-observations'); drop function public.refresh_price_observations(); drop table public.price_observations;`

## Etapa 2 — função `price_index()` (APLICADA em produção em 2026-12-06)

- `supabase/migrations/20261206110000_price_index.sql`: `price_index(p_source, p_chain, p_granularity, p_from, p_to, p_min_comparables)`.
- Método: mediana por série e período; relativo de preço entre períodos consecutivos (mesmo produto + unidade); descarta relativos fora de 0,25x–4x; média
  geométrica aparada (10% de cada ponta); índice encadeado base 100. Passo com menos de `p_min_comparables` (padrão 10) comparáveis NÃO gera número e
  quebra a cadeia (índice NULL dali em diante). Confiança: alta >= 30, média >= mínimo, insuficiente abaixo. Períodos: day, week, fortnight, month, quarter,
  semester, year. Coleta e notas são índices separados (`p_source`), nunca fundidos.
- Validação com 5 casos fictícios de resposta conhecida (rodados em leitura, com `price_observations` substituída por VALUES): +10%/+5% → 110 e 115,5;
  outlier 5x descartado; média aparada ignora ponta extrema; poucos comparáveis → NULL; mesma chave com unidade diferente não compara. Todos corretos.
- Em dados reais (simulação em leitura): coleta Muffato semanal 100 → 103,4 em 5 semanas (54 comparáveis, confiança alta); notas Tauste mensal com
  mínimo 3: 100 → 91,2 de jan a dez (6 a 14 comparáveis, confiança só "média").

## Resultado com as notas de setembro (2026-12-06, depois de importadas)

- Observações recarregadas: 756 linhas de notas. Setembro do Tauste entrou com 28 séries, mas **0 produtos comparáveis** com junho e com outubro.
- `price_index('nfe','chain-tauste','month',…,10)`: com o mínimo padrão de 10 só março (14), abril (10) e junho (14) passam; fevereiro (6) e maio (8)
  quebram a cadeia e o índice fica NULL desde fevereiro. Com mínimo 3: 100 → 98,6 até junho; setembro e outubro "insuficiente"; dezembro sem índice.
- Coleta Muffato mensal: 100 → 100,9 (nov, 127 comparáveis) → 103,7 (dez, 55), confiança alta.
- Nota: a função só pode ser chamada por usuário autenticado (REVOKE de public/anon); a CLI em modo `--read-only` recebe "permission denied",
  então a conferência é feita com a CLI em modo normal (`--yes`), que só lê.

## Conclusão de método (próxima etapa, 2b)

O encadeamento estrito entre períodos VIZINHOS não serve para notas esparsas: descarta o produto que aparece em janeiro e volta em outubro. O método certo
para dados irregulares é o índice de VENDAS REPETIDAS (repeat-sales, Bailey-Muth-Nourse): para cada produto, cada par de observações (t1 < t2) dá
ln(p2/p1) = I(t2) − I(t1); resolve-se por mínimos quadrados robustos (aparando/ponderando pelo intervalo), o que conecta períodos com meses no meio.
Pontos de projeto: usar a mesma série (rede + produto + unidade); descartar relativos fora de 0,25x–4x; ponderar pares curtos mais que longos;
exigir um mínimo de pares por período; erro-padrão por ponto. Implementar como função pura em TypeScript, com testes fictícios de resposta conhecida,
lendo os pares de uma consulta agregada (sem expor linhas de preço). Coleta (série diária densa) pode continuar no encadeamento Jevons.

## Segurança de `price_index()` (3 revisões automáticas, 06/12; todas corrigidas e aplicadas)

- **Achado 1** (migração `20261206120000_price_index_hardening.sql`): a função é SECURITY DEFINER e estava liberada a qualquer autenticado com parâmetros livres;
  com mínimo 1 e granularidade diária reconstruía a variação de preço de um item de uma compra. Agora, para não admin: piso de 10 comparáveis, notas só de mês em
  diante, só redes mapeadas (sem `nfe:<cnpj>`), `n_series` oculto nas notas e `n_comparables` NULL abaixo do piso.
- **Achado 2** (`20261206130000_price_index_hardening2.sql`): janela `p_from`/`p_to` livre ainda permitia fatiar um "mês" até conter uma nota só. Agora, para não admin
  em notas: a janela é alinhada a períodos inteiros e **cada período precisa de observações em >= 3 dias distintos**; sem isso o passo e o índice ficam NULL.
- **Achado 3** (`20261206140000_price_index_hardening3.sql`): o piso de 3 dias era do período inteiro; um produto que só aparece numa compra ainda entrava na
  comparação (o período tinha 3 dias de OUTRAS compras). Agora o piso vale **por série (produto + unidade) em cada período**: só entra no relativo quem tem
  observações em >= 3 dias distintos no período atual e no anterior. Teste desfeito: viewer em notas 0 passos, viewer em coleta 5, admin em notas 6, admin em coleta 5.
- **Sobre a unidade do piso (k):** o ideal seria contar notas/compras distintas por período. `price_observations` não guarda a nota (de propósito, LGPD),
  então o proxy é **dias distintos**, que é um limite inferior de compras (uma nota por loja por dia). Hoje todas as notas vêm de um único usuário, então "usuários
  distintos" não serve de unidade. Se um dia houver várias notas no mesmo dia/loja, o piso fica conservador. Melhoria possível: gravar `n_notas` por linha de observação.
- **Efeito prático:** para não admin, o índice de **notas** só aparece quando cada mês tiver compras em 3+ dias; com o ritmo atual (1 nota por mês) fica vazio
  para o público e só o admin enxerga. A **coleta** (preço público dos sites, dezenas de observações por dia) não tem esse piso e segue disponível.
- **Teste (transação desfeita, como viewer e master_admin):** viewer em notas → 0 passos; viewer em coleta semanal → 5 passos; admin em notas → 6 passos como antes;
  janela estreita de viewer é alinhada ao mês inteiro.

## Etapa 2b — índice de vendas repetidas (FEITA em 2026-12-06)

- `src/lib/inflation/repeatSales.ts` (função PURA) + `tests/repeatSales.test.ts` (11 testes fictícios de resposta conhecida): cada par de observações consecutivas
  do mesmo produto vira `ln(p2/p1) = I(t2) − I(t1)`; resolve por mínimos quadrados ponderados (peso cai com o intervalo, estilo Case-Shiller) com ajuste
  robusto (IRLS, biweight de Tukey, escala MAD). Descarta razões fora de 0,25x–4x; só o componente conectado principal recebe valor; mínimo de pares por período;
  erro-padrão por período. `pairsFromSeries()` monta pares a partir de séries.
- `supabase/migrations/20261206150000_price_series_pairs.sql` (APLICADA): `price_series_pairs(source, chain, granularity, from, to)` devolve só
  (período inicial, período final, ln da razão) por par; **só admin** (viewer recusado, testado em transação desfeita); sem produto, preço, loja ou dia.
- **Resultado em dados reais (notas do Tauste, mensal, 147 pares):** 100 (jan) → 99,97 → 99,32 → 100,07 → 100,70 → 101,82 (jun) → 100,26 (out) → **103,07 (dez)**,
  erro-padrão 1,5 a 2,1 pontos, confiança alta até junho e média em outubro e dezembro. Setembro fica de fora porque nenhum produto dele se repete em outro mês.
  O encadeamento Jevons estrito dava -8,8% no ano (6 a 14 comparáveis por passo): instável e implausível. As vendas repetidas aproveitam produtos que voltam após
  meses (147 pares contra 6-14 por passo).
- Leitura honesta: +3,1% de janeiro a dezembro com erro de ±2 pontos é plausível para alimentos, mas ainda é UMA rede (Tauste), poucas notas e uma cesta que muda;
  não publicar como "inflação do Brasil". Conferir contra o IPCA de alimentação quando houver o ano completo e mais redes.
- Falta ligar à tela (etapa 3): público vê só a coleta (Jevons) e o agregado; as notas (vendas repetidas) ficam para admin enquanto não houver compras suficientes.

## Etapa 3 — tela `/inflacao-por-rede` (NO AR em 2026-12-06, verificada no navegador em produção)

- `src/app/inflacao-por-rede/page.tsx` + funções puras `src/lib/inflation/indexView.ts` (média móvel, variação acumulada, ligação do estimador de vendas
  repetidas às linhas de `price_series_pairs`) com 6 testes (88 no total). Menu: grupo Análise, "Inflação por Rede", role mínimo viewer.
- Controles: rede, fonte (coleta para todos; **notas fiscais só admin**) e janela (7 opções; notas só de mês em diante). Mostra variação acumulada, períodos com
  índice, último índice, gráfico (Jevons azul; média móvel de 7 dias na diária; vendas repetidas verde só admin) e tabela com variação, nº de produtos comparáveis
  e confiança. Rótulo fixo: índice da cesta observada, não a inflação do Brasil.
- A tela só chama `price_index` e `price_series_pairs`; os pisos de privacidade são do SERVIDOR (migrações 20261206120000/130000/140000), não da tela.
- Verificação no navegador (master admin, produção): coleta Muffato semanal +3,37% (6 de 6, índice 103,37 = simulação do banco); notas Tauste mensal 6 de 9
  períodos, 98,56 em junho, setembro/outubro "dados insuficientes" — bate com o banco.
- Dois defeitos achados NO NAVEGADOR e corrigidos: (1) fonte "notas" listava as redes da coleta e não tinha Tauste/Coop (Tauste está desativado na varredura) →
  lista vem de `nfe_rede_map`; (2) corrida entre consultas ao trocar fonte/rede (resposta vazia da rede antiga sobrescrevia a certa; cartões "0 de 0") →
  só a consulta mais recente vale.
- Limites conhecidos: na tabela, um período pode mostrar variação do passo mas índice "—" quando a cadeia de Jevons quebrou antes (dez/2026 do Tauste: -7,27% com
  6 comparáveis, sem índice). É correto (o passo é válido, o índice não tem âncora) mas pode confundir; considerar tooltip. A lista de redes da coleta inclui redes
  sem observações (aparece "dados insuficientes"). Viewer: não testado no navegador (só master admin), mas o servidor recusa nota/dia para não admin (testado por SQL).

## Achados que pedem cuidado

- **Cadeia quebra fácil com notas:** com o mínimo padrão (10), só março (14) e junho (14) passariam no Tauste; fevereiro (6) já quebraria o índice. Notas
  esparsas precisam de mais produtos recorrentes por mês ou de um método de ponte (ex.: janelas deslizantes) para não perder a série.
- **Notas Tauste -8,8% no ano é implausível** com 6 a 14 produtos por passo: compras mensais isoladas misturam promoção e cestas diferentes. Não publicar
  esse número; é exatamente o caso que o mínimo de comparáveis existe para barrar.
- **Coleta +3,4% em 5 semanas** parece alto para alimentos (IPCA alimentação costuma ficar bem abaixo): checar efeito de promoções, produtos que saem/entram e
  o preço do site vs loja antes de publicar; comparar com o IPCA de alimentação do IBGE como referência.
- Cobertura da coleta varia (294 séries na 1ª semana, ~54 nas seguintes): o índice usa só produtos presentes nos dois períodos, então não é afetado, mas
  convém registrar a cobertura em cada ponto.

## Próximas etapas

2b. (FEITA) Índice de vendas repetidas para notas esparsas.
3. (FEITA) Tela por rede. Falta: API pública do índice da coleta e conferência com o IPCA.
4. Conferência com notas reais do ano todo (usuário importando desde janeiro) e contra o IPCA de alimentação.

## Meus Gastos (`/meus-gastos`, 2026-12-06) — decisão A do dono: por usuário logado, CPF nunca gravado

- Migrações aplicadas: `20261206170000_my_spending.sql` (tabela `ncm_category_map`, funções `my_spending_monthly`, `my_spending_by_category`, `my_price_pairs`,
  todas SECURITY INVOKER com filtro `user_id = auth.uid()`) e `20261206180000_spending_category_fallback.sql` (`spending_category(ncm, nome)`: capítulo do NCM e,
  sem NCM, palavras-chave do nome; "Outros" caiu de 17,7% para 10,5%).
- Isolamento testado em transação desfeita: o dono vê o próprio dado; outro usuário (viewer) recebe 0 linhas; admin também só vê o próprio nesta tela.
- Tela: gasto mensal por rede com nº de compras (gráfico empilhado + tabela), cartões (gasto do ano, compras, média por compra, efeito estimado da inflação) e quadro anual por
  categoria com participação, inflação (vendas repetidas por categoria, mínimo 3 pares) e efeito em R$ = gasto × (1 − 100/índice final). Pura em `src/lib/inflation/spendingView.ts`
  (6 testes; 94 no total).
- Limites: PDF não traz NCM (categoria por nome, heurística); gasto por categoria soma itens e pode exceder o pago quando há desconto no total; poucas notas por categoria
  geram "dados insuficientes"; cadeia de produtos depende de repetição entre meses.


## Isolamento por segmento (2026-12-08/09) — farmácia nunca entra no índice

- Migrações `20261208100000` a `150000` (segmentos, casas, classificação, gastos por segmento, isolamento). `price_observations` (fonte `nfe`, reconstruída do zero toda noite) e `cesta_basica_nfe_prices` leem só segmentos compartilháveis (supermercado) e nunca NCM 3003 a 3006.
- Vazamento real encontrado e limpo em 08/09-12-2026: 70 linhas de `price_observations` vindas de 20 notas de farmácia importadas em 08/12 (mais 18 linhas obsoletas) foram removidas pela reconstrução noturna. Guardrail: bloco 12 de `supabase/tests/rls_guardrails.sql` e `supabase/tests/segments_acceptance.sql`.
- Consequência para o índice: só notas de supermercado alimentam o índice por rede; as 50 notas antigas ficam supermercado/`legado` (o relatório de divergência sugere 8 como outros, revisão do dono).
- Próximo: índice de preços de farmácia só com consentimento e anonimização (mensal, mínimo de 5 pessoas distintas).
