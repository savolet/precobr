-- Endurece price_index() pela 3a vez (3a revisao de seguranca, 06/12): o piso de dias passa a valer POR PRODUTO em cada periodo.
--
-- Problema: o piso de >= 3 dias era do PERIODO inteiro. Um produto que so aparece numa compra continuava entrando na comparacao (o periodo
-- tinha 3 dias de OUTRAS compras), entao a variacao daquele produto expunha o preco de uma unica nota.
-- Correcao, para nao admin em source 'nfe': cada serie (produto + unidade) so entra no relativo de um passo se tiver observacoes em >= 3 DIAS
-- DISTINTOS tanto no periodo atual quanto no anterior. Admin e chamadas sem usuario (cron/CLI) seguem com controle total (piso 1).
-- Efeito: com notas esparsas (1 compra por mes) o publico nao ve passo nem indice de notas; so apareceria com varias compras do mesmo
-- produto dentro do mesmo periodo. A coleta (dezenas de observacoes por dia) nao e afetada.
--
-- ACCEPTANCE: como viewer, price_index('nfe','chain-tauste','month') -> nenhum passo; como admin -> 6 passos como antes.
-- ROLLBACK:   reaplicar 20261206130000_price_index_hardening2.sql.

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
DECLARE
  v_admin boolean := (auth.uid() IS NULL OR public.has_min_role('admin'));
  v_min_days integer := 1;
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
  IF NOT v_admin THEN
    p_min_comparables := greatest(p_min_comparables, 10);
    IF p_source = 'nfe' THEN
      IF p_granularity NOT IN ('month', 'quarter', 'semester', 'year') THEN
        RAISE EXCEPTION 'notas fiscais so podem ser consultadas por mes, trimestre, semestre ou ano';
      END IF;
      IF p_chain LIKE 'nfe:%' THEN
        RAISE EXCEPTION 'rede de nota fiscal sem mapeamento nao pode ser consultada';
      END IF;
      v_min_days := 3;
      IF p_from IS NOT NULL THEN
        p_from := CASE p_granularity
          WHEN 'month'    THEN date_trunc('month', p_from)::date
          WHEN 'quarter'  THEN date_trunc('quarter', p_from)::date
          WHEN 'semester' THEN make_date(extract(year FROM p_from)::int, CASE WHEN extract(month FROM p_from) > 6 THEN 7 ELSE 1 END, 1)
          ELSE date_trunc('year', p_from)::date END;
      END IF;
      IF p_to IS NOT NULL THEN
        p_to := (CASE p_granularity
          WHEN 'month'    THEN date_trunc('month', p_to) + interval '1 month'
          WHEN 'quarter'  THEN date_trunc('quarter', p_to) + interval '3 months'
          WHEN 'semester' THEN make_date(extract(year FROM p_to)::int, CASE WHEN extract(month FROM p_to) > 6 THEN 7 ELSE 1 END, 1) + interval '6 months'
          ELSE date_trunc('year', p_to) + interval '1 year' END - interval '1 day')::date;
      END IF;
    END IF;
  END IF;
  RETURN QUERY
  SELECT r.bucket,
         CASE WHEN v_admin OR p_source = 'coleta' THEN r.n_series END,
         CASE WHEN v_admin OR r.n_comparables >= p_min_comparables THEN r.n_comparables END,
         r.step, r.index_value, r.confidence
    FROM (
  WITH obs AS (
    SELECT o.product_key, o.unidade, o.price, o.observed_on AS d,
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
    SELECT product_key, unidade, b, (percentile_disc(0.5) WITHIN GROUP (ORDER BY price))::numeric AS price,
           count(DISTINCT d)::int AS nd_prod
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
       AND cur.nd_prod >= v_min_days AND prev.nd_prod >= v_min_days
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
    ) r;
END;
$fn$;

REVOKE ALL ON FUNCTION public.price_index(text, text, text, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_index(text, text, text, date, date, integer) TO authenticated;
