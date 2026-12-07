# Farmácias — Etapa 1: Meus Gastos em Farmácia por tipo de produto

Data: 2026-12-07 · Status: **APROVADO pelo dono em 2026-12-07** (com o ajuste de "pessoas da casa")

## Intenção (por quê)
Abrir a fase "farmácias" do PreçoBR repetindo o que existe para supermercados. O dono quer, nesta ordem:
1. **quanto do gasto em farmácia vai para cada tipo de produto** (esta etapa);
2. quanto daria para economizar trocando remédio de marca por genérico (etapa 2, tabela CMED/Anvisa);
3. se o preço pago foi bom comparado ao teto oficial (PMC da CMED) (etapa 3).

Farmácia é **gasto pessoal**: cada usuário vê só as próprias notas. **Decisões do dono (07/12):** (a) administrador **não** lê itens de notas de segmento sensível de outros usuários; (b) contas **separadas** por pessoa, com **soma da casa opcional**; (c) os dados, inclusive de farmácia, **podem** alimentar cálculos de inflação e outras funções do projeto — para dado sensível, só com consentimento do titular e anonimizado (ver LGPD).

**Diretriz de arquitetura (dono, 07/12):** "hoje tudo que compro ou minha família compra tem nota fiscal; eventualmente vão entrar todos os tipos de segmentos de mercado". A infraestrutura deve suportar **N segmentos** (supermercado, farmácia, padaria, posto, restaurante, pet, construção…) sem remendo: segmento novo = **dados** (linhas em tabelas), não código nem migração de esquema. Farmácia é o primeiro segmento novo e serve de prova.

## Objetivos
- Toda nota importada passa a ter um **segmento**, vindo de uma tabela de segmentos extensível (começa com `supermercado`, `farmacia` e `outros`).
- A classificação é automática na importação e pode ser **corrigida pelo usuário** nota a nota.
- Tela de gastos **genérica por segmento** (seletor de segmento): gasto mensal por loja (com nº de compras e dias com compra) e gasto anual por **tipo de produto**. Farmácia é o primeiro segmento novo nela.
- A tela de supermercado e todas as rotinas de supermercado passam a **ignorar** notas de farmácia.

## Não-objetivos (desta etapa)
- Genérico/similar/referência e preço-teto (etapas 2 e 3).
- Inflação por categoria em farmácia (a tela de supermercado tem; aqui fica para depois).
- Varredura (scraping) de sites de farmácia.
- Índice/inflação de farmácia (o **uso** é permitido pelo dono; aqui só fica pronta a infraestrutura de consentimento e anonimização; o índice em si é etapa futura).
- Telas do domicílio (convite, membros, soma da casa): o **esquema** entra nesta etapa; as telas vêm na etapa 1b.

## Anti-objetivos (seria fracasso mesmo funcionando)
- **Dado de saúde vazar**: nota de farmácia revela dado sensível (LGPD art. 5º II e 11). Item de segmento sensível aparecer para outro usuário (inclusive admin e membro da casa sem permissão), num e-mail coletivo, em log/resposta HTTP gravada, ou num agregado **sem** consentimento do titular ou **sem** anonimização.
- Nota de farmácia contaminar números de supermercado (Meus Gastos de supermercado, `price_observations`, cesta por notas, inflação por rede).
- Guardar nome ou CPF do consumidor (já não é guardado; continuar assim).

## Situação atual (levantada no código e no banco em 07/12)
- `nfe_imports`: uma linha por nota; colunas do **emitente** (CNPJ, nome, fantasia, UF, município), valores, `user_id`. **Não há** coluna do destinatário: CPF/nome do consumidor nunca são gravados.
- `nfe_product_prices`: itens (NCM, EAN, nome, qtd, preço, total, desconto), com `user_id` e `nfe_import_id`.
- A importação (`src/app/importar-nfe/page.tsx`) insere pelo navegador: primeiro a nota (`nfe_imports`), depois os itens (`nfe_product_prices`); se os itens falham, apaga a nota.
- `nfe_rede_map(cnpj_root, rede_nome, chain_id)`: raiz do CNPJ → rede (supermercados).
- Meus Gastos: RPCs `my_spending_monthly`, `my_spending_by_category`, `my_price_pairs` (migr. `20261206170000`, `…180000`), SECURITY INVOKER + `user_id = auth.uid()` explícito (admin também só vê o próprio). Categoria por `spending_category(ncm, nome)` = capítulo do NCM (2 dígitos) → `ncm_category_map`; capítulo 30 (medicamentos) **não está mapeado** e cairia em "Outros".
- Hoje: 50 notas, 1 usuário, 0 de farmácia, 0 itens NCM 30.
- `refresh_price_observations()` e `refresh_cesta_nfe_prices()` leem `nfe_product_prices` de todas as notas.

## Abordagens consideradas
- **A. Segmento gravado em cada nota** (ESCOLHIDA pelo dono; ampliada em 07/12 para N segmentos guiados por tabelas): coluna `segmento` em `nfe_imports`, preenchida automaticamente e corrigível; RPCs de gastos filtram por segmento; uma tela nova reaproveita os componentes. Reaproveita quase tudo, classificação auditável e corrigível. Custo: migração + backfill das 50 notas.
- B. Tabelas separadas para farmácia: isolamento total, mas duplica importação, funções e telas (o tipo de cópia que acabamos de remover das varreduras).
- C. Classificar na hora da consulta: sem migração, mas não dá para corrigir uma nota e a regra se espalha por todas as consultas.

## Desenho

### 1. Segmentos (extensível)
- Tabela `market_segments(id text PK, nome text, ordem int, ativo bool, sensivel bool, compartilhavel bool)`. Sementes: `supermercado` (compartilhavel = true: alimenta índice público e cesta), `farmacia` (sensivel = true), `outros` (Outros — nota que nenhuma regra reconheceu).
- **Sensibilidade é dado, não código** [decisão Claude após revisão]: toda proteção de dado de saúde (RLS, exclusão de agregados, e-mails, exportações) é escrita sobre `sensivel = true`, nunca sobre `= 'farmacia'`. Segmento de saúde futuro (ótica, laboratório, clínica) já nasce protegido marcando a flag. Só segmentos com `compartilhavel = true` alimentam dado entre usuários.
- `nfe_imports.segmento text NOT NULL REFERENCES market_segments(id)` (FK, não CHECK fixo) e `segmento_origem text` (`rede`, `nome`, `itens`, `usuario`, `legado`).
- Leitura pública da tabela de segmentos; escrita só admin. Segmento novo = INSERT.

### 2. Regras de classificação (dados, por segmento)
- `nfe_rede_map` ganha `segmento` (FK, default `supermercado`). Redes de qualquer segmento entram aí; `chain_id` só existe para redes com varredura (supermercados). **CNPJs só de fonte oficial**; nada inventado.
- Tabela `segment_name_rules(segmento FK, pattern text, prioridade int)`: regex sobre nome/fantasia do emitente. Sementes de farmácia: `drog|farm|panvel|pague ?menos|pacheco|raia|drogasil|nissei|venancio`; de supermercado: `supermerc|atacad|hipermerc|mercado` etc.
- Tabela `segment_item_rules(segmento FK, ncm_prefix text)`: NCMs típicos de cada segmento (farmácia: 3003, 3004, 3005, 3006, 3304–3307, 9619; supermercado: capítulos de alimentos já mapeados).
- Ordem de decisão (função única `classify_nfe_segment(import_id)`, sem nome de segmento escrito no código):
  0. regra pessoal do usuário para aquela loja (`user_store_segments`, ver abaixo) (origem `usuario`);
  1. raiz do CNPJ em `nfe_rede_map` → segmento da rede (origem `rede`);
  2. primeira `segment_name_rules` que casar, por prioridade (origem `nome`);
  3. com os itens gravados: segmento cujo conjunto de NCMs **marcados como decisivos** soma a maior fração do valor dos itens, se ≥ 50% (origem `itens`). `segment_item_rules` ganha `decisivo bool`: para farmácia só 3003–3006 são decisivos; higiene, cosmético e fralda (3304–3307, 9619) **não** decidem segmento, porque também são compra comum de supermercado [decisão do construtor/Claude após revisão];
  4. senão `outros`.
  Regras 1–2 podem rodar no trigger BEFORE INSERT de `nfe_imports`; a regra 3 roda após os itens (RPC chamada pela importação ou trigger de instrução; escolha do construtor). Classificação automática **nunca** sobrescreve origem `usuario`.
- **Correção pelo usuário**: RPC `set_my_nfe_segment(p_import_id uuid, p_segmento text)`, SECURITY INVOKER, só a própria nota (`user_id = auth.uid()`), grava origem `usuario`. Também grava/atualiza `user_store_segments(user_id, cnpj_root, segmento)` (RLS: só o dono), para as próximas notas da mesma loja virem certas (regra 0) [decisão Claude]. Pode mover em qualquer direção.
- **Backfill**: rodar a classificação nas notas existentes, mas como todas as 50 atuais são de supermercado e já alimentam índices, marcá-las `supermercado` com origem `legado` e só **relatar** divergências da classificação automática (sem mudar), para o dono revisar.

### 3. Categorias por segmento (uma tabela só)
- Tabela `segment_category_map(segmento FK, ncm_prefix text, category text, PK(segmento, ncm_prefix))`, com prefixo de **tamanho variável** (2 a 8 dígitos); vence o prefixo mais longo que casar.
- Migrar o `ncm_category_map` atual (capítulos de 2 dígitos) para `segmento = 'supermercado'` (manter a tabela antiga ou uma view de compatibilidade até as funções antigas saírem).
- Sementes de farmácia (4 dígitos): Medicamentos 3003, 3004 · Curativos e primeiros socorros 3005, 3006 · Higiene pessoal 3305, 3306, 3307, 3401 · Dermocosméticos e beleza 3304 · Fraldas e absorventes 9619, 4818 · Suplementos e nutrição 2106, 1901, 2202 · Aparelhos e acessórios 9018, 9019, 9021, 9025, 4015 · fallback "Outros".
- Função única `segment_category(p_segmento, p_ncm, p_nome)` substitui `spending_category` (que vira atalho para `segmento = 'supermercado'`).
- Notas de segmento `outros`: categoria pelo capítulo do NCM (tabela de capítulos genérica), para mostrar algo útil antes de o segmento existir.

### 4. Gastos (RPCs) e tela
- `my_spending_monthly`, `my_spending_by_category`, `my_price_pairs` ganham `p_segmento text DEFAULT 'supermercado'` (tela atual continua funcionando) e usam `segment_category`. Nova `my_segments(p_year)` devolve os segmentos com notas do usuário no ano (para o seletor).
- Mesmas garantias de hoje: SECURITY INVOKER, `user_id = auth.uid()` explícito, REVOKE de `anon`.
- Tela: **Meus Gastos** genérica com seletor de segmento (só os que o usuário tem), mesmos blocos: mensal por loja, anual por tipo de produto, inflação por categoria só onde houver pares suficientes. A rota atual `/meus-gastos` passa a ser essa tela (segmento por query string, padrão supermercado); o menu ganha atalho "Farmácia" quando houver notas. Reaproveitar `spendingView.ts`.
- Importação: mostrar o segmento detectado de cada nota com opção de trocar; listar notas em `outros` para o usuário classificar.
- E2E: se a rota não mudar, nada a incluir; se surgir rota nova, incluir em `e2e/routes.ts`.

### 5. Isolamento do supermercado e dados compartilhados
- `refresh_price_observations()`, `refresh_cesta_nfe_prices()` e quaisquer outras leituras de `nfe_product_prices` para índices/cesta passam a juntar com `nfe_imports` e exigir `segmento = 'supermercado'`.
- Conferir com `grep` todas as leituras de `nfe_product_prices`/`nfe_imports` em migrações, funções e `src/`.
- Dado compartilhado (índices, cesta, inflação por rede) lê notas de segmento `compartilhavel = true`. Item de segmento sensível **ou** com NCM de medicamento/curativo (3003–3006, mesmo em nota de supermercado) só entra se o titular deu consentimento (`user_consents`) e pela via anonimizada (ver LGPD) [decisão Claude, ajustada à decisão (c) do dono].
- **Correção de segmento não deixa resíduo**: hoje `refresh_price_observations()` e `refresh_cesta_nfe_prices()` só fazem upsert. Passam a reconciliar a parte `nfe`: apagar linhas cuja nota de origem deixou de ser `supermercado` (ou recalcular a fonte `nfe` inteira). Basta na próxima execução noturna; a correção não precisa disparar reconstrução imediata [decisão Claude].

### 6. Domicílio e pessoas da casa — esquema nesta etapa, telas na 1b
Decisão do dono: contas separadas, soma da casa opcional, e **qualquer pessoa da família pode importar as notas de todos**.
- `households(id, nome, created_by)`.
- `household_people(id, household_id, user_id NULL, apelido, menor bool, responsavel_person_id NULL)`: pessoa da casa **com ou sem conta** (filhos, pais idosos). `user_id` liga à conta quando existir; uma conta em no máximo um domicílio. Apelido, não nome civil; nada de CPF.
- Membros com conta entram por convite aceito pelo próprio convidado.
- `nfe_imports` ganha `person_id` (de quem é a compra; FK `household_people`) além do `user_id` atual, que passa a significar **quem importou**. Padrão: a pessoa de quem importa. Sem domicílio, `person_id` fica nulo e vale `user_id` (compatível com as 50 notas atuais).
- **Quem vê uma nota**: quem importou + a dona da compra (se tiver conta). Pessoa com conta controla as próprias notas (corrigir segmento, apagar, consentimento), mesmo as importadas por outra pessoa. Pessoa sem conta: administrada pelo responsável da casa.
- `household_share(person_id, segmento, compartilha bool)`: cada pessoa (ou o responsável, para quem não tem conta) escolhe por segmento o que entra na **soma da casa**. Segmento sensível começa desligado; não sensível ligado.
- RPCs de gastos ganham `p_scope` (`eu` | `casa`) e opcional `p_person_id`; `casa` soma só o compartilhado e não revela de qual pessoa veio um item sensível.
- RLS: as policies "own" de `nfe_imports`/`nfe_product_prices` passam a aceitar importador **ou** dona da compra; membro da casa não faz SELECT direto em nota alheia.

### 7. Consentimento para uso agregado
- `user_consents(person_id, concedido_por_user_id, finalidade, segmento, concedido_em, revogado_em, versao_texto)` (por **pessoa**); finalidade inicial `indices_precos`. Para segmento **sensível**: consentimento **específico e destacado** (LGPD art. 11, I), desligado por padrão, revogável a qualquer momento, com texto versionado. Para segmentos não sensíveis vale a regra atual do projeto.
- **Quem pode consentir**: a própria pessoa com conta; para **menor**, o responsável (LGPD art. 14); **adulto sem conta não tem quem consinta** → as notas sensíveis dele nunca entram em cálculo compartilhado, só na tela da casa.
- Revogação: notas do titular deixam de alimentar cálculos a partir da próxima execução; dados já anonimizados e agregados não são reidentificáveis e não precisam ser apagados (art. 12), mas as observações intermediárias da fonte sensível são recalculadas sem ele.

## LGPD
- Base legal: execução do serviço pedido pelo titular (ele mesmo importa as próprias notas para ver os próprios gastos). Finalidade única: mostrar o gasto ao próprio usuário.
- Minimização: nada de CPF/nome do consumidor (já não existe coluna). Itens de farmácia só ficam ligados ao `user_id`.
- **Admin bloqueado** (decisão do dono): as policies `admins_view_all_nfe_imports` / `admins_view_all_nfe_product_prices` (`20261202190000_tighten_read_policies.sql`) passam a excluir notas de segmento `sensivel`; o admin ainda vê o cabeçalho da nota (loja, data, valor) para suporte, mas não os itens. Itens precisam do segmento para a policy: copiar `segmento` em `nfe_product_prices` (mantido por trigger) ou fazer join — escolha do construtor. Novos casos em `supabase/tests/rls_guardrails.sql` (admin não lê item sensível; dono lê; membro da casa não lê direto).
- **Uso em cálculos (dado sensível)**: base legal = consentimento específico (art. 11, I). Via anonimizada: observações sem `user_id`, granularidade **mensal**, publicação só com **mínimo de 5 titulares distintos** por produto/loja/mês (limiar ajustável por dado), e só índices/agregados saem para telas públicas. Sem consentimento, a nota sensível só serve ao próprio titular (e à soma da casa, se ele ligar).
- Nenhum dado de farmácia em e-mail coletivo, índice público, API v1, export agendado ou resposta HTTP gravada.
- Testes só com dados fictícios.

## Restrições
- Mesmo stack: Next.js 15 + Supabase (migrações SQL em `supabase/migrations`, RLS), testes `node --test` e E2E Playwright somente leitura.
- Repo público: nada de dado real em fixtures ou commits.

## Deixado ao construtor
- Trigger de instrução vs. RPC para a regra 3 da classificação.
- Como generalizar a página de Meus Gastos (query string vs. segmento de rota) mantendo o link atual.
- Palavras-chave para item sem NCM.
- Lista de padrões de nome de supermercado para a regra 2.

## Etapas seguintes (fora deste documento)
- Etapa 2: tabela CMED (tipo do produto por EAN) → "gasto com marca que tem genérico".
- Etapa 3: PMC da CMED → preço pago vs. teto.
