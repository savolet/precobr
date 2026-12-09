-- NÃO reaplicar sozinha: substituída em parte por 20261208141000_spending_owner_fallback.sql (reaplicar esta regride proteções posteriores).
-- Gastos por segmento de mercado e por escopo (T5): 'eu' = notas do usuario; 'casa' = as proprias + as das pessoas do domicilio
-- que compartilham o segmento. Farmacia e dado de saude (LGPD art. 11): membro da casa nunca ve nota sensivel de outro membro
-- sem que o titular tenha ligado o compartilhamento do segmento.
--
--  * my_spending_monthly / my_spending_by_category / my_price_pairs ganham p_segmento (DEFAULT 'supermercado') e p_scope
--    (DEFAULT 'eu'); as versoes (integer) sao removidas. A tela atual chama so { p_year } e continua vendo o mesmo de antes
--    (supermercado, so as proprias notas). Colunas de saida inalteradas. Categoria = segment_category(p_segmento, ncm, nome).
--  * my_segments(p_year, p_scope): segmentos ativos com notas visiveis no ano, por ordem, com n_notas.
--  * Decisao do controlador (excecao a regra SECURITY INVOKER): a RLS de nfe_imports esconde as notas dos outros membros,
--    entao a soma da casa nao sai como INVOKER. As 4 RPCs sao SECURITY DEFINER com search_path = public e filtro explicito:
--      - sem auth.uid() -> excecao; p_scope fora de ('eu','casa') ou segmento inexistente/inativo/nulo -> excecao;
--      - 'eu': nfe_is_mine(user_id, person_id);
--      - 'casa': 'eu' + notas cujo person_id e pessoa 'ativo' de my_household_id() e cujo segmento ela compartilha
--        (household_share.compartilha; sem linha: NOT market_segments.sensivel). Sem domicilio, 'casa' = 'eu';
--      - nenhuma coluna de saida identifica a pessoa (sem person_id/apelido/user_id); linhas sao agregados;
--      - admin ve so o proprio escopo (sem bypass).
--    Regras de protecao usam market_segments.sensivel, nunca o nome do segmento.
--  * Helpers internos (sem EXECUTE para PUBLIC/anon/authenticated; so as RPCs, que rodam como dono, os chamam):
--    spending_scope_guard(p_scope, p_segmento) valida; spending_visible_nfe(p_scope, p_segmento) lista as notas visiveis
--    (p_segmento NULL = todos os segmentos; usado so por my_segments).
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1-T6, T5 = 5.0-5.8);
--             como usuario: select * from my_spending_monthly(2026); -> igual a versao anterior (supermercado, so as proprias).
-- ROLLBACK:   drop function my_spending_monthly(int, text, text), my_spending_by_category(int, text, text),
--             my_price_pairs(int, text, text), my_segments(int, text), spending_visible_nfe(text, text),
--             spending_scope_guard(text, text); reaplicar as tres funcoes (integer) de 20261206180000_spending_category_fallback.sql.

DROP FUNCTION IF EXISTS public.my_spending_monthly(integer);
DROP FUNCTION IF EXISTS public.my_spending_by_category(integer);
DROP FUNCTION IF EXISTS public.my_price_pairs(integer);

-- ── helpers internos ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Valida o chamador e os parametros. p_segmento NULL = "todos" (so my_segments); as RPCs de segmento passam coalesce(x, '').
CREATE OR REPLACE FUNCTION public.spending_scope_guard(p_scope text, p_segmento text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'login obrigatório' USING ERRCODE = '42501';
  END IF;
  IF p_scope IS NULL OR p_scope NOT IN ('eu', 'casa') THEN
    RAISE EXCEPTION 'escopo inválido: %', p_scope USING ERRCODE = '22023';
  END IF;
  IF p_segmento IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.market_segments s WHERE s.id = p_segmento AND s.ativo) THEN
    RAISE EXCEPTION 'segmento inexistente ou inativo: %', p_segmento USING ERRCODE = '22023';
  END IF;
END; $$;

-- Notas visiveis no escopo. Chamado so de dentro das RPCs SECURITY DEFINER (roda como dono, sem RLS): o filtro e todo aqui.
CREATE OR REPLACE FUNCTION public.spending_visible_nfe(p_scope text, p_segmento text)
RETURNS TABLE (nfe_id uuid)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT i.id
    FROM public.nfe_imports i
   WHERE (p_segmento IS NULL OR i.segmento = p_segmento)
     AND (i.user_id = auth.uid() OR i.person_id IS NOT NULL)   -- pre-filtro barato; a regra vem abaixo
     AND (public.nfe_is_mine(i.user_id, i.person_id)
          OR (p_scope = 'casa' AND EXISTS (
                SELECT 1
                  FROM public.household_people hp
                  JOIN public.market_segments ms ON ms.id = i.segmento
                  LEFT JOIN public.household_share hs ON hs.person_id = hp.id AND hs.segmento = i.segmento
                 WHERE hp.id = i.person_id
                   AND hp.status = 'ativo'
                   AND hp.household_id = public.my_household_id()
                   AND coalesce(hs.compartilha, NOT ms.sensivel))));
$$;

REVOKE ALL ON FUNCTION public.spending_scope_guard(text, text), public.spending_visible_nfe(text, text)
  FROM PUBLIC, anon, authenticated;

-- ── mensal por rede: gasto, compras (notas) e dias com compra ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_spending_monthly(p_year integer, p_segmento text DEFAULT 'supermercado',
                                                      p_scope text DEFAULT 'eu')
RETURNS TABLE (month date, rede text, gasto numeric, n_notas integer, dias_com_compra integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.spending_scope_guard(p_scope, coalesce(p_segmento, ''));
  RETURN QUERY
  SELECT date_trunc('month', i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date,
         coalesce(m.rede_nome, nullif(i.emitente_fantasia, ''), nullif(i.emitente_nome, ''), 'CNPJ ' || left(regexp_replace(i.emitente_cnpj, '[^0-9]', '', 'g'), 8)),
         round(sum(i.valor_total)::numeric, 2),
         count(DISTINCT i.id)::int,
         count(DISTINCT (i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date)::int
    FROM public.nfe_imports i
    JOIN public.spending_visible_nfe(p_scope, p_segmento) v ON v.nfe_id = i.id
    LEFT JOIN public.nfe_rede_map m ON m.cnpj_root = left(regexp_replace(i.emitente_cnpj, '[^0-9]', '', 'g'), 8)
   WHERE i.status = 'imported'
     AND i.valor_total > 0
     AND extract(year FROM i.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
   GROUP BY 1, 2
   ORDER BY 1, 2;
END; $$;

-- ── anual por categoria: gasto, itens e participacao ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_spending_by_category(p_year integer, p_segmento text DEFAULT 'supermercado',
                                                          p_scope text DEFAULT 'eu')
RETURNS TABLE (category text, gasto numeric, n_itens integer, share numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.spending_scope_guard(p_scope, coalesce(p_segmento, ''));
  RETURN QUERY
  WITH base AS (
    SELECT public.segment_category(p_segmento, p.ncm, p.nome_produto) AS cat, p.valor_total_item AS v
      FROM public.nfe_product_prices p
      JOIN public.nfe_imports i ON i.id = p.nfe_import_id AND i.status = 'imported'
      JOIN public.spending_visible_nfe(p_scope, p_segmento) vis ON vis.nfe_id = i.id
     WHERE p.valor_total_item > 0
       AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
  ),
  tot AS (SELECT sum(b.v) AS t FROM base b)
  SELECT b.cat, round(sum(b.v)::numeric, 2), count(*)::int, round((100 * sum(b.v) / nullif((SELECT t.t FROM tot t), 0))::numeric, 2)
    FROM base b GROUP BY b.cat ORDER BY sum(b.v) DESC;
END; $$;

-- ── pares de preco do MESMO produto nas notas visiveis, por categoria (para a inflacao por categoria) ─────────────────
-- Serie = (EAN, ou codigo da loja + CNPJ raiz) + unidade. Mediana por serie e mes; pares de meses consecutivos da serie.
-- Expoe so categoria/meses/ln da razao (nada de nome de produto nem de quem comprou).
CREATE OR REPLACE FUNCTION public.my_price_pairs(p_year integer, p_segmento text DEFAULT 'supermercado',
                                                 p_scope text DEFAULT 'eu')
RETURNS TABLE (category text, period_from date, period_to date, ln_ratio numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.spending_scope_guard(p_scope, coalesce(p_segmento, ''));
  RETURN QUERY
  WITH obs AS (
    SELECT public.segment_category(p_segmento, p.ncm, p.nome_produto) AS cat,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN 'e:' || p.ean_gtin
                ELSE 'c:' || left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) || ':' || coalesce(nullif(p.codigo_produto, ''), md5(lower(p.nome_produto))) END AS skey,
           lower(coalesce(p.unidade, '')) AS un,
           date_trunc('month', p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS mes,
           p.preco_unitario AS price
      FROM public.nfe_product_prices p
      JOIN public.spending_visible_nfe(p_scope, p_segmento) vis ON vis.nfe_id = p.nfe_import_id
     WHERE p.preco_unitario > 0
       AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
  ),
  per AS (
    SELECT o.cat, o.skey, o.un, o.mes, (percentile_disc(0.5) WITHIN GROUP (ORDER BY o.price))::numeric AS price
      FROM obs o GROUP BY 1, 2, 3, 4
  ),
  seq AS (
    SELECT r.cat, r.mes, r.price,
           lag(r.mes)   OVER (PARTITION BY r.skey, r.un ORDER BY r.mes) AS mes0,
           lag(r.price) OVER (PARTITION BY r.skey, r.un ORDER BY r.mes) AS p0
      FROM per r
  )
  SELECT s.cat, s.mes0, s.mes, ln(s.price / s.p0) FROM seq s WHERE s.mes0 IS NOT NULL AND s.p0 > 0 AND s.price > 0;
END; $$;

-- ── segmentos com notas visiveis no ano ───────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_segments(p_year integer, p_scope text DEFAULT 'eu')
RETURNS TABLE (segmento text, nome text, ordem integer, n_notas integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.spending_scope_guard(p_scope, NULL);
  RETURN QUERY
  SELECT ms.id, ms.nome, ms.ordem::int, count(DISTINCT i.id)::int
    FROM public.nfe_imports i
    JOIN public.spending_visible_nfe(p_scope, NULL) v ON v.nfe_id = i.id
    JOIN public.market_segments ms ON ms.id = i.segmento AND ms.ativo
   WHERE i.status = 'imported'
     AND i.valor_total > 0
     AND extract(year FROM i.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
   GROUP BY ms.id, ms.nome, ms.ordem
   ORDER BY ms.ordem, ms.id;
END; $$;

REVOKE ALL ON FUNCTION public.my_spending_monthly(integer, text, text), public.my_spending_by_category(integer, text, text),
  public.my_price_pairs(integer, text, text), public.my_segments(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_spending_monthly(integer, text, text), public.my_spending_by_category(integer, text, text),
  public.my_price_pairs(integer, text, text), public.my_segments(integer, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
