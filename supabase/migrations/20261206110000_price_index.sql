-- Inflacao por rede, etapa 2: funcao price_index() = indice de precos ENCADEADO por rede a partir de price_observations.
--
-- Metodo (o mesmo produto comparado entre periodos, nunca media de precos de cestas diferentes):
--  1. por serie (produto + unidade) e periodo, a mediana das observacoes;
--  2. entre periodos consecutivos, o relativo de preco de cada serie presente nos dois (preco atual / preco anterior);
--  3. relativos fora de 0,25x a 4x sao descartados (troca de embalagem ou casamento errado de produto, nao inflacao);
--  4. media geometrica APARADA (corta 10% de cada ponta; Jevons aparado) dos relativos = variacao do periodo;
--  5. o indice e o produto encadeado das variacoes, base 100 no primeiro periodo.
-- Confianca: passo com menos de p_min_comparables (padrao 10) series comparaveis NAO gera numero: variacao e indice ficam NULL
-- e o indice permanece NULL dali em diante (cadeia quebrada, em vez de um valor enganoso). 'alta' >= 30, 'media' >= minimo.
-- Periodos: day, week, fortnight (quinzena 1-15 / 16-fim), month, quarter, semester, year. A media movel de 7 dias da inflacao
-- diaria e feita pela tela sobre a granularidade 'day'. Periodos sem observacao nao existem na saida: o passo compara com o
-- periodo anterior DISPONIVEL (o intervalo entre eles pode ser maior que um periodo).
-- Rotulo: e o indice da cesta observada pelo PrecoBR (coleta ou notas), nao a inflacao do Brasil. Coleta e notas sao indices
-- SEPARADOS (p_source) e nao se fundem.
-- Seguranca: devolve so agregados (nenhuma linha de preco nem loja+dia); leitura liberada a usuarios autenticados.
--
-- ACCEPTANCE: select * from price_index('coleta','chain-muffato','week'); select * from price_index('nfe','chain-tauste','month',null,null,3);
-- ROLLBACK:   drop function public.price_index(text, text, text, date, date, int);

CREATE OR REPLACE FUNCTION public.price_index(
  p_source text,
  p_chain text,
  p_granularity text DEFAULT 'month',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_min_comparables integer DEFAULT 10
)
RETURNS TABLE (bucket date, n_series integer, n_comparables integer, step numeric, index_value numeric, confidence text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '30s'
AS $fn$
BEGIN
  IF p_source NOT IN ('coleta', 'nfe') THEN
    RAISE EXCEPTION 'p_source deve ser coleta ou nfe';
  END IF;
  IF p_granularity NOT IN ('day', 'week', 'fortnight', 'month', 'quarter', 'semester', 'year') THEN
    RAISE EXCEPTION 'p_granularity invalida: %', p_granularity;
  END IF;
  IF p_min_comparables < 1 THEN
    RAISE EXCEPTION 'p_min_comparables deve ser >= 1';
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
  buckets AS (
    SELECT b, row_number() OVER (ORDER BY b) AS rn, count(*)::int AS n_series FROM per GROUP BY b
  ),
  rel AS (
    SELECT cur.b, ln(cur.price / prev.price) AS lr
      FROM per cur
      JOIN buckets bc ON bc.b = cur.b
      JOIN buckets bp ON bp.rn = bc.rn - 1
      JOIN per prev ON prev.b = bp.b AND prev.product_key = cur.product_key AND prev.unidade = cur.unidade
     WHERE cur.price / prev.price BETWEEN 0.25 AND 4
  ),
  ranked AS (
    SELECT b, lr, row_number() OVER (PARTITION BY b ORDER BY lr) AS rk, count(*) OVER (PARTITION BY b) AS n FROM rel
  ),
  step AS (
    SELECT b, max(n)::int AS n_comp,
           avg(lr) FILTER (WHERE rk > floor(n * 0.1) AND rk <= n - floor(n * 0.1)) AS mlr
      FROM ranked GROUP BY b
  ),
  joined AS (
    SELECT bk.b, bk.rn, bk.n_series, coalesce(s.n_comp, 0) AS n_comp,
           CASE WHEN s.n_comp >= p_min_comparables THEN s.mlr END AS mlr
      FROM buckets bk LEFT JOIN step s ON s.b = bk.b
  ),
  chained AS (
    SELECT j.*,
           CASE WHEN j.rn = 1 THEN true ELSE (j.mlr IS NOT NULL) END AS ok,
           sum(coalesce(j.mlr, 0)) OVER (ORDER BY j.b ROWS UNBOUNDED PRECEDING) AS cum
      FROM joined j
  )
  SELECT c.b AS bucket, c.n_series, c.n_comp AS n_comparables,
         CASE WHEN c.rn > 1 AND c.mlr IS NOT NULL THEN round(exp(c.mlr)::numeric, 5) END AS step,
         CASE WHEN bool_and(c.ok) OVER (ORDER BY c.b ROWS UNBOUNDED PRECEDING) THEN round((100 * exp(c.cum))::numeric, 3) END AS index_value,
         CASE WHEN c.rn = 1 THEN 'base'
              WHEN c.n_comp >= 30 THEN 'alta'
              WHEN c.n_comp >= p_min_comparables THEN 'media'
              ELSE 'insuficiente' END AS confidence
    FROM chained c ORDER BY c.b
  ;
END;
$fn$;

REVOKE ALL ON FUNCTION public.price_index(text, text, text, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_index(text, text, text, date, date, integer) TO authenticated;
