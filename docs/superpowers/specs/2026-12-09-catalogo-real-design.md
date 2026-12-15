# Catálogo real nas telas — ponte catalog_* → products/chain_prices

Data: 2026-12-09 · Status: aprovado pelo dono (14/12)

## Intenção (por quê)
O dono vende "serviços com informação e qualidade". Hoje as telas de usuário e de análise leem o catálogo antigo (`products`/`chain_prices`): 530 produtos cadastrados em set–out/2026, com código de barras (EAN) inventado em boa parte, coletados por nome; só 141 tiveram preço nesta semana e 388 estão parados há mais de 14 dias. O catálogo real (`catalog_items`/`catalog_prices`), descoberto nas lojas com EAN verdadeiro, tem 1.719 itens ativos (todos em ≥3 redes) e 5.109 preços, mas não aparece nas telas. Decisão do dono (09/12): migrar as telas para o catálogo real, pelo caminho **A (ponte)**.

**O produto principal é a inflação** (dono, 09/12): "como medir, como mostrar, o que mostrar nas mais diversas dimensões, cobrindo tudo aquilo que temos nas telas, um mapa do país sem vícios, honesto e transparente ao público". Portanto a migração tem de preservar e melhorar a medida da inflação, não só trocar os produtos.

## Objetivos
- Toda tela e função que hoje lê `products`/`chain_prices`/`chain_price_history` passa a mostrar os itens e preços do catálogo real, sem reescrever as 34 telas, as 22 funções e as 18 tabelas que apontam para `products`.
- Os 200 produtos antigos que casam com um item real pelo EAN são **fundidos** com ele (mesmo `products.id`), preservando o histórico desde 31/10/2026 e os vínculos (alertas, lista de observação, cesta pessoal, previsões).
- Os outros 330 produtos antigos viram **arquivados**: somem das telas e dos cálculos novos; o histórico fica guardado.
- A coleta antiga por nome sobre os 530 deixa de gravar preço de produto.
- O painel volta a contar "Novos produtos" de verdade (itens reais descobertos na semana).

## Não-objetivos
- Reescrever telas para ler `catalog_*` direto (caminho B/C; fica para depois, tela a tela, se a ponte pesar).
- Mudar a descoberta (`catalog-discovery`) ou a coleta do catálogo (`price-scan-by-category`).
- Novas funcionalidades de tela.

## Anti-objetivos
- Tela mostrando produto arquivado ou preço parado como se fosse atual.
- Quebrar a série de inflação já publicada (semanal/mensal) ou a cesta básica.
- Perder vínculos de usuário (alerta, lista de observação, cesta pessoal) dos 200 produtos fundidos.
- Ponte parada sem ninguém perceber.

## Situação atual (levantada em 09/12)
- `products(id, name, brand, category, subcategory, ean, unit, product_status, discovered_at, avg_price, weekly_change, monthly_change, yearly_change, min_price, max_price, cheapest_chain, most_expensive_chain, price_spread, last_updated, scan_count, created_at)` — 530 linhas; agregados calculados por `refresh_product_changes` (cron 19:20 UTC).
- `chain_prices(id, product_id, chain_id, price, in_stock, price_change, url, scanned_at, created_at, store_item_key, matched_name, ean)` — sem chave única, mas 0 duplicatas (product_id, chain_id). Trigger `trg_chain_prices_history` grava `chain_price_history` (24.610 linhas, desde 31/10), que alimenta inflação (`_inflation_window`, `refresh_inflation_metrics`), `refresh_product_changes`, `refresh_cesta_basica_prices`, `refresh_price_observations`.
- Escritores de `chain_prices`: `daily-price-scan` (01:00–05:45 UTC) e `weekly-price-scan` (checagem horária) — coleta por nome sobre os 530.
- `catalog_items(id, ean, brand, name, size_value, size_unit, category_group, ibge_item_code, legacy_product_id, active, first_seen_at, last_seen_at, source_chain_count)` — 1.719 ativos; `category_group` só tem 4 valores (mercearia, laticinios_frios, limpeza, bebidas). `legacy_product_id` existe e está vazio.
- `catalog_prices(PK catalog_item_id, chain_id; price, in_stock, price_change, url, store_item_key, sales_host, scanned_at)` — escrito por `price-scan-by-category` (12:30–17:15 UTC); trigger grava `catalog_price_history` (33.546 linhas, desde 02/12).
- Ligação por EAN: 200 itens reais casam com produtos antigos; 11.891 linhas de `chain_price_history` ligáveis. 82 produtos antigos têm mais de um EAN no histórico.
- 18 tabelas com FK para `products` (anomaly_detections, chain_prices, chain_price_history, crowdsourced_prices, custom_basket_items, demand_forecasts, price_alerts, price_forecasts, price_thresholds, threshold_alerts, watchlist (via FK?), wholesale_prices, product_ean_map, product_ean_conflicts, cross_price_correlations, demand_seasonality, catalog_items).

## Inflação como produto: medida, continuidade e transparência
Cobertura real em 09/12 (redes habilitadas → preços do catálogo real): 8 redes nacionais sem estado definido (2.122 preços, loja online, região do preço desconhecida); SC 2 redes (1.235); DF 1 (554); RS 1 (655); RJ 1 (356); BA 1 (187); GO, MS e PR com redes habilitadas e **0** preços reais; os outros 21 estados sem nada.

Requisitos que valem para todas as telas de inflação (painel, inflação diária, por rede, por categoria, variação geográfica, analytics regional, tendências públicas, comparação IBGE, API):
1. **Método único e publicado.** O índice compara o mesmo item, na mesma rede, entre dois períodos (pares casados), média geométrica aparada e encadeada (o que `price_index` e `_inflation_window` já fazem). Mudança de amostra (530 antigos → 1.719 reais) não cria salto, porque só entram pares do mesmo item; mas a quebra de amostra é **marcada** nos gráficos e na metodologia a partir da data de início da ponte.
2. **Cobertura sempre visível.** Todo número de inflação mostra junto: nº de pares, nº de redes, período real coberto e data da última coleta. Abaixo de um mínimo (o mesmo das telas atuais: 10 pares por categoria/rede/região) a tela mostra "dados insuficientes", nunca um número.
3. **Mapa sem vícios.** Estado só aparece colorido se tiver preço real próprio; estado sem dado aparece como "sem cobertura", sem interpolação nem média nacional emprestada. Redes nacionais de loja online entram no índice nacional, mas **não** no mapa por estado enquanto a região do preço não for conhecida (ver pergunta ao dono). O mapa mostra, por estado, quantas redes e preços sustentam cada número.
4. **Nada de semente ou valor fixo** em qualquer série publicada (vale também para F1–F3 do relatório de verificação).
5. **Página pública de metodologia** (em /tendencias-publicas e na API): fonte, método, amostra, cobertura, datas de quebra de série e o que o índice não é (não é o IPCA; sem pesos de consumo, se for essa a decisão).

## Abordagens consideradas
- **A. Ponte (ESCOLHIDA pelo dono):** rotina diária espelha o catálogo real em `products`/`chain_prices`; tudo que já lê essas tabelas passa a ver dado real. Rápida; custo: dados em dois lugares e a ponte vira peça crítica (monitorada).
- B. Reescrever ~70 peças para ler `catalog_*`: fonte única, mas semanas de trabalho com risco alto de quebrar o que é vendável.
- C. Ponte agora + reescrita gradual: porta aberta para depois.

## Desenho

### 1. Vínculo 1:1 item real ↔ produto
- `catalog_items.legacy_product_id` passa a ser **obrigatório para itens ativos** e único: cada item real ativo tem exatamente um `products.id`.
- **Fusão (uma vez, migração):** para cada item real cujo EAN casa com produto antigo, gravar `legacy_product_id` = esse produto. Quando um EAN casa com mais de um produto antigo ou um produto antigo com mais de um item real, escolher pelo maior número de linhas de histórico com aquele EAN e registrar o resto num relatório (sem fundir à força).
- **Novos:** item real ativo sem vínculo ganha um `products` novo (id gerado) e o vínculo.
- Dados do produto vêm do item real a cada execução: `name`, `brand`, `ean` (real), `unit` (de `size_value`+`size_unit`, ex.: "1 kg", "900 ml"), `category` (ver §3), `discovered_at` = `first_seen_at`, `product_status` = 'ativo'.

### 2. Rotina da ponte `bridge_catalog_to_products()` (SECURITY DEFINER, cron 17:45 UTC)
Roda depois da coleta do catálogo (termina 17:15) e antes de anomalias (18:30) e dos refresh noturnos (18:50–19:30).
1. Cria/atualiza os `products` dos itens ativos (§1).
2. Para cada `catalog_prices` de item ativo, faz upsert em `chain_prices` por (product_id, chain_id) com `price`, `in_stock`, `price_change`, `url`, `store_item_key`, `ean`, `matched_name` = nome do item, `scanned_at` = o da coleta do catálogo. Só grava quando `scanned_at` é mais novo que o já gravado (idempotente). O trigger existente grava o histórico; nenhuma linha de histórico é escrita à mão.
3. Itens que deixaram de ser ativos: o produto vira 'arquivado' (§4).
4. Registra execução em `cron_job_log` (itens, preços copiados, novos, arquivados) para o monitoramento (§6).
- Chave única nova em `chain_prices (product_id, chain_id)` (hoje 0 duplicatas) para o upsert.

### 3. Categoria
`category_group` (4 valores) é grosso demais para as telas (marcas, inflação por categoria, alertas por categoria). **Decisão do Claude (a confirmar pelo dono):** classificar o item real na categoria fina do vocabulário antigo (ex.: "Grãos e Cereais", "Laticínios", "Café e Chá") por regras de palavra-chave no nome guardadas numa tabela (`catalog_category_rules(pattern, category, prioridade)`, editável pelo admin, mesmo padrão das regras de segmento), semeadas a partir dos 200 pares fundidos; sem regra, usa um rótulo legível do `category_group` ("Mercearia", "Laticínios e Frios", "Limpeza", "Bebidas").

### 4. Produtos arquivados
- Os 330 produtos antigos sem item real (e qualquer produto cujo item deixar de ser ativo) ficam `product_status = 'arquivado'`; suas linhas em `chain_prices` são apagadas (o preço "atual" deixa de existir); `chain_price_history` fica.
- **Esconder sem tocar as telas:** política de leitura em `products` para `anon`/`authenticated` passa a mostrar só `product_status <> 'arquivado'` (admin continua vendo tudo por política própria). As funções SECURITY DEFINER que agregam histórico (inflação) usam janelas recentes, então arquivados saem naturalmente; conferir caso a caso.
- Vínculos de usuário (alerta, lista de observação, cesta pessoal) que apontam para arquivados: continuam gravados; a tela mostra "produto descontinuado" onde o produto não vier (o builder verifica as telas que fazem join).

### 5. Coleta antiga
- `daily-price-scan` e `weekly-price-scan` deixam de gravar `chain_prices` de produtos (a parte da cesta básica e o status das redes, se existirem nelas, ficam — o builder verifica). Se a função só fizer a coleta por nome, o cron dela é desligado.
- `refresh_cesta_basica_prices`, `refresh_product_changes`, `refresh_price_observations` e a inflação continuam lendo `chain_prices`/`chain_price_history` sem mudança; o builder confere que os nomes reais ainda casam com as regras da cesta.

### 6. Monitoramento
- Guardrail/consulta: ponte sem execução nas últimas 30 h ou com 0 preços copiados → aparece em `/admin/backlog` (avisos) e no e-mail de falha de coleta.
- Painel: "Novos produtos" passa a contar `products.discovered_at` da semana (agora alimentado pela ponte); "Média Nacional" (F10) é trocada pelo custo médio da cesta básica entre redes com cobertura suficiente — **decisão do Claude**, mesma regra de cobertura da página da cesta.

### 7. Migração inicial e reversão
- Migração: chave única, tabela de regras de categoria + sementes, função da ponte, fusão por EAN, arquivamento, política de leitura, cron. Primeira execução manual com relatório de contagens antes/depois.
- Reversão: desligar o cron, voltar a política de leitura, reativar a coleta antiga; produtos criados pela ponte ficam (inofensivos).

## Decisões do dono (09/12 e 14/12, aprovadas)
- **Cesta básica:** a coleta antiga por nome continua ligada SÓ para os produtos da cesta (o catálogo real não tem feijão carioca, leite integral, café, manteiga). Os demais 330 produtos antigos são arquivados.
- **Método:** robusto (mediana/aparada, pares do mesmo item na mesma rede); os números já publicados serão refeitos e a quebra de série marcada.
- **Índice em três camadas:** por rede; por estado (só redes regionais do estado); nacional (peso igual por rede, depois peso por categoria pelo gasto das famílias, POF/IBGE).
- **Alcance das redes:** `supermarket_chains.reach` (national/regional), `reach_states`, `reach_confirmed` (migração 20261214100000). Nacionais: Assaí, Atacadão, Carrefour, GPA. Regionais propostos (a confirmar pelo dono): Muffato PR/SP, Oba SP/DF/GO, Savegnago SP, Tenda SP.
- Aprovado em 14/12: executar a implementação (plano em docs/superpowers/plans/2026-12-14-catalogo-real-ponte.md).

## Decisões do construtor/Claude após a revisão (09/12)
- **Status:** usar o enum existente `product_status` (`tracked`, `flagged`, `new`, `archived`): produto vindo da ponte = `tracked`; arquivado = `archived`; os 5 `flagged` ficam como estão. Onde o texto acima diz 'ativo'/'arquivado', ler `tracked`/`archived`.
- **Funções SECURITY DEFINER que leem `products`** (`get_supplier_panel_products`, `api_gate`, `refresh_product_changes`, `refresh_price_observations`, `refresh_scan_derived_data`, `merge_products`, e as do painel de fornecedores e da API v1): filtro explícito `product_status <> 'archived'` em cada uma; não confiar em "janela recente".
- **Quem vê arquivados:** só admin/master_admin (analista e fornecedor também deixam de ver).
- **Saúde das redes:** a ponte atualiza `supermarket_chains.last_scan/scan_status/coverage_rate` a partir da frescura de `catalog_prices`, e registra a execução em `scan_runs`/`scan_chain_results` no mesmo formato das coletas antigas, para que as telas de operação e o e-mail de falha continuem certos.
- **Coleta antiga:** NÃO é desligada por inteiro (ver pergunta 1 ao dono sobre a cesta). Os alertas de limiar (`threshold_alerts`) gravados pela `weekly-price-scan` continuam funcionando.

## Testes
- `supabase/tests/catalog_bridge_acceptance.sql` (BEGIN…ROLLBACK, dados fictícios): fusão por EAN preserva id e vínculos; item novo cria produto; reexecução não duplica; preço mais antigo não sobrescreve mais novo; item inativo arquiva e some para viewer; admin ainda vê arquivado; histórico gravado pelo trigger.
- Conferência em produção (contagens): produtos ativos ≈ 1.719; preços atuais ≈ 5.109; arquivados 330; inflação semanal/mensal antes × depois explicada.
- E2E existentes continuam verdes; a contagem de produtos no painel muda (esperado).

## Restrições
- Mesmo stack e padrões das etapas anteriores (migrações com ACCEPTANCE/ROLLBACK, aplicadas em produção com autorização do dono, testes fictícios, repo público).
- Sem dado pessoal envolvido (catálogo de produtos e preços de loja).

## Deixado ao construtor
- Regras de palavra-chave da categoria além das sementes.
- Detalhe de quais partes de `daily-price-scan`/`weekly-price-scan` ainda são necessárias.
- Formato exato do registro da execução da ponte.
