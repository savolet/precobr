# Segmentos de mercado + Farmácia (Etapa 1) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda nota fiscal ganha um segmento de mercado (tabela extensível), classificado automaticamente e corrigível, com categorias por segmento, Meus Gastos genérico por segmento, isolamento dos agregados, bloqueio do admin em segmento sensível e o esquema de domicílio/pessoas/consentimento.

**Architecture:** Tudo que varia por segmento vive em tabelas (`market_segments`, regras, categorias); nenhum nome de segmento no código fora das sementes. Proteção de saúde escrita sobre `market_segments.sensivel`. RPCs SECURITY INVOKER com filtro explícito de visibilidade (`nfe_is_mine`). Front reaproveita a tela Meus Gastos com `?segmento=`.

**Tech Stack:** Supabase Postgres (migrações SQL, RLS, pg_cron), Next.js 15 / React 19 / TypeScript, `node --test`, Playwright (E2E somente leitura).

**Spec:** `docs/superpowers/specs/2026-12-07-farmacia-gastos-design.md` (APROVADA 2026-12-07)

## Global Constraints
- Migrações em `supabase/migrations/2026120[8-9]HHMMSS_<nome>.sql`, timestamps únicos, cabeçalho com `-- ACCEPTANCE:` e `-- ROLLBACK:` (padrão do projeto). Aplicar com `supabase db query --remote --yes -f <arquivo>` (dono autorizou aplicar migrações sem pedir).
- Testes de banco: `supabase/tests/segments_acceptance.sql`, um só arquivo, `BEGIN; … ROLLBACK;`, dados **fictícios** (prefixo `TEST`), asserções com `pg_temp.assert(ok, n, msg)` como em `supabase/tests/inflation_kpis_acceptance.sql`; usuário simulado com `set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true)` + `SET LOCAL ROLE authenticated`. Rodar: `supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql` — sucesso = sem erro; falha = `FAIL n: ...`.
- Funções de usuário: `SECURITY INVOKER`, `SET search_path = public`, filtro explícito de visibilidade, `REVOKE ALL … FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated`.
- **Nunca** escrever `= 'farmacia'` em regra de proteção; usar `market_segments.sensivel` / `.compartilhavel`.
- LGPD: nada de CPF/nome civil; pessoa da casa tem só `apelido`. CNPJ de rede só de fonte oficial (nenhum inventado nas sementes; `nfe_rede_map` de farmácia começa vazio).
- Preservar quebras de linha dos arquivos (edições com `newline=''` ou Edit); `npx prettier --write` só nos `.ts/.tsx` tocados.
- Antes de cada commit de front: `npx tsc --noEmit`, `npx next lint`, `npm test`, `npx next build` verdes.

## Review Focus
1. Nota sem itens com NCM (ou NCM vazio) → classificação cai em `outros` (ou fica no segmento das regras 0–2), nunca erro. Teste: T3 caso "sem NCM".
2. Correção do usuário não é desfeita: depois de `set_my_nfe_segment`, rodar `classify_nfe_segment` de novo mantém origem `usuario`. Teste: T3.
3. Admin que também é importador continua vendo os **próprios** itens sensíveis; só os de terceiros somem. Teste: T6.
4. `person_id` apontando para pessoa de outro domicílio é rejeitado (INSERT e UPDATE). Teste: T2.
5. Ano só com notas de farmácia: Meus Gastos de supermercado mostra estado vazio (sem erro) e o seletor lista só os segmentos com notas. Teste: T5 (`my_segments`) + T8 (unit do helper).

---

### Task 1: Esquema de segmentos, regras e backfill legado

**Files:**
- Create: `supabase/migrations/20261208100000_market_segments.sql`
- Create: `supabase/tests/segments_acceptance.sql` (seção T1)

**Interfaces:**
- Produces:
  - `market_segments(id text PK, nome text NOT NULL, ordem int NOT NULL DEFAULT 100, ativo bool NOT NULL DEFAULT true, sensivel bool NOT NULL DEFAULT false, compartilhavel bool NOT NULL DEFAULT false)`; sementes `('supermercado','Supermercado',10,true,false,true)`, `('farmacia','Farmácia',20,true,true,false)`, `('outros','Outros',999,true,false,false)`. RLS: SELECT público; escrita `has_min_role('admin')`.
  - `nfe_imports.segmento text NOT NULL DEFAULT 'supermercado' REFERENCES market_segments(id)`, `nfe_imports.segmento_origem text NOT NULL DEFAULT 'legado' CHECK (segmento_origem IN ('rede','nome','itens','usuario','legado','padrao'))`.
  - `nfe_rede_map.segmento text NOT NULL DEFAULT 'supermercado' REFERENCES market_segments(id)`.
  - `segment_name_rules(id bigserial PK, segmento text FK, pattern text NOT NULL, prioridade int NOT NULL DEFAULT 100)`; sementes farmácia `drog|farm|panvel|pague ?menos|pacheco|raia|drogasil|nissei|venancio` (prioridade 10); supermercado `supermerc|hipermerc|atacad|mercad|hortifruti|sacolao|emporio` (prioridade 20).
  - `segment_item_rules(segmento text FK, ncm_prefix text CHECK (ncm_prefix ~ '^[0-9]{2,8}$'), decisivo bool NOT NULL DEFAULT false, PK(segmento, ncm_prefix))`; farmácia decisivos `3003,3004,3005,3006`; farmácia não decisivos `3304,3305,3306,3307,9619`; supermercado decisivos = capítulos de alimento/bebida de `ncm_category_map` (`02,03,04,07,08,09,10,11,15,16,17,18,19,20,21,22`).
  - RLS das 2 tabelas de regras: SELECT público, escrita admin.
  - Backfill: notas existentes ficam `supermercado` / `legado` (é o DEFAULT).

- [ ] **Step 1: Write the failing test** — seção T1 em `segments_acceptance.sql`: `1.1` as 3 sementes existem com as flags acima; `1.2` toda linha de `nfe_imports` tem `segmento='supermercado'` e `segmento_origem='legado'` (count de divergentes = 0); `1.3` `INSERT` em `nfe_imports` com `segmento='inexistente'` falha (capturar com `BEGIN … EXCEPTION WHEN foreign_key_violation`); `1.4` como `authenticated` não-admin, `INSERT` em `market_segments` falha por RLS.
- [ ] **Step 2: Run test to verify it fails** — Run: `supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql`. Expected: erro `relation "public.market_segments" does not exist`.
- [ ] **Step 3: Write the migration** with the objects above (idempotente: `IF NOT EXISTS`, `ON CONFLICT DO NOTHING`). ROLLBACK no cabeçalho: `drop table segment_item_rules, segment_name_rules; alter table nfe_rede_map drop column segmento; alter table nfe_imports drop column segmento, drop column segmento_origem; drop table market_segments;`.
- [ ] **Step 4: Apply** — Run: `supabase db query --remote --yes -f supabase/migrations/20261208100000_market_segments.sql`. Expected: sem erro.
- [ ] **Step 5: Run test to verify it passes** — mesmo comando do Step 2. Expected: sem erro.
- [ ] **Step 6: Commit** — `git add supabase/migrations/20261208100000_market_segments.sql supabase/tests/segments_acceptance.sql && git commit -m "feat(db): segmentos de mercado extensíveis e regras de classificação (T1)"`

### Task 2: Domicílio, pessoas, consentimento e visibilidade da nota

**Files:**
- Create: `supabase/migrations/20261208110000_households_people.sql`
- Modify: `supabase/tests/segments_acceptance.sql` (seção T2)

**Interfaces:**
- Consumes: `market_segments` (T1).
- Produces:
  - `households(id uuid PK default gen_random_uuid(), nome text NOT NULL, created_by uuid NOT NULL REFERENCES auth.users, created_at timestamptz default now())`.
  - `household_people(id uuid PK, household_id uuid NOT NULL FK ON DELETE CASCADE, user_id uuid NULL UNIQUE REFERENCES auth.users, apelido text NOT NULL, menor bool NOT NULL DEFAULT false, responsavel_person_id uuid NULL REFERENCES household_people(id), status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('convidado','ativo')))`.
  - `household_share(person_id uuid FK ON DELETE CASCADE, segmento text FK, compartilha bool NOT NULL, PK(person_id, segmento))`. Default lógico (sem linha): `NOT market_segments.sensivel`.
  - `user_consents(id bigserial PK, person_id uuid NOT NULL FK, concedido_por_user_id uuid NOT NULL REFERENCES auth.users, finalidade text NOT NULL CHECK (finalidade IN ('indices_precos')), segmento text NOT NULL FK, versao_texto text NOT NULL, concedido_em timestamptz NOT NULL default now(), revogado_em timestamptz NULL)`.
  - `nfe_imports.person_id uuid NULL REFERENCES household_people(id) ON DELETE SET NULL`.
  - `public.my_household_id() RETURNS uuid` (STABLE, SECURITY DEFINER, search_path fixo): domicílio da pessoa com `user_id = auth.uid()`, ou NULL.
  - `public.nfe_is_mine(p_user_id uuid, p_person_id uuid) RETURNS boolean` (STABLE, SECURITY DEFINER): `p_user_id = auth.uid() OR EXISTS (household_people hp WHERE hp.id = p_person_id AND hp.user_id = auth.uid())`.
  - Trigger `nfe_imports_person_guard` BEFORE INSERT OR UPDATE OF person_id: se `person_id` não nulo, exige pessoa do mesmo domicílio de quem importou (`NEW.user_id`); senão `RAISE EXCEPTION 'person_id fora do domicílio'`.
  - Policies: `users_manage_own_nfe_imports` e `users_manage_own_nfe_product_prices` passam a `USING (public.nfe_is_mine(user_id, person_id))` (itens: via `EXISTS` na nota pai) e `WITH CHECK (user_id = auth.uid() OR public.nfe_is_mine(...))`. RLS das tabelas novas: pessoa vê o próprio domicílio (`household_id = my_household_id()`); escreve quem criou o domicílio ou o próprio registro; `user_consents` só lê/escreve quem é a pessoa (`user_id = auth.uid()`) ou o responsável do menor.
- [ ] **Step 1: Write the failing test** — seção T2 com 2 usuários fictícios A e B (inserir em `auth.users` como no teste de inflação) e uma pessoa sem conta "TEST Filho" (menor, responsável A): `2.1` A cria domicílio e pessoas; B (outro domicílio) não vê as pessoas de A; `2.2` nota importada por A com `person_id` = pessoa de B → exceção `person_id fora do domicílio`; `2.3` nota importada por A para a pessoa-B-no-domicílio-de-A (B convidado ativo) é visível para A e para B, e não para um terceiro C; `2.4` `nfe_is_mine` é false para C; `2.5` C não consegue `UPDATE nfe_imports SET person_id` em nota de A (0 linhas afetadas).
- [ ] **Step 2: Run test to verify it fails** — Expected: `relation "public.households" does not exist`.
- [ ] **Step 3: Write the migration** (objetos acima; ROLLBACK no cabeçalho restaurando as policies `user_id = auth.uid()` originais).
- [ ] **Step 4: Apply** e **Step 5: Run test** (seções T1+T2 passam) — comandos do padrão global.
- [ ] **Step 6: Run guardrails** — `python scripts/run_guardrails.py`. Expected: exit 0.
- [ ] **Step 7: Commit** — `feat(db): domicílio, pessoas da casa, consentimento e visibilidade por pessoa (T2)`.

### Task 3: Classificação automática e correção pelo usuário

**Files:**
- Create: `supabase/migrations/20261208120000_classify_nfe_segment.sql`
- Modify: `supabase/tests/segments_acceptance.sql` (seção T3)

**Interfaces:**
- Consumes: T1 tabelas, T2 `nfe_is_mine`.
- Produces:
  - `user_store_segments(user_id uuid REFERENCES auth.users, cnpj_root text CHECK (cnpj_root ~ '^[0-9]{8}$'), segmento text FK, PK(user_id, cnpj_root))`; RLS só o dono.
  - `public.segment_by_header(p_user_id uuid, p_cnpj text, p_nome text, p_fantasia text) RETURNS TABLE (segmento text, origem text)` — regras 0 (`user_store_segments`), 1 (`nfe_rede_map`), 2 (`segment_name_rules` por `prioridade`, regex case-insensitive sobre `coalesce(fantasia,'')||' '||coalesce(nome,'')`); sem casar → `('outros','padrao')`.
  - Trigger `nfe_imports_classify` BEFORE INSERT: se `NEW.segmento_origem` não foi informado como `usuario`, aplica `segment_by_header` e grava `segmento`/`segmento_origem`.
  - `public.classify_nfe_segment(p_import_id uuid) RETURNS text` (SECURITY INVOKER; só se `nfe_is_mine`): se origem ∈ (`usuario`,`rede`,`nome`,`legado`) devolve o atual sem mudar; senão (regra 3) soma `valor_total_item` por segmento sobre itens cujo NCM (só dígitos) começa com um `segment_item_rules.ncm_prefix` **decisivo** (prefixo mais longo vence); se a maior fração ≥ 0.5 do total dos itens, grava esse segmento com origem `itens`; devolve o segmento final.
  - `public.set_my_nfe_segment(p_import_id uuid, p_segmento text) RETURNS void` (SECURITY INVOKER): exige `nfe_is_mine` e segmento `ativo`; grava `segmento`, origem `usuario`; faz upsert em `user_store_segments(auth.uid(), raiz do CNPJ, p_segmento)`.
  - `public.segment_divergence_report() RETURNS TABLE (import_id uuid, atual text, sugerido text, origem_sugerida text)` (admin-only, `has_min_role('admin')`): roda as regras 1–3 sem gravar, sobre notas `legado`. Só relatório.
- [ ] **Step 1: Write the failing test** — seção T3: `3.1` nota fictícia com fantasia `TEST DROGARIA X` → `farmacia/nome`; `3.2` loja sem regra cujos itens são 60% NCM `30049099` → após `classify_nfe_segment` vira `farmacia/itens`; `3.3` loja sem regra com 70% NCM `33061000` + `96190000` (não decisivos) → continua `outros`; `3.4` nota **sem NCM** em nenhum item → `classify_nfe_segment` devolve `outros` sem erro; `3.5` `set_my_nfe_segment(nota, 'supermercado')` → origem `usuario`; nova chamada de `classify_nfe_segment` mantém `supermercado/usuario`; `3.6` nova nota do mesmo CNPJ (raiz) do mesmo usuário nasce `supermercado/usuario` (regra 0); `3.7` usuário C chamando `set_my_nfe_segment` na nota de A → exceção; `3.8` `set_my_nfe_segment(nota,'inexistente')` → exceção.
- [ ] **Step 2: Run test to verify it fails** — Expected: `function public.classify_nfe_segment(uuid) does not exist`.
- [ ] **Step 3: Write the migration**. Raiz do CNPJ = `left(regexp_replace(cnpj,'[^0-9]','','g'),8)` (mesma expressão das migrações existentes).
- [ ] **Step 4: Apply**, **Step 5: Run test** (T1–T3 passam).
- [ ] **Step 6: Run the report once** — `supabase db query --remote --yes "select atual, sugerido, origem_sugerida, count(*) from segment_divergence_report() group by 1,2,3"` como admin (via `set_config` do sub do master_admin dentro de BEGIN/ROLLBACK). Registrar o resultado (só contagens) no commit message.
- [ ] **Step 7: Commit** — `feat(db): classificação de segmento (CNPJ, nome, itens decisivos) e correção pelo usuário (T3)`.

### Task 4: Categorias por segmento

**Files:**
- Create: `supabase/migrations/20261208130000_segment_categories.sql`
- Modify: `supabase/tests/segments_acceptance.sql` (seção T4)

**Interfaces:**
- Produces:
  - `segment_category_map(segmento text FK, ncm_prefix text CHECK (~ '^[0-9]{2,8}$'), category text NOT NULL, PK(segmento, ncm_prefix))`; RLS SELECT público, escrita admin. Sementes: todas as linhas de `ncm_category_map` copiadas como `segmento='supermercado'`; farmácia conforme a spec §3 (Medicamentos 3003,3004 · Curativos e primeiros socorros 3005,3006 · Higiene pessoal 3305,3306,3307,3401 · Dermocosméticos e beleza 3304 · Fraldas e absorventes 9619,4818 · Suplementos e nutrição 2106,1901,2202 · Aparelhos e acessórios 9018,9019,9021,9025,4015).
  - `public.segment_category(p_segmento text, p_ncm text, p_nome text) RETURNS text` (IMMUTABLE não — STABLE): prefixo mais longo do segmento; senão prefixo mais longo de `supermercado` (mapa genérico por capítulo); senão a mesma heurística por nome que `spending_category` já usa; senão `'Outros'`.
  - `spending_category(p_ncm, p_nome)` redefinida como `segment_category('supermercado', p_ncm, p_nome)` (mesma assinatura; comportamento idêntico para supermercado).
- [ ] **Step 1: Write the failing test** — `4.1` `segment_category('farmacia','30049099',null) = 'Medicamentos'`; `4.2` `('farmacia','30051010',null) = 'Curativos e primeiros socorros'`; `4.3` `('farmacia','04011010',null) = 'Laticínios e ovos'` (cai no mapa genérico); `4.4` `('outros','22021000',null) = 'Bebidas'`; `4.5` `('farmacia',null,'TEST XAROPE')` = `'Outros'`; `4.6` comportamento do supermercado preservado: **antes** de aplicar a migração, salvar fora do repo (scratchpad) `select ncm, nome_produto, spending_category(ncm, nome_produto) from nfe_product_prices`; depois de aplicar, a mesma consulta deve dar resultado idêntico (diff vazio). Esse passo é manual (Step 4b), não faz parte do arquivo de aceitação.
- [ ] **Step 2–5:** falha (`function segment_category does not exist`), migração, aplicar, passar T1–T4.
- [ ] **Step 6: Commit** — `feat(db): categorias por segmento com prefixo NCM variável (T4)`.

### Task 5: RPCs de gastos por segmento e por escopo

**Files:**
- Create: `supabase/migrations/20261208140000_spending_by_segment.sql`
- Modify: `supabase/tests/segments_acceptance.sql` (seção T5)

**Interfaces:**
- Consumes: T2 `nfe_is_mine`, `household_share`; T4 `segment_category`.
- Produces (DROP das versões `(integer)` e CREATE com defaults, para o front atual continuar chamando só `p_year`):
  - `my_spending_monthly(p_year int, p_segmento text DEFAULT 'supermercado', p_scope text DEFAULT 'eu') RETURNS TABLE (month date, rede text, gasto numeric, n_notas int, dias_com_compra int)`
  - `my_spending_by_category(p_year int, p_segmento text DEFAULT 'supermercado', p_scope text DEFAULT 'eu') RETURNS TABLE (` mesmas colunas da versão atual `)`
  - `my_price_pairs(p_year int, p_segmento text DEFAULT 'supermercado', p_scope text DEFAULT 'eu')` mesmas colunas da atual.
  - `my_segments(p_year int, p_scope text DEFAULT 'eu') RETURNS TABLE (segmento text, nome text, ordem int, n_notas int)` — só segmentos com notas visíveis no ano, ordenados por `ordem`.
  - Escopo `eu`: notas com `nfe_is_mine(user_id, person_id)`. Escopo `casa`: notas de pessoas de `my_household_id()` cujo `household_share` (ou default `NOT sensivel`) permite o segmento, **mais** as próprias; sem domicílio, `casa` = `eu`. Nenhuma coluna identifica a pessoa.
  - `p_scope` fora de (`eu`,`casa`) ou segmento inexistente → `RAISE EXCEPTION`.
- [ ] **Step 1: Write the failing test** — `5.1` usuário A com 2 notas supermercado e 1 farmácia: `my_spending_monthly(ano)` soma só supermercado (igual ao comportamento antigo); `5.2` com `'farmacia'` soma só a de farmácia; `5.3` `my_segments(ano)` devolve `supermercado` e `farmacia` com contagens 2 e 1; `5.4` usuário só com notas de farmácia: `my_spending_monthly(ano)` devolve 0 linhas sem erro e `my_segments` devolve só `farmacia`; `5.5` B no domicílio de A sem compartilhar farmácia: `my_spending_by_category(ano,'farmacia','casa')` de A não inclui a nota de B; com `household_share(B,'farmacia',true)` inclui; `5.6` C (fora) recebe 0 linhas em qualquer escopo; `5.7` `p_scope='todos'` → exceção.
- [ ] **Step 2–5:** falha, migração (copiar o corpo atual de `20261206180000_spending_category_fallback.sql` trocando o filtro `user_id = auth.uid()` pelo filtro de escopo/segmento e `spending_category` por `segment_category(p_segmento, …)`), aplicar, T1–T5 passam.
- [ ] **Step 6: Smoke da tela atual** — a página `/meus-gastos` em produção continua carregando (E2E `npx playwright test --project=viewer -g "meus-gastos"` com segredos locais, ou conferir o run diário). Expected: pass.
- [ ] **Step 7: Commit** — `feat(db): gastos por segmento e soma da casa (T5)`.

### Task 6: Isolamento dos agregados e bloqueio do admin no sensível

**Files:**
- Create: `supabase/migrations/20261208150000_segment_isolation.sql`
- Modify: `supabase/tests/segments_acceptance.sql` (seção T6), `supabase/tests/rls_guardrails.sql` (novo bloco)

**Interfaces:**
- Consumes: T1 flags, T2 visibilidade.
- Produces:
  - `nfe_product_prices.segmento text` mantido por trigger (copia de `nfe_imports.segmento` no INSERT do item; trigger AFTER UPDATE OF segmento em `nfe_imports` propaga aos itens). Backfill = `supermercado`.
  - `public.is_shareable_item(p_segmento text, p_ncm text) RETURNS boolean` (STABLE): `market_segments.compartilhavel` do segmento **e** NCM (só dígitos) não começa com `3003|3004|3005|3006`.
  - `refresh_price_observations()`: parte `nfe` passa a `DELETE FROM price_observations WHERE source = 'nfe'` + INSERT (recalcular a fonte inteira), com `WHERE is_shareable_item(p.segmento, p.ncm)`. Parte `coleta` inalterada.
  - `refresh_cesta_nfe_prices()`: acrescentar `AND is_shareable_item(p.segmento, p.ncm)` no `WHERE` de `src` (já faz DELETE + INSERT).
  - Policies `admins_view_all_nfe_product_prices`: `USING (has_min_role('admin') AND NOT EXISTS (SELECT 1 FROM market_segments s WHERE s.id = segmento AND s.sensivel))`. `admins_view_all_nfe_imports` inalterada (cabeçalho visível para suporte).
  - Bloco novo em `rls_guardrails.sql`: violação se alguma policy SELECT de `nfe_product_prices` para admin não mencionar `sensivel`.
- [ ] **Step 1: Write the failing test** — `6.1` admin X (fictício, `user_profiles.role='admin'`) não vê itens da nota de farmácia de A (`count = 0`) mas vê o cabeçalho (`count = 1`); `6.2` admin X vê os itens da **própria** nota de farmácia; `6.3` após `refresh_price_observations()`, nenhuma linha `source='nfe'` vem de item fictício de farmácia nem de item NCM `3004…` em nota de supermercado (usar `product_key` dos fixtures); `6.4` mover a nota de supermercado fictícia para `outros` e rodar o refresh de novo → as linhas `nfe` dela somem; `6.5` `refresh_cesta_nfe_prices()` ignora item de farmácia que casaria com regra da cesta (ex.: nome `TEST LEITE` em nota de farmácia).
- [ ] **Step 2–5:** falha, migração (copiar os corpos atuais de `20261206100000_price_observations.sql` e `20261206160000_cesta_nfe_banana_peso_unidade.sql` com as mudanças acima), aplicar, T1–T6 passam.
- [ ] **Step 6: Rodar os refresh reais e comparar** — antes de aplicar: `select source, count(*) from price_observations group by 1` e `select count(*) from cesta_basica_nfe_prices`; depois de aplicar e rodar `select refresh_price_observations(); select refresh_cesta_nfe_prices();` (como admin): mesmas contagens ± itens NCM 3003–3006 (esperado 0 hoje). Registrar no commit.
- [ ] **Step 7: Guardrails** — `python scripts/run_guardrails.py` exit 0.
- [ ] **Step 8: Commit** — `feat(db): agregados só com segmentos compartilháveis; admin sem itens sensíveis de terceiros (T6)`.

### Task 7: Importação — classificar, mostrar e corrigir o segmento; escolher a pessoa

**Files:**
- Modify: `src/app/importar-nfe/page.tsx` (bloco de gravação ~674–770 e lista de notas importadas)
- Create: `src/lib/segments.ts`
- Test: `tests/segments.test.ts`

**Interfaces:**
- Consumes: RPCs `classify_nfe_segment`, `set_my_nfe_segment`, tabela `market_segments`, `household_people` (T1–T3).
- Produces (`src/lib/segments.ts`):
  - `export interface Segment { id: string; nome: string; ordem: number; sensivel: boolean }`
  - `export function sortSegments(rows: Segment[]): Segment[]` (por `ordem`, depois `nome` pt-BR)
  - `export function segmentLabel(id: string, all: Segment[]): string` (nome ou o próprio id)
  - `export function parseSegmentParam(v: string | null, available: string[]): string` (valor válido de `?segmento=`; padrão `'supermercado'` se disponível, senão o primeiro de `available`, senão `'supermercado'`)
- [ ] **Step 1: Write the failing test** `tests/segments.test.ts`: `sortSegments` ordena `[outros 999, farmacia 20, supermercado 10]` → supermercado, farmacia, outros; `segmentLabel('farmacia', all) === 'Farmácia'`, `segmentLabel('x', all) === 'x'`; `parseSegmentParam('farmacia', ['supermercado','farmacia']) === 'farmacia'`, `parseSegmentParam('hack', ['farmacia']) === 'farmacia'`, `parseSegmentParam(null, []) === 'supermercado'`.
- [ ] **Step 2: Run** `npm test` → FAIL (módulo não existe).
- [ ] **Step 3: Implement** `src/lib/segments.ts`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Wire the import page** — depois do insert dos itens com sucesso, `await supabase.rpc('classify_nfe_segment', { p_import_id: importRecord.id })` e mostrar o segmento devolvido na linha da nota; na lista de notas importadas, um `<select aria-label="Segmento da nota">` com os segmentos ativos que chama `set_my_nfe_segment` e mostra o toast existente. Se o usuário tiver domicílio (`household_people` do próprio `my_household_id`), mostrar `<select aria-label="De quem é a compra">` antes de importar (padrão: a própria pessoa) e gravar `person_id`; sem domicílio, não mostrar nada.
- [ ] **Step 6: Verify** `npx tsc --noEmit && npx next lint && npm test && npx next build` verdes.
- [ ] **Step 7: Commit** — `feat(nfe): segmento detectado e corrigível na importação; pessoa da compra (T7)`.

### Task 8: Meus Gastos genérico por segmento

**Files:**
- Modify: `src/app/meus-gastos/page.tsx`
- Modify: `src/components/Sidebar.tsx` (título do item "Meus Gastos" sem "em Supermercado")
- Modify: `e2e/viewer.spec.ts` (um teste de `?segmento=farmacia`)

**Interfaces:**
- Consumes: `my_segments`, `my_spending_*` com `p_segmento`/`p_scope` (T5); `src/lib/segments.ts` (T7); `spendingView.ts` inalterado.
- [ ] **Step 1: Write the failing E2E** em `e2e/viewer.spec.ts`: `test('meus-gastos aceita ?segmento=farmacia')` abre `/meus-gastos?segmento=farmacia`, espera `heading` contendo `Meus Gastos`, sem erro JS (`openPage`), e um `combobox` com nome acessível `Segmento`. Rodar local com segredos: `npx playwright test --project=viewer -g segmento` → FAIL (combobox não existe).
- [ ] **Step 2: Implement** — ler `?segmento=` com `useSearchParams` (dentro de `Suspense`); carregar `my_segments(year)`; `parseSegmentParam` para escolher; `<select aria-label="Segmento">` só com os segmentos devolvidos (vazio → texto "Nenhuma nota neste ano"); passar `p_segmento` às 3 RPCs; título `Meus Gastos — {segmentLabel}`; trocar o segmento atualiza a URL (`router.replace`). Escopo "casa" fica para a etapa 1b (não mostrar seletor).
- [ ] **Step 3: Verify** E2E local passa; `npx tsc --noEmit && npx next lint && npm test && npx next build` verdes.
- [ ] **Step 4: Commit + push** e conferir o run E2E pós-deploy (82 → 83 testes verdes).

### Task 9: Documentação e fechamento

**Files:**
- Modify: `src/app/manual-operacional/page.tsx` (seção Meus Gastos: segmentos, correção, privacidade), `src/app/manual-tecnico/page.tsx` (tabelas e RPCs novas), `docs/registro-inflacao-por-rede.md` (isolamento por segmento), `src/app/admin/backlog/page.tsx` (item "farmácia etapa 1" concluído; etapas 1b, 2, 3 abertas)
- [ ] **Step 1:** escrever as seções (sem dado real).
- [ ] **Step 2:** `python scripts/run_guardrails.py` (exit 0) e `npm run verify:db`.
- [ ] **Step 3:** verificações de front verdes; commit `docs: segmentos de mercado e farmácia etapa 1`; push; E2E pós-deploy verde.
