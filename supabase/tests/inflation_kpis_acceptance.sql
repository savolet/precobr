-- Acceptance tests: inflation KPIs (FICTITIOUS DATA ONLY).
-- Self-executing script. Run against a DEVELOPMENT/STAGING database, never production:
--     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/inflation_kpis_acceptance.sql
-- Everything runs in ONE transaction that is ROLLED BACK at the end, so nothing persists.
-- Every assertion raises an exception on failure; on success it prints "PASS n: ...".
--
-- Needs: the migrations up to 20261028220000, and the privileges of a project owner (postgres).
-- Test 8 (edge functions, HTTP 401) is covered by supabase/tests/edge_cron_gate.sh.

BEGIN;

-- Isolate from real data: the tests operate on fictitious chains/products only and wipe the cache/metrics
-- rows they depend on inside this rolled-back transaction.
DELETE FROM public.chain_price_history;
DELETE FROM public.inflation_metrics;
DELETE FROM public.inflation_kpi_cache;

CREATE OR REPLACE FUNCTION pg_temp.pass(p_n TEXT, p_msg TEXT) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN RAISE NOTICE 'PASS %: %', p_n, p_msg; END; $$;

CREATE OR REPLACE FUNCTION pg_temp.assert(p_ok BOOLEAN, p_n TEXT, p_msg TEXT) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL %: %', p_n, p_msg;
  END IF;
  PERFORM pg_temp.pass(p_n, p_msg);
END; $$;

-- Fictitious fixtures ---------------------------------------------------------------------------
INSERT INTO public.supermarket_chains (id, name, short_name, coverage_region)
VALUES ('test_chain', 'TEST Rede Ficticia', 'TEST', 'TEST-Regiao')
ON CONFLICT (id) DO UPDATE SET coverage_region = 'TEST-Regiao';

INSERT INTO public.products (id, name)
VALUES ('test_prod_a', 'TEST Produto A'), ('test_prod_b', 'TEST Produto B')
ON CONFLICT (id) DO NOTHING;

-- Fictitious admin used to call the admin-only functions
-- (has_min_role reads user_profiles by auth.uid()).
DO $$
DECLARE
  v_admin UUID := '00000000-0000-0000-0000-00000000aa01';
BEGIN
  INSERT INTO auth.users (id, email, aud, role, instance_id)
  VALUES (v_admin, 'test-admin@example.invalid', 'authenticated', 'authenticated',
          '00000000-0000-0000-0000-000000000000')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_profiles (id, email, full_name, role, is_active)
  VALUES (v_admin, 'test-admin@example.invalid', 'TEST Admin', 'admin', TRUE)
  ON CONFLICT (id) DO UPDATE SET role = 'admin', is_active = TRUE;
END $$;

-- Helpers to switch identity inside the transaction
CREATE OR REPLACE FUNCTION pg_temp.as_admin() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-00000000aa01","role":"authenticated"}', TRUE);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa01', TRUE);
END; $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 1: no data in chain_price_history -> NULLs, never zeros
-- ------------------------------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  SELECT * INTO r FROM public.get_inflation_kpis(NULL);
  PERFORM pg_temp.assert(r.weekly IS NULL AND r.monthly IS NULL AND r.annual IS NULL,
    '1a', 'sem cache/dados: weekly, monthly e annual são NULL (não zero)');
  PERFORM pg_temp.assert(r.computed_at IS NULL AND r.from_cache IS FALSE,
    '1b', 'sem linha de cache: computed_at NULL e from_cache = false');
  PERFORM pg_temp.assert(r.weekly_samples = 0, '1c', 'amostras = 0 (a interface mostra "Sem dados suficientes")');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 2: two prices of the same product/chain 7 days apart (100 -> 105): weekly = 5.00, samples = 1
-- ------------------------------------------------------------------------------------------------
INSERT INTO public.chain_price_history (product_id, chain_id, price, scanned_at) VALUES
  ('test_prod_a', 'test_chain', 100.00, now() - interval '7 days 1 hour'),
  ('test_prod_a', 'test_chain', 105.00, now() - interval '1 hour');

DO $$
DECLARE r RECORD;
BEGIN
  PERFORM pg_temp.as_admin();
  PERFORM public.refresh_inflation_kpi_cache_region('Nacional');
  SELECT * INTO r FROM public.get_inflation_kpis(NULL);
  PERFORM pg_temp.assert(r.weekly = 5.00, '2a', format('weekly = 5,00 (obtido %s)', r.weekly));
  PERFORM pg_temp.assert(r.weekly_samples = 1, '2b', 'weekly_samples = 1');
  PERFORM pg_temp.assert(r.from_cache IS TRUE AND r.is_stale IS FALSE, '2c', 'cache recente: from_cache = true, is_stale = false');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 3: only 2 days of history -> weekly_partial, annual_insufficient, annual NULL
-- ------------------------------------------------------------------------------------------------
DELETE FROM public.chain_price_history;
INSERT INTO public.chain_price_history (product_id, chain_id, price, scanned_at) VALUES
  ('test_prod_a', 'test_chain', 100.00, now() - interval '2 days 1 hour'),
  ('test_prod_a', 'test_chain', 102.00, now() - interval '1 hour');

DO $$
DECLARE r RECORD;
BEGIN
  PERFORM pg_temp.as_admin();
  PERFORM public.refresh_inflation_kpi_cache_region('Nacional');
  SELECT * INTO r FROM public.get_inflation_kpis(NULL);
  PERFORM pg_temp.assert(r.weekly IS NOT NULL AND r.weekly_partial IS TRUE,
    '3a', 'histórico de 2 dias: weekly_partial = true ("Parcial · N dias de histórico")');
  PERFORM pg_temp.assert(r.weekly_span_days BETWEEN 1.5 AND 2.5,
    '3b', format('span real ≈ 2 dias (obtido %s)', r.weekly_span_days));
  PERFORM pg_temp.assert(r.annual_insufficient IS TRUE AND r.annual IS NULL,
    '3c', 'annual_insufficient = true e annual NULL');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 4: re-running the refresh twice does not change the value (idempotent, week not flattened)
-- ------------------------------------------------------------------------------------------------
DELETE FROM public.chain_price_history;
INSERT INTO public.chain_price_history (product_id, chain_id, price, scanned_at) VALUES
  ('test_prod_a', 'test_chain', 100.00, date_trunc('week', now()) - interval '3 days'),
  ('test_prod_a', 'test_chain', 105.00, date_trunc('week', now()) + interval '1 hour');

DO $$
DECLARE
  v1 JSONB; v2 JSONB; k1 NUMERIC; k2 NUMERIC; m1 NUMERIC; m2 NUMERIC;
BEGIN
  PERFORM pg_temp.as_admin();
  v1 := public.refresh_inflation_metrics(3);
  PERFORM public.refresh_inflation_kpi_cache_region('Nacional');
  SELECT weekly INTO k1 FROM public.get_inflation_kpis(NULL);
  SELECT inflacao INTO m1 FROM public.inflation_metrics WHERE week_date = date_trunc('week', now())::DATE;

  v2 := public.refresh_inflation_metrics(3);
  PERFORM public.refresh_inflation_kpi_cache_region('Nacional');
  SELECT weekly INTO k2 FROM public.get_inflation_kpis(NULL);
  SELECT inflacao INTO m2 FROM public.inflation_metrics WHERE week_date = date_trunc('week', now())::DATE;

  PERFORM pg_temp.assert(k1 IS NOT NULL AND k1 = k2, '4a', format('KPI semanal idêntico após 2 refreshes (%s = %s)', k1, k2));
  PERFORM pg_temp.assert(m1 IS NOT NULL AND m1 = m2 AND ABS(m2) > 0.5,
    '4b', format('semana em inflation_metrics preservada e não achatada para ~0%% (%s)', m2));
  PERFORM pg_temp.assert((v2 ->> 'weeks_written')::INT = 0 AND (v2 ->> 'weeks_unchanged')::INT >= 1,
    '4c', 'segunda execução: weeks_written = 0 e weeks_unchanged >= 1');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 5: cleanup rule of legacy week_date rows (computed_by differs and not a Monday -> removed;
--         refresh_inflation_metrics row on a Monday -> preserved)
-- ------------------------------------------------------------------------------------------------
DELETE FROM public.inflation_metrics;
INSERT INTO public.inflation_metrics (week_date, week_label, inflacao, ipca, produtos, computed_by) VALUES
  ('2026-03-04', '04/03', 1.10, NULL, 5, 'legacy_scan'),               -- Wednesday, other producer -> removed
  ('2026-03-02', '02/03', 0.80, NULL, 5, 'refresh_inflation_metrics'); -- Monday, our producer -> kept

DO $$
DECLARE v_removed INT; v_kept INT;
BEGIN
  -- same predicate as the cleanup in migration 20261028210000
  DELETE FROM public.inflation_metrics
  WHERE EXTRACT(ISODOW FROM week_date) <> 1
    AND computed_by IS DISTINCT FROM 'refresh_inflation_metrics';
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  SELECT count(*) INTO v_kept FROM public.inflation_metrics WHERE week_date = '2026-03-02';
  PERFORM pg_temp.assert(v_removed = 1, '5a', 'linha legada (não-segunda, outro computed_by) removida');
  PERFORM pg_temp.assert(v_kept = 1, '5b', 'linha de refresh_inflation_metrics em segunda-feira preservada');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 6: cache older than 24h (and 36h) -> still returns the last real value, with is_stale = true
-- ------------------------------------------------------------------------------------------------
DELETE FROM public.chain_price_history;
DELETE FROM public.inflation_kpi_cache;
INSERT INTO public.chain_price_history (product_id, chain_id, price, scanned_at) VALUES
  ('test_prod_a', 'test_chain', 100.00, now() - interval '7 days 1 hour'),
  ('test_prod_a', 'test_chain', 105.00, now() - interval '1 hour');

DO $$
DECLARE r RECORD; v_old TIMESTAMPTZ := now() - interval '48 hours';
BEGIN
  PERFORM pg_temp.as_admin();
  PERFORM public.refresh_inflation_kpi_cache_region('Nacional');
  PERFORM public.refresh_inflation_kpi_cache_region('TEST-Regiao');
  -- age both cache rows (the test runs as the table owner inside the rolled-back transaction)
  UPDATE public.inflation_kpi_cache SET computed_at = v_old;

  SELECT * INTO r FROM public.get_inflation_kpis(NULL);
  PERFORM pg_temp.assert(r.weekly = 5.00, '6a', 'Nacional com cache de 48h: devolve o último valor real (5,00), não NULL');
  PERFORM pg_temp.assert(r.is_stale IS TRUE, '6b', 'Nacional: is_stale = true');
  PERFORM pg_temp.assert(r.computed_at = v_old, '6c', 'computed_at devolvido é o real do cache');

  SELECT * INTO r FROM public.get_inflation_kpis('TEST-Regiao');
  PERFORM pg_temp.assert(r.weekly = 5.00 AND r.is_stale IS TRUE, '6d', 'região com cache velho: mesmo comportamento');

  -- 24h < idade < 36h is NOT stale
  UPDATE public.inflation_kpi_cache SET computed_at = now() - interval '30 hours';
  SELECT * INTO r FROM public.get_inflation_kpis(NULL);
  PERFORM pg_temp.assert(r.is_stale IS FALSE AND r.weekly = 5.00, '6e', 'cache de 30h: is_stale = false');

  -- region without a cache row -> NULLs, never zeros
  SELECT * INTO r FROM public.get_inflation_kpis('Regiao-Inexistente');
  PERFORM pg_temp.assert(r.weekly IS NULL AND r.monthly IS NULL AND r.annual IS NULL AND r.computed_at IS NULL,
    '6f', 'região sem linha de cache: NULLs (nunca zeros)');
END $$;

-- ------------------------------------------------------------------------------------------------
-- TEST 7: anon cannot run the admin refreshes nor _compute_inflation_kpi_payload
-- ------------------------------------------------------------------------------------------------
DO $$
DECLARE
  v_can_metrics BOOLEAN; v_can_cache BOOLEAN; v_can_region BOOLEAN; v_can_compute_anon BOOLEAN;
  v_can_compute_auth BOOLEAN;
BEGIN
  v_can_metrics := has_function_privilege('anon', 'public.refresh_inflation_metrics(integer, date)', 'EXECUTE');
  v_can_cache := has_function_privilege('anon', 'public.refresh_inflation_kpi_cache()', 'EXECUTE');
  v_can_region := has_function_privilege('anon', 'public.refresh_inflation_kpi_cache_region(text)', 'EXECUTE');
  v_can_compute_anon := has_function_privilege('anon', 'public._compute_inflation_kpi_payload(text)', 'EXECUTE');
  v_can_compute_auth := has_function_privilege('authenticated', 'public._compute_inflation_kpi_payload(text)', 'EXECUTE');
  PERFORM pg_temp.assert(NOT v_can_metrics, '7a', 'anon sem EXECUTE em refresh_inflation_metrics');
  PERFORM pg_temp.assert(NOT v_can_cache, '7b', 'anon sem EXECUTE em refresh_inflation_kpi_cache');
  PERFORM pg_temp.assert(NOT v_can_region, '7c', 'anon sem EXECUTE em refresh_inflation_kpi_cache_region');
  PERFORM pg_temp.assert(NOT v_can_compute_anon AND NOT v_can_compute_auth,
    '7d', '_compute_inflation_kpi_payload sem EXECUTE para anon e authenticated');
END $$;

-- Real permission error when actually calling as anon
DO $$
DECLARE v_failed BOOLEAN := FALSE;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.refresh_inflation_metrics(3);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := TRUE;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_failed, '7e', 'anon chamando refresh_inflation_metrics recebe erro de permissão');

  v_failed := FALSE;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public._compute_inflation_kpi_payload('Nacional');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := TRUE;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_failed, '7f', 'anon chamando _compute_inflation_kpi_payload recebe erro de permissão');
END $$;

-- Cache table: readable by anon, not writable
DO $$
DECLARE v_can_write BOOLEAN;
BEGIN
  v_can_write := has_table_privilege('anon', 'public.inflation_kpi_cache', 'INSERT')
              OR has_table_privilege('authenticated', 'public.inflation_kpi_cache', 'INSERT')
              OR has_table_privilege('authenticated', 'public.inflation_kpi_cache', 'UPDATE');
  PERFORM pg_temp.assert(NOT v_can_write
    AND has_table_privilege('anon', 'public.inflation_kpi_cache', 'SELECT'),
    '7g', 'inflation_kpi_cache: leitura pública, escrita só pela função SECURITY DEFINER');
END $$;

-- Region listing returns a jsonb list (does not compute anything heavy)
DO $$
DECLARE v JSONB;
BEGIN
  PERFORM pg_temp.as_admin();
  v := public.refresh_inflation_kpi_cache();
  PERFORM pg_temp.assert(v -> 'regions' ? 'Nacional' AND v -> 'regions' ? 'TEST-Regiao',
    '7h', 'refresh_inflation_kpi_cache() só lista as regiões (jsonb)');
END $$;

ROLLBACK;  -- nothing from this script persists
