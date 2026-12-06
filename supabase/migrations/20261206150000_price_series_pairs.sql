-- Inflacao por rede, etapa 2b: price_series_pairs() = pares de precos do MESMO produto em periodos diferentes, para o indice de
-- vendas repetidas (src/lib/inflation/repeatSales.ts).
--
-- Cada linha e um par de observacoes CONSECUTIVAS de uma serie (produto + unidade) numa rede: periodo inicial, periodo final e
-- ln(preco final / preco inicial). NAO devolve o produto, o preco nem a loja/dia.
-- Seguranca: so admin (ou chamada sem usuario: cron/CLI). Para 'nfe' cada par e a variacao de preco de um item entre duas compras
-- reais, ou seja, dado derivado de nota fiscal; nao ha versao liberada ao publico (o publico so ve o indice agregado, ja com piso).
-- Periodos: month, quarter, semester, year (e tambem day, week, fortnight para a coleta). Mediana por serie e periodo.
--
-- ACCEPTANCE: como admin/CLI, select count(*) from price_series_pairs('nfe','chain-tauste','month'); como viewer -> erro.
-- ROLLBACK:   drop function public.price_series_pairs(text, text, text, date, date);

CREATE OR REPLACE FUNCTION public.price_series_pairs(
  p_source text,
  p_chain text,
  p_granularity text DEFAULT 'month',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS TABLE (period_from date, period_to date, ln_ratio numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '30s'
AS $fn$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode ler pares de preco';
  END IF;
  IF p_source NOT IN ('coleta', 'nfe') THEN
    RAISE EXCEPTION 'p_source deve ser coleta ou nfe';
  END IF;
  IF p_granularity NOT IN ('day', 'week', 'fortnight', 'month', 'quarter', 'semester', 'year') THEN
    RAISE EXCEPTION 'p_granularity invalida: %', p_granularity;
  END IF;
  RETURN QUERY
  WITH obs AS (
    SELECT o.product_key, o.unidade, o.price,
           CASE p_granularity
             WHEN 'day'       THEN o.observed_on
             WHEN 'week'      THEN date_trunc('week', o.observed_on)::date
             WHEN 'fortnight' THEN date_trunc('month', o.observed_on)::date + CASE WHEN extract(day FROM o.observed_on) > 15 THEN 15 ELSE 0 END
             WHEN 'month'     THEN date_trunc('month', o.observed_on)::date
             WHEN 'quarter'   THEN date_trunc('quarter', o.observed_on)::date
             WHEN 'semester'  THEN make_date(extract(year FROM o.observed_on)::int, CASE WHEN extract(month FROM o.observed_on) > 6 THEN 7 ELSE 1 END, 1)
             WHEN 'year'      THEN date_trunc('year', o.observed_on)::date
           END AS b
      FROM public.price_observations o
     WHERE o.source = p_source AND o.chain_key = p_chain
       AND (p_from IS NULL OR o.observed_on >= p_from) AND (p_to IS NULL OR o.observed_on <= p_to)
  ),
  per AS (
    SELECT product_key, unidade, b, (percentile_disc(0.5) WITHIN GROUP (ORDER BY price))::numeric AS price
      FROM obs GROUP BY 1, 2, 3
  ),
  seq AS (
    SELECT b, price,
           lag(b)     OVER (PARTITION BY product_key, unidade ORDER BY b) AS b0,
           lag(price) OVER (PARTITION BY product_key, unidade ORDER BY b) AS p0
      FROM per
  )
  SELECT s.b0, s.b, ln(s.price / s.p0)
    FROM seq s
   WHERE s.b0 IS NOT NULL AND s.p0 > 0 AND s.price > 0;
END;
$fn$;

REVOKE ALL ON FUNCTION public.price_series_pairs(text, text, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_series_pairs(text, text, text, date, date) TO authenticated;
