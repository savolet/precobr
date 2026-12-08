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

-- ===== T2 =====================================================================================
-- Domicilio, pessoas da casa, consentimento e visibilidade da nota. Usuarios FICTICIOS A, B, C
-- (auth.users dentro da transacao); ids trafegam entre os blocos via set_config('test.*').
DO $$
BEGIN
  INSERT INTO auth.users (id, email, aud, role, instance_id) VALUES
    ('00000000-0000-0000-0000-0000000002a1', 'test-t2-a@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000002b1', 'test-t2-b@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000002c1', 'test-t2-c@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000')
  ON CONFLICT (id) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.as_user(p_uid TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_uid), TRUE);
  PERFORM set_config('request.jwt.claim.sub', p_uid, TRUE);
END; $$;

-- 2.1 A cria domicilio e pessoas; B (outro domicilio) nao ve as pessoas de A
DO $$
DECLARE
  v_a  uuid := '00000000-0000-0000-0000-0000000002a1';
  v_b  uuid := '00000000-0000-0000-0000-0000000002b1';
  v_ha uuid; v_pa uuid; v_filho uuid; v_hb uuid; v_pb uuid;
  v_n_a int; v_n_b int; v_h_b int;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.households (nome, created_by) VALUES ('TEST Casa A', v_a) RETURNING id INTO v_ha;
  INSERT INTO public.household_people (household_id, user_id, apelido)
    VALUES (v_ha, v_a, 'TEST Adulto A') RETURNING id INTO v_pa;
  INSERT INTO public.household_people (household_id, apelido, menor, responsavel_person_id)
    VALUES (v_ha, 'TEST Filho', true, v_pa) RETURNING id INTO v_filho;
  SELECT count(*) INTO v_n_a FROM public.household_people WHERE household_id = v_ha;
  RESET ROLE;

  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.households (nome, created_by) VALUES ('TEST Casa B', v_b) RETURNING id INTO v_hb;
  INSERT INTO public.household_people (household_id, user_id, apelido)
    VALUES (v_hb, v_b, 'TEST Adulto B') RETURNING id INTO v_pb;
  SELECT count(*) INTO v_n_b FROM public.household_people WHERE household_id = v_ha;
  SELECT count(*) INTO v_h_b FROM public.households WHERE id = v_ha;
  RESET ROLE;

  PERFORM set_config('test.ha', v_ha::text, TRUE);
  PERFORM set_config('test.pa', v_pa::text, TRUE);
  PERFORM set_config('test.filho', v_filho::text, TRUE);
  PERFORM set_config('test.hb', v_hb::text, TRUE);
  PERFORM set_config('test.pb', v_pb::text, TRUE);

  PERFORM pg_temp.assert(v_n_a = 2, '2.1a', 'A ve as 2 pessoas do proprio domicilio (adulto + TEST Filho sem conta)');
  PERFORM pg_temp.assert(v_n_b = 0 AND v_h_b = 0, '2.1b', 'B (outro domicilio) nao ve o domicilio nem as pessoas de A');
END $$;

-- 2.2 nota importada por A com person_id = pessoa do domicilio de B -> excecao
DO $$
DECLARE v_msg text := '';
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, person_id)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000000000000', 'TEST Emitente',
            current_setting('test.pb')::uuid);
  EXCEPTION WHEN OTHERS THEN
    v_msg := SQLERRM;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_msg LIKE '%person_id fora do domicílio%', '2.2',
    format('person_id de outro domicilio e rejeitado (obtido: %s)', v_msg));
END $$;

-- 2.3 B sai da Casa B e e convidado para a Casa A; nota de A para a pessoa-B: visivel a A e B (apos aceitar), nao a C
DO $$
DECLARE
  v_a  uuid := '00000000-0000-0000-0000-0000000002a1';
  v_b  uuid := '00000000-0000-0000-0000-0000000002b1';
  v_c  uuid := '00000000-0000-0000-0000-0000000002c1';
  v_ha uuid := current_setting('test.ha')::uuid;
  v_pb2 uuid; v_nota uuid;
  v_forjado boolean := false;
  v_b_conv int; v_b_nota int; v_b_item int; v_b_upd int; v_a_nota int; v_c_nota int; v_c_item int;
BEGIN
  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.household_people WHERE id = current_setting('test.pb')::uuid;
  RESET ROLE;

  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  -- A nao pode cadastrar B ja "ativo" (so o proprio B aceita o convite)
  BEGIN
    INSERT INTO public.household_people (household_id, user_id, apelido, status)
    VALUES (v_ha, v_b, 'TEST Adulto B', 'ativo');
  EXCEPTION WHEN OTHERS THEN
    v_forjado := true;
  END;
  INSERT INTO public.household_people (household_id, user_id, apelido, status)
    VALUES (v_ha, v_b, 'TEST Adulto B', 'convidado') RETURNING id INTO v_pb2;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, person_id)
    VALUES (v_a, '00000000000000', 'TEST Emitente', v_pb2) RETURNING id INTO v_nota;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario)
    VALUES (v_nota, v_a, 'TEST Produto', 1.00);
  RESET ROLE;

  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_b_conv FROM public.nfe_imports WHERE id = v_nota;
  UPDATE public.household_people SET status = 'ativo' WHERE id = v_pb2;
  GET DIAGNOSTICS v_b_upd = ROW_COUNT;
  SELECT count(*) INTO v_b_nota FROM public.nfe_imports WHERE id = v_nota;
  SELECT count(*) INTO v_b_item FROM public.nfe_product_prices WHERE nfe_import_id = v_nota;
  RESET ROLE;

  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_a_nota FROM public.nfe_imports WHERE id = v_nota;
  RESET ROLE;

  PERFORM pg_temp.as_user(v_c::text);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c_nota FROM public.nfe_imports WHERE id = v_nota;
  SELECT count(*) INTO v_c_item FROM public.nfe_product_prices WHERE nfe_import_id = v_nota;
  RESET ROLE;

  PERFORM set_config('test.pb2', v_pb2::text, TRUE);
  PERFORM set_config('test.nota', v_nota::text, TRUE);

  PERFORM pg_temp.assert(v_forjado, '2.3a', 'criador do domicilio nao cadastra outro usuario ja como ativo');
  PERFORM pg_temp.assert(v_b_conv = 0, '2.3b', 'B ainda convidado nao ve a nota');
  PERFORM pg_temp.assert(v_b_upd = 1, '2.3c', 'B aceita o proprio convite (status ativo)');
  PERFORM pg_temp.assert(v_a_nota = 1 AND v_b_nota = 1 AND v_b_item = 1, '2.3d', 'nota e itens visiveis para A e para B');
  PERFORM pg_temp.assert(v_c_nota = 0 AND v_c_item = 0, '2.3e', 'terceiro C nao ve a nota nem os itens');
END $$;

-- 2.4 nfe_is_mine e false para C (e true para B, pessoa ativa da nota)
DO $$
DECLARE v_c boolean; v_b boolean;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  v_c := public.nfe_is_mine('00000000-0000-0000-0000-0000000002a1', current_setting('test.pb2')::uuid);
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  v_b := public.nfe_is_mine('00000000-0000-0000-0000-0000000002a1', current_setting('test.pb2')::uuid);
  RESET ROLE;
  PERFORM pg_temp.assert(v_c IS FALSE, '2.4a', 'nfe_is_mine = false para C');
  PERFORM pg_temp.assert(v_b IS TRUE, '2.4b', 'nfe_is_mine = true para B');
END $$;

-- 2.5 C nao consegue UPDATE nfe_imports SET person_id em nota de A (0 linhas)
DO $$
DECLARE v_n int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  UPDATE public.nfe_imports SET person_id = NULL WHERE id = current_setting('test.nota')::uuid;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RESET ROLE;
  PERFORM pg_temp.assert(v_n = 0, '2.5', 'C altera 0 linhas na nota de A');
END $$;

-- 2.6 importador e imutavel; membro nao forja nota "importada por" outro
DO $$
DECLARE v_upd boolean := false; v_ins boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.nfe_imports SET user_id = '00000000-0000-0000-0000-0000000002b1'
     WHERE id = current_setting('test.nota')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_upd := true;
  END;
  BEGIN
    INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000000000000', 'TEST Emitente');
  EXCEPTION WHEN insufficient_privilege THEN
    v_ins := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_upd, '2.6a', 'B nao troca o user_id (importador) da nota');
  PERFORM pg_temp.assert(v_ins, '2.6b', 'B nao insere nota com user_id de A');
END $$;

-- 2.7 consentimento: responsavel registra pelo menor; terceiro nao le nem grava
DO $$
DECLARE v_ok boolean := false; v_c_ins boolean := false; v_c_sel int; v_a_sel int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto)
  VALUES (current_setting('test.filho')::uuid, '00000000-0000-0000-0000-0000000002a1',
          'indices_precos', 'supermercado', 'TEST v1');
  SELECT count(*) INTO v_a_sel FROM public.user_consents WHERE person_id = current_setting('test.filho')::uuid;
  RESET ROLE;

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c_sel FROM public.user_consents WHERE person_id = current_setting('test.filho')::uuid;
  BEGIN
    INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto)
    VALUES (current_setting('test.filho')::uuid, '00000000-0000-0000-0000-0000000002c1',
            'indices_precos', 'supermercado', 'TEST v1');
  EXCEPTION WHEN insufficient_privilege THEN
    v_c_ins := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_a_sel = 1, '2.7a', 'responsavel (A) grava e le o consentimento do menor');
  PERFORM pg_temp.assert(v_c_sel = 0 AND v_c_ins, '2.7b', 'C nao le nem grava consentimento de pessoa alheia');
END $$;

-- 2.8 anon nao acessa as tabelas novas
DO $$
DECLARE v_negado boolean := false;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM count(*) FROM public.household_people;
  EXCEPTION WHEN insufficient_privilege THEN
    v_negado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_negado, '2.8', 'anon sem privilegio em household_people');
END $$;

ROLLBACK;
