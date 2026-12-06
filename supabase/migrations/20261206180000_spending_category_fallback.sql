-- Gastos por usuario: fallback de categoria pelo NOME do produto quando nao ha NCM (itens lidos de PDF).
-- Achado ao testar a 20261206170000: "Outros" era a maior categoria (17,7%) porque PDF nao traz NCM. spending_category(ncm, nome) usa o capitulo
-- do NCM quando existe e palavras-chave quando nao; o que nao casar continua 'Outros'. Funcoes de gasto recriadas para usa-la.
-- ROLLBACK: reaplicar 20261206170000_my_spending.sql; drop function public.spending_category(text, text);

-- Categoria de um item: capitulo do NCM (XML traz NCM) e, quando nao ha NCM (itens lidos de PDF), palavras-chave do nome do produto.
CREATE OR REPLACE FUNCTION public.spending_category(p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT c.category FROM public.ncm_category_map c WHERE c.chapter = left(regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g'), 2)),
    CASE
      WHEN lower(p_nome) ~ 'banana|tomate|batata|cebola|alho|alface|fruta|laranja|ma[cç][aã]|mam[aã]o|uva|ab[oó]bora|cenoura|lim[aã]o|abacaxi|melancia|piment|pepino|couve|repolho|br[oó]colis|chuchu|mandioca|verdura|legume' THEN 'Hortifrúti'
      WHEN lower(p_nome) ~ 'carne|frango|lingui[cç]|peixe|bov|su[ií]n|bife|costela|hamb[uú]rguer|salsicha|presunto|mortadela|bacon|fil[eé]|coxa|peito|a[cç]ougue|pat[eê]nio|alcatra|contra' THEN 'Carnes, aves e peixes'
      WHEN lower(p_nome) ~ 'leite|queijo|iogurte|ovo|manteiga|requeij|margarina|creme de leite|nata|coalhada|mussarela|mu[cç]arela' THEN 'Laticínios e ovos'
      WHEN lower(p_nome) ~ 'p[aã]o|biscoit|bolach|macarr|massa|bolo|torrada|pizza|lasanha|rosca|croissant' THEN 'Massas, pães e biscoitos'
      WHEN lower(p_nome) ~ 'refri|suco|cerveja|[aá]gua|vinho|energ[eé]tico|ch[aá] pronto|guaran[aá]|coca|refrigerante|cachaça|vodka|whisky' THEN 'Bebidas'
      WHEN lower(p_nome) ~ 'arroz|feij[aã]o|farinha|[oó]leo|farofa|lentilha|gr[aã]o|milho|aveia|fub[aá]' THEN 'Grãos, farinhas e óleos'
      WHEN lower(p_nome) ~ 'caf[eé]|ch[aá] |tempero|sal |pimenta|or[eé]gano|colorau|especiaria' THEN 'Café, chá e temperos'
      WHEN lower(p_nome) ~ 'a[cç][uú]car|chocolate|bala|sorvete|doce|bombom|goma|gelatina|achocolat|confeit' THEN 'Açúcar, doces e chocolates'
      WHEN lower(p_nome) ~ 'molho|conserva|enlat|extrato|ketchup|maionese|mostarda|azeitona|palmito|sardinha|atum|geleia|sopa' THEN 'Conservas, molhos e sucos'
      WHEN lower(p_nome) ~ 'sab[aã]o|detergente|amaciante|desinfetante|limpa|esponja|[aá]gua sanit|alvejante|multiuso|lava' THEN 'Limpeza'
      WHEN lower(p_nome) ~ 'shampoo|xampu|sabonete|creme dental|pasta de dente|papel higi|absorvente|desodorante|fralda|escova|condicionador' THEN 'Higiene pessoal'
      ELSE 'Outros'
    END);
$$;

-- ── mensal por rede: gasto, compras (notas) e dias com compra ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_spending_monthly(p_year integer)
RETURNS TABLE (month date, rede text, gasto numeric, n_notas integer, dias_com_compra integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT date_trunc('month', i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date,
         coalesce(m.rede_nome, nullif(i.emitente_fantasia, ''), nullif(i.emitente_nome, ''), 'CNPJ ' || left(regexp_replace(i.emitente_cnpj, '[^0-9]', '', 'g'), 8)),
         round(sum(i.valor_total)::numeric, 2),
         count(DISTINCT i.id)::int,
         count(DISTINCT (i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date)::int
    FROM public.nfe_imports i
    LEFT JOIN public.nfe_rede_map m ON m.cnpj_root = left(regexp_replace(i.emitente_cnpj, '[^0-9]', '', 'g'), 8)
   WHERE i.user_id = auth.uid()
     AND i.status = 'imported'
     AND i.valor_total > 0
     AND extract(year FROM i.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
   GROUP BY 1, 2
   ORDER BY 1, 2;
$$;

-- ── anual por categoria: gasto, itens e participacao ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_spending_by_category(p_year integer)
RETURNS TABLE (category text, gasto numeric, n_itens integer, share numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH base AS (
    SELECT public.spending_category(p.ncm, p.nome_produto) AS category, p.valor_total_item AS v
      FROM public.nfe_product_prices p
      JOIN public.nfe_imports i ON i.id = p.nfe_import_id AND i.user_id = auth.uid() AND i.status = 'imported'
     WHERE p.user_id = auth.uid() AND p.valor_total_item > 0
       AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
  ),
  tot AS (SELECT sum(v) AS t FROM base)
  SELECT b.category, round(sum(b.v)::numeric, 2), count(*)::int, round((100 * sum(b.v) / nullif((SELECT t FROM tot), 0))::numeric, 2)
    FROM base b GROUP BY b.category ORDER BY sum(b.v) DESC;
$$;

-- ── pares de preco do MESMO produto nas notas do proprio usuario, por categoria (para a inflacao por categoria) ────────
-- Serie = (EAN, ou codigo da loja + CNPJ raiz) + unidade. Mediana por serie e mes; pares de meses consecutivos da serie.
CREATE OR REPLACE FUNCTION public.my_price_pairs(p_year integer)
RETURNS TABLE (category text, period_from date, period_to date, ln_ratio numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH obs AS (
    SELECT public.spending_category(p.ncm, p.nome_produto) AS category,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN 'e:' || p.ean_gtin
                ELSE 'c:' || left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) || ':' || coalesce(nullif(p.codigo_produto, ''), md5(lower(p.nome_produto))) END AS skey,
           lower(coalesce(p.unidade, '')) AS un,
           date_trunc('month', p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS mes,
           p.preco_unitario AS price
      FROM public.nfe_product_prices p
     WHERE p.user_id = auth.uid() AND p.preco_unitario > 0
       AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
  ),
  per AS (
    SELECT category, skey, un, mes, (percentile_disc(0.5) WITHIN GROUP (ORDER BY price))::numeric AS price
      FROM obs GROUP BY 1, 2, 3, 4
  ),
  seq AS (
    SELECT category, mes, price,
           lag(mes)   OVER (PARTITION BY skey, un ORDER BY mes) AS mes0,
           lag(price) OVER (PARTITION BY skey, un ORDER BY mes) AS p0
      FROM per
  )
  SELECT category, mes0, mes, ln(price / p0) FROM seq WHERE mes0 IS NOT NULL AND p0 > 0 AND price > 0;
$$;

REVOKE ALL ON FUNCTION public.my_spending_monthly(integer), public.my_spending_by_category(integer), public.my_price_pairs(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_spending_monthly(integer), public.my_spending_by_category(integer), public.my_price_pairs(integer) TO authenticated;
