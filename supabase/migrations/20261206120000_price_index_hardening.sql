-- Endurece price_index(): piso de agregacao no SERVIDOR (achado da revisao de seguranca, 06/12).
--
-- Problema: a funcao e SECURITY DEFINER (le price_observations, que so admin le) e estava liberada a qualquer usuario autenticado com
-- parametros livres. Com p_min_comparables = 1 e granularidade 'day' sobre source 'nfe', o "indice" e a variacao de preco de UM item de UMA
-- compra numa loja, e n_series revela quantos itens havia na compra: reconstroi compras (LGPD) mesmo sem acesso a tabela.
--
-- Correcao (so admin ou chamada sem usuario, ex.: cron/CLI, mantem o controle total):
--  * nao admin: o minimo de comparaveis e no minimo 10, qualquer que seja p_min_comparables;
--  * nao admin: source 'nfe' so em month, quarter, semester ou year (nada de day, week ou fortnight);
--  * nao admin: source 'nfe' so para redes mapeadas (chain_key sem prefixo 'nfe:'), nunca para CNPJ solto;
--  * nao admin: n_series e removido de 'nfe' e n_comparables vira NULL quando o passo nao atinge o minimo (nada de contagem de itens
--    de uma compra); step e indice ja saem NULL abaixo do minimo.
-- Coleta (preco publico dos sites, sem dado pessoal) mantem todas as granularidades, mas tambem com o piso de 10 para nao admin.
--
-- ACCEPTANCE: como viewer, price_index('nfe','chain-tauste','day',null,null,1) -> erro; ('nfe','chain-tauste','month',null,null,1) usa minimo 10.
-- ROLLBACK:   reaplicar 20261206110000_price_index.sql (so para quem ja e admin; reabre a falha).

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
    END IF;
  END IF;
  RETURN QUERY
  SELECT r.bucket,
         CASE WHEN v_admin OR p_source = 'coleta' THEN r.n_series END,
         CASE WHEN v_admin OR r.n_comparables >= p_min_comparables THEN r.n_comparables END,
         r.step, r.index_value, r.confidence
    FROM (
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
    ) r;
END;
$fn$;

REVOKE ALL ON FUNCTION public.price_index(text, text, text, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_index(text, text, text, date, date, integer) TO authenticated;
