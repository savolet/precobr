-- Acceptance tests: market segments (FICTITIOUS DATA ONLY, prefix TEST).
-- Run: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql
-- One transaction, ROLLED BACK at the end. Failure raises "FAIL n: ...". Later tasks append sections T2..T6.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.assert(p_ok BOOLEAN, p_n TEXT, p_msg TEXT) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL %: %', p_n, p_msg;
  END IF;
  RAISE NOTICE 'PASS %: %', p_n, p_msg;
END; $$;

-- ===== T1 =====================================================================================
-- 1.1 seeds and flags
DO $$
BEGIN
  PERFORM pg_temp.assert(
    (SELECT count(*) FROM public.market_segments
      WHERE (id, nome, ordem, ativo, sensivel, compartilhavel) IN (
        ('supermercado', 'Supermercado', 10, true, false, true),
        ('farmacia', 'Farmácia', 20, true, true, false),
        ('outros', 'Outros', 999, true, false, false))) = 3,
    '1.1', 'sementes supermercado/farmacia/outros com as flags corretas');
END $$;

-- 1.2 legacy backfill (robust to future real notes)
DO $$
BEGIN
  PERFORM pg_temp.assert(
    (SELECT count(*) FROM public.nfe_imports
      WHERE segmento_origem = 'legado' AND segmento <> 'supermercado') = 0,
    '1.2', 'toda nota legado e supermercado');
END $$;

-- 1.3 FK rejects unknown segment
DO $$
DECLARE v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.nfe_imports (emitente_cnpj, emitente_nome, segmento)
    VALUES ('00000000000000', 'TEST Emitente', 'inexistente');
  EXCEPTION WHEN foreign_key_violation THEN
    v_failed := true;
  END;
  PERFORM pg_temp.assert(v_failed, '1.3', 'segmento inexistente viola a FK');
END $$;

-- 1.4 non-admin authenticated cannot write market_segments (RLS)
DO $$
DECLARE v_failed boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-00000000bb01","role":"authenticated"}', TRUE);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000bb01', TRUE);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.market_segments (id, nome) VALUES ('test_seg', 'TEST Segmento');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_failed, '1.4', 'nao-admin nao escreve em market_segments (RLS)');
END $$;

ROLLBACK;
