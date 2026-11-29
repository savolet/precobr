-- Scan monitoring: timing, outcome counters, failure reasons and health alerts.
-- Goal: detect SILENT failures (run ended without a technical error but collected little/no data).

-- 1. Timing + counters + reason on every run -----------------------------------------------
ALTER TABLE public.scan_runs
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS duration_ms INTEGER,
  ADD COLUMN IF NOT EXISTS chains_with_data INTEGER,
  ADD COLUMN IF NOT EXISTS chains_failed INTEGER,
  ADD COLUMN IF NOT EXISTS products_attempted INTEGER,
  ADD COLUMN IF NOT EXISTS prices_saved INTEGER,
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coverage_rate NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS error_summary TEXT,
  ADD COLUMN IF NOT EXISTS triggered_by TEXT;

-- Existing rows: best-effort start time
UPDATE public.scan_runs
   SET started_at = COALESCE(started_at, created_at)
 WHERE started_at IS NULL;

-- 2. Per-chain: how many requests were retried and what kind of failure happened ----------
ALTER TABLE public.scan_chain_results
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failed_requests INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failure_kind TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'scan_chain_results_failure_kind_check'
  ) THEN
    ALTER TABLE public.scan_chain_results
      ADD CONSTRAINT scan_chain_results_failure_kind_check
      CHECK (failure_kind IS NULL OR failure_kind IN ('blocked', 'timeout', 'network', 'no_match', 'not_configured', 'budget', 'save_error', 'unknown'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_scan_runs_status_created ON public.scan_runs(run_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_chain_results_chain_finished
  ON public.scan_chain_results(chain_id, finished_at DESC);

-- 3. Close stale runs honestly (keeps the reason, end time and duration) -------------------
CREATE OR REPLACE FUNCTION public.close_stale_scan_runs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  UPDATE public.scan_runs
     SET run_status = 'failed',
         finished_at = COALESCE(finished_at, NOW()),
         duration_ms = COALESCE(
           duration_ms,
           GREATEST(0, (EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, created_at))) * 1000)::INTEGER)
         ),
         error_summary = COALESCE(
           error_summary,
           'Execução interrompida: a função excedeu o tempo limite e não fechou a varredura'
         )
   WHERE run_status = 'running'
     AND COALESCE(started_at, created_at) < NOW() - INTERVAL '30 minutes';
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.supermarket_chains
     SET scan_status = 'error'
   WHERE scan_status::text = 'running';

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.close_stale_scan_runs() TO authenticated, service_role;

-- 4. Health report: classifies runs and raises alerts for silent failures ------------------
-- Alerts:
--   stale_data          no run saved any price for more than p_stale_hours
--   incomplete_run      latest finished run is partial/failed or saved far fewer prices than normal
--   chain_no_data       enabled chains that returned no price in the last p_chain_runs runs
--   stuck_run           run still 'running' beyond the time limit
--   low_collection      latest run saved < 50% of the median of the previous runs
CREATE OR REPLACE FUNCTION public.get_scan_health(
  p_stale_hours INTEGER DEFAULT 48,
  p_chain_runs INTEGER DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alerts JSONB := '[]'::JSONB;
  v_last_saved TIMESTAMPTZ;
  v_hours_since NUMERIC;
  v_latest RECORD;
  v_median NUMERIC;
  v_stuck INTEGER;
  v_chains JSONB;
  v_counts JSONB;
BEGIN
  IF NOT public.has_min_role('analyst') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  -- Last time real prices were written
  SELECT MAX(scanned_at) INTO v_last_saved
    FROM public.chain_prices
   WHERE url ~* '^https?://[^/]+/.+';

  IF v_last_saved IS NULL THEN
    v_alerts := v_alerts || jsonb_build_object(
      'code', 'stale_data', 'severity', 'critical',
      'title', 'Nenhum preço real coletado ainda',
      'detail', 'Nenhuma varredura gravou preços de lojas reais.'
    );
  ELSE
    v_hours_since := EXTRACT(EPOCH FROM (NOW() - v_last_saved)) / 3600.0;
    IF v_hours_since > p_stale_hours THEN
      v_alerts := v_alerts || jsonb_build_object(
        'code', 'stale_data',
        'severity', CASE WHEN v_hours_since > p_stale_hours * 2 THEN 'critical' ELSE 'warning' END,
        'title', 'Preços sem atualização há ' || ROUND(v_hours_since)::TEXT || 'h',
        'detail', 'Limite configurado: ' || p_stale_hours::TEXT || 'h. Última gravação de preço: '
                  || TO_CHAR(v_last_saved AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
      );
    END IF;
  END IF;

  -- Stuck runs
  SELECT COUNT(*) INTO v_stuck
    FROM public.scan_runs
   WHERE run_status = 'running'
     AND COALESCE(started_at, created_at) < NOW() - INTERVAL '30 minutes';
  IF v_stuck > 0 THEN
    v_alerts := v_alerts || jsonb_build_object(
      'code', 'stuck_run', 'severity', 'warning',
      'title', v_stuck::TEXT || ' execução(ões) travada(s) em "executando"',
      'detail', 'Passaram de 30 min sem fechar. Use "Fechar execuções travadas".'
    );
  END IF;

  -- Latest finished run
  SELECT id, run_status::TEXT AS status, products_found, chains_scanned,
         COALESCE(chains_with_data, 0) AS chains_with_data,
         COALESCE(prices_saved, products_found) AS saved,
         COALESCE(started_at, created_at) AS started
    INTO v_latest
    FROM public.scan_runs
   WHERE run_status IN ('completed', 'partial', 'failed')
   ORDER BY COALESCE(finished_at, created_at) DESC
   LIMIT 1;

  IF v_latest.id IS NOT NULL THEN
    IF v_latest.status = 'failed' THEN
      v_alerts := v_alerts || jsonb_build_object(
        'code', 'incomplete_run', 'severity', 'critical',
        'title', 'A última varredura falhou', 'detail', 'Execução ' || v_latest.id, 'run_id', v_latest.id
      );
    ELSIF v_latest.status = 'partial' THEN
      v_alerts := v_alerts || jsonb_build_object(
        'code', 'incomplete_run', 'severity', 'warning',
        'title', 'A última varredura foi parcial',
        'detail', v_latest.chains_with_data::TEXT || ' de ' || v_latest.chains_scanned::TEXT
                  || ' redes devolveram preços', 'run_id', v_latest.id
      );
    END IF;

    -- Compare with the median of the previous 7 finished runs (same kind of id prefix)
    SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY COALESCE(prices_saved, products_found))
      INTO v_median
      FROM (
        SELECT prices_saved, products_found
          FROM public.scan_runs
         WHERE run_status IN ('completed', 'partial')
           AND id <> v_latest.id
           AND split_part(id, '-', 1) = split_part(v_latest.id, '-', 1)
         ORDER BY COALESCE(finished_at, created_at) DESC
         LIMIT 7
      ) prev;

    IF v_median IS NOT NULL AND v_median > 0 AND v_latest.saved < v_median * 0.5
       AND v_latest.status <> 'failed' THEN
      v_alerts := v_alerts || jsonb_build_object(
        'code', 'low_collection', 'severity', 'warning',
        'title', 'Coleta muito abaixo do normal',
        'detail', 'A última execução gravou ' || v_latest.saved::TEXT || ' preços; a mediana recente é '
                  || ROUND(v_median)::TEXT || '. Pode ser falha silenciosa.',
        'run_id', v_latest.id
      );
    END IF;
  END IF;

  -- Chains that returned nothing in each of the last p_chain_runs runs they took part in
  WITH recent AS (
    SELECT r.chain_id, r.chain_name, r.products_found, r.failure_kind, r.error_message,
           ROW_NUMBER() OVER (PARTITION BY r.chain_id ORDER BY COALESCE(r.finished_at, r.created_at) DESC) AS rn
      FROM public.scan_chain_results r
      JOIN public.supermarket_chains c ON c.id = r.chain_id AND c.enabled = true
  ), agg AS (
    SELECT chain_id, MAX(chain_name) AS chain_name,
           COUNT(*) AS runs, SUM(CASE WHEN products_found > 0 THEN 1 ELSE 0 END) AS ok_runs,
           MAX(CASE WHEN rn = 1 THEN COALESCE(failure_kind, error_message) END) AS last_reason
      FROM recent
     WHERE rn <= p_chain_runs
     GROUP BY chain_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'chain_id', chain_id, 'chain_name', chain_name, 'runs', runs, 'reason', last_reason
         ) ORDER BY chain_name), '[]'::JSONB)
    INTO v_chains
    FROM agg
   WHERE runs >= p_chain_runs AND ok_runs = 0;

  IF jsonb_array_length(v_chains) > 0 THEN
    v_alerts := v_alerts || jsonb_build_object(
      'code', 'chain_no_data',
      'severity', CASE WHEN jsonb_array_length(v_chains) >= 5 THEN 'critical' ELSE 'warning' END,
      'title', jsonb_array_length(v_chains)::TEXT || ' rede(s) sem nenhum preço nas últimas '
               || p_chain_runs::TEXT || ' varreduras',
      'detail', 'Falha silenciosa provável (bloqueio, mudança no site ou catálogo vazio).',
      'chains', v_chains
    );
  END IF;

  -- Status distribution for the last 30 days
  SELECT COALESCE(jsonb_object_agg(run_status, n), '{}'::JSONB) INTO v_counts
    FROM (
      SELECT run_status::TEXT AS run_status, COUNT(*) AS n
        FROM public.scan_runs
       WHERE created_at >= NOW() - INTERVAL '30 days'
       GROUP BY run_status
    ) s;

  RETURN jsonb_build_object(
    'checked_at', NOW(),
    'last_price_saved_at', v_last_saved,
    'hours_since_last_price', v_hours_since,
    'stale_after_hours', p_stale_hours,
    'status_counts_30d', v_counts,
    'alerts', v_alerts,
    'healthy', jsonb_array_length(v_alerts) = 0
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_scan_health(INTEGER, INTEGER) TO authenticated;
