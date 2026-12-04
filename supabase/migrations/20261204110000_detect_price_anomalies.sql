-- Detecção REAL de anomalias de preço.
--
-- Antes: a tabela anomaly_detections só tinha 8 linhas de seed (ago/set de 2026, produtos de teste) e nada gerava anomalias.
-- Agora: duas funções leem chain_price_history, comparam a observação mais recente de cada série (produto + rede + item
-- da loja) com o comportamento normal dela e gravam o que fugiu do padrão:
--   * price_anomaly_candidates()  -> SOMENTE LEITURA; lista o que seria sinalizado (serve de simulação e de teste);
--   * detect_price_anomalies()    -> grava os candidatos que ainda não foram gravados; devolve quantas linhas inseriu.
--
-- MÉTODO (desvio robusto; não há histórico para sazonalidade — hoje são ~35 dias):
--   * uma observação por dia por série (a última do dia);
--   * linha de base = mediana dos preços anteriores (até 30 dias), exigindo >= 5 dias de histórico;
--   * escala = 1,4826 x MAD (desvio absoluto mediano), com piso de 2% da mediana (séries constantes não geram z infinito);
--   * z = (preço atual - mediana) / escala;
--   * anomalia = |z| >= 4 E |variação| >= 15% E o preço MUDOU >= 5% desde a observação anterior (só o dia do salto é
--     sinalizado; um aumento permanente não gera alerta todo dia);
--   * só observações dos últimos 3 dias; uma anomalia por produto e rede (a de maior |z|);
--   * severidade pela variação: >= 50% critical, >= 30% high, >= 20% medium, senão low.
-- Limitação conhecida: se o casamento de produto da loja errar (item diferente do mesmo EAN), aparece como salto de preço.
-- O texto da observação (notes) traz o nome do item da loja para o analista conferir.
--
-- Linhas antigas (seed, sem observed_at) passam a ter detection_method = 'demo_seed' e as telas as ignoram.
--
-- ACCEPTANCE:
--   select * from price_anomaly_candidates();   -- só leitura
--   select detect_price_anomalies();            -- grava; rodar de novo devolve 0 (idempotente)
-- ROLLBACK:
--   select cron.unschedule('detect-price-anomalies');
--   drop function public.detect_price_anomalies(); drop function public.price_anomaly_candidates();
--   delete from anomaly_detections where detection_method = 'robust_z';
--   update anomaly_detections set detection_method = 'z_score' where detection_method = 'demo_seed';

ALTER TABLE public.anomaly_detections
  ADD COLUMN IF NOT EXISTS observed_at timestamptz,
  ADD COLUMN IF NOT EXISTS item_key text;

-- linhas anteriores a esta migração são dados de demonstração
UPDATE public.anomaly_detections
   SET detection_method = 'demo_seed'
 WHERE observed_at IS NULL AND detection_method <> 'robust_z';

CREATE UNIQUE INDEX IF NOT EXISTS uq_anomaly_detections_observation
  ON public.anomaly_detections (product_id, chain_id, (COALESCE(item_key, '')), observed_at)
  WHERE observed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.price_anomaly_candidates()
RETURNS TABLE (
  product_id text,
  chain_id text,
  item_key text,
  observed_at timestamptz,
  matched_name text,
  baseline_price numeric,
  current_price numeric,
  previous_price numeric,
  history_days bigint,
  pct_deviation numeric,
  z_score numeric,
  severity text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH daily AS (
    SELECT DISTINCT ON (h.product_id, h.chain_id, COALESCE(h.store_item_key, ''), h.scanned_at::date)
           h.product_id, h.chain_id, COALESCE(h.store_item_key, '') AS item_key,
           h.scanned_at, h.price, h.matched_name
      FROM public.chain_price_history h
     WHERE h.price > 0 AND h.scanned_at >= now() - interval '60 days'
     ORDER BY h.product_id, h.chain_id, COALESCE(h.store_item_key, ''), h.scanned_at::date, h.scanned_at DESC
  ),
  ranked AS (
    SELECT d.*, row_number() OVER (PARTITION BY d.product_id, d.chain_id, d.item_key ORDER BY d.scanned_at DESC) AS rn
      FROM daily d
  ),
  latest AS (
    SELECT * FROM ranked r WHERE r.rn = 1 AND r.scanned_at >= now() - interval '3 days'
  ),
  prev AS (
    SELECT r.product_id, r.chain_id, r.item_key, r.price AS prev_price FROM ranked r WHERE r.rn = 2
  ),
  hist AS (
    SELECT * FROM ranked r WHERE r.rn BETWEEN 2 AND 31
  ),
  med AS (
    SELECT h.product_id, h.chain_id, h.item_key, count(*) AS n,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY h.price))::numeric AS med
      FROM hist h GROUP BY 1, 2, 3 HAVING count(*) >= 5
  ),
  mad AS (
    SELECT h.product_id, h.chain_id, h.item_key, m.n, m.med,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(h.price - m.med)))::numeric AS mad
      FROM hist h JOIN med m USING (product_id, chain_id, item_key)
     GROUP BY 1, 2, 3, 4, 5
  ),
  scored AS (
    SELECT l.product_id, l.chain_id, l.item_key, l.scanned_at, l.price AS cur, l.matched_name,
           m.med, m.n, p.prev_price,
           round((l.price - m.med) / m.med * 100, 1) AS pct,
           round(((l.price - m.med) / greatest(1.4826 * m.mad, 0.02 * m.med))::numeric, 2) AS z
      FROM latest l
      JOIN mad m USING (product_id, chain_id, item_key)
      JOIN prev p USING (product_id, chain_id, item_key)
  )
  SELECT DISTINCT ON (s.product_id, s.chain_id)
         s.product_id, s.chain_id, s.item_key, s.scanned_at AS observed_at, s.matched_name,
         s.med AS baseline_price, s.cur AS current_price, s.prev_price AS previous_price, s.n AS history_days,
         s.pct AS pct_deviation, s.z AS z_score,
         CASE WHEN abs(s.pct) >= 50 THEN 'critical'
              WHEN abs(s.pct) >= 30 THEN 'high'
              WHEN abs(s.pct) >= 20 THEN 'medium'
              ELSE 'low' END AS severity
    FROM scored s
   WHERE (auth.uid() IS NULL OR public.has_min_role('master_admin'))   -- cron/SQL Editor ou master_admin
     AND abs(s.z) >= 4
     AND abs(s.pct) >= 15
     AND abs(s.cur - s.prev_price) / s.prev_price >= 0.05
   ORDER BY s.product_id, s.chain_id, abs(s.z) DESC;
$$;

CREATE OR REPLACE FUNCTION public.detect_price_anomalies()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  inserted_count integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('master_admin') THEN
    RAISE EXCEPTION 'apenas master_admin pode executar a detecção de anomalias';
  END IF;

  INSERT INTO public.anomaly_detections AS a
         (product_id, chain_id, detected_at, current_price, baseline_price, seasonal_expected_price,
          pct_deviation, z_score, severity, anomaly_status, detection_method, notes, observed_at, item_key)
  SELECT c.product_id, c.chain_id, now(), c.current_price, c.baseline_price, NULL,
         c.pct_deviation, c.z_score, c.severity::anomaly_severity, 'open'::anomaly_status, 'robust_z',
         format('Preço %s %s%% em relação à mediana dos últimos %s dias (R$ %s → R$ %s; observação anterior R$ %s). Item da loja: %s',
                CASE WHEN c.pct_deviation > 0 THEN 'subiu' ELSE 'caiu' END,
                abs(c.pct_deviation)::text, c.history_days::text,
                to_char(c.baseline_price, 'FM999990.00'), to_char(c.current_price, 'FM999990.00'),
                to_char(c.previous_price, 'FM999990.00'),
                COALESCE(NULLIF(c.matched_name, ''), '(sem nome)')),
         c.observed_at, NULLIF(c.item_key, '')
    FROM public.price_anomaly_candidates() c
   WHERE NOT EXISTS (
     SELECT 1 FROM public.anomaly_detections x
      WHERE x.product_id = c.product_id AND x.chain_id = c.chain_id
        AND COALESCE(x.item_key, '') = c.item_key AND x.observed_at = c.observed_at
   )
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.price_anomaly_candidates() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.detect_price_anomalies() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_anomaly_candidates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.detect_price_anomalies() TO authenticated;

-- Diariamente às 18:30 UTC (depois dos 20 lotes de coleta do catálogo). Registra o resultado em cron_job_log.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'detect-price-anomalies') THEN
    PERFORM cron.unschedule('detect-price-anomalies');
  END IF;
  PERFORM cron.schedule(
    'detect-price-anomalies',
    '30 18 * * *',
    $cron$
    set statement_timeout = '5min';
    with r as (select public.detect_price_anomalies() as inserted)
    insert into public.cron_job_log (job, result)
    select 'detect_price_anomalies', to_jsonb(r) from r;
    $cron$
  );
END;
$$;
