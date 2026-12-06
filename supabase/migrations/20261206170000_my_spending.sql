-- Gastos em supermercado por USUARIO LOGADO (decisao A do dono, 06/12): mensal por rede com frequencia, anual por categoria e pares de preco
-- para a inflacao por categoria. Cada pessoa ve so as PROPRIAS notas; o CPF do consumidor continua nunca sendo gravado.
--
-- Seguranca: funcoes SECURITY INVOKER (RLS das tabelas vale) E filtro explicito user_id = auth.uid(), porque admins tem SELECT em todas as
-- notas (policy admins_view_all_*) e nesta tela o admin tambem deve ver so o proprio gasto. Sem auth.uid() (CLI/cron) devolvem vazio.
-- Categoria: capitulo do NCM (2 primeiros digitos, Sistema Harmonizado) -> ncm_category_map; capitulo desconhecido vira 'Outros'.
-- Gasto mensal = valor_total da nota (o que foi pago, com desconto); gasto por categoria = soma de valor_total_item (pode ficar acima do pago quando
-- a nota tem desconto no total e o item nao o mostra; a tela avisa).
--
-- ACCEPTANCE: como usuario com notas, select * from my_spending_monthly(2026); select * from my_spending_by_category(2026);
-- ROLLBACK:   drop function my_spending_monthly(int), my_spending_by_category(int), my_price_pairs(int); drop table ncm_category_map;

CREATE TABLE IF NOT EXISTS public.ncm_category_map (
  chapter  text PRIMARY KEY CHECK (chapter ~ '^[0-9]{2}$'),
  category text NOT NULL
);
ALTER TABLE public.ncm_category_map ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_ncm_category_map ON public.ncm_category_map;
CREATE POLICY public_read_ncm_category_map ON public.ncm_category_map FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_ncm_category_map ON public.ncm_category_map;
CREATE POLICY admin_write_ncm_category_map ON public.ncm_category_map FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

INSERT INTO public.ncm_category_map (chapter, category) VALUES
  ('02', 'Carnes, aves e peixes'), ('03', 'Carnes, aves e peixes'), ('16', 'Carnes, aves e peixes'),
  ('04', 'Laticínios e ovos'),
  ('07', 'Hortifrúti'), ('08', 'Hortifrúti'), ('06', 'Hortifrúti'),
  ('10', 'Grãos, farinhas e óleos'), ('11', 'Grãos, farinhas e óleos'), ('12', 'Grãos, farinhas e óleos'),
  ('15', 'Grãos, farinhas e óleos'), ('23', 'Grãos, farinhas e óleos'),
  ('19', 'Massas, pães e biscoitos'),
  ('17', 'Açúcar, doces e chocolates'), ('18', 'Açúcar, doces e chocolates'),
  ('09', 'Café, chá e temperos'), ('25', 'Café, chá e temperos'),
  ('20', 'Conservas, molhos e sucos'), ('21', 'Conservas, molhos e sucos'),
  ('22', 'Bebidas'),
  ('34', 'Limpeza'), ('38', 'Limpeza'), ('28', 'Limpeza'), ('68', 'Limpeza'),
  ('33', 'Higiene pessoal'), ('48', 'Higiene pessoal'), ('96', 'Higiene pessoal'),
  ('39', 'Utilidades e outros'), ('56', 'Utilidades e outros'), ('73', 'Utilidades e outros'), ('76', 'Utilidades e outros')
ON CONFLICT (chapter) DO NOTHING;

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
    SELECT coalesce(c.category, 'Outros') AS category, p.valor_total_item AS v
      FROM public.nfe_product_prices p
      JOIN public.nfe_imports i ON i.id = p.nfe_import_id AND i.user_id = auth.uid() AND i.status = 'imported'
      LEFT JOIN public.ncm_category_map c ON c.chapter = left(regexp_replace(coalesce(p.ncm, ''), '[^0-9]', '', 'g'), 2)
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
    SELECT coalesce(c.category, 'Outros') AS category,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN 'e:' || p.ean_gtin
                ELSE 'c:' || left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) || ':' || coalesce(nullif(p.codigo_produto, ''), md5(lower(p.nome_produto))) END AS skey,
           lower(coalesce(p.unidade, '')) AS un,
           date_trunc('month', p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS mes,
           p.preco_unitario AS price
      FROM public.nfe_product_prices p
      LEFT JOIN public.ncm_category_map c ON c.chapter = left(regexp_replace(coalesce(p.ncm, ''), '[^0-9]', '', 'g'), 2)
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
