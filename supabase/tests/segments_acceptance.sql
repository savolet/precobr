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

-- 1.3 FK rejects unknown segment (origem 'usuario': desde a T3 e o unico caminho em que o segmento informado e mantido)
DO $$
DECLARE v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.nfe_imports (emitente_cnpj, emitente_nome, segmento, segmento_origem)
    VALUES ('00000000000000', 'TEST Emitente', 'inexistente', 'usuario');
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

-- ----- T2 hardening (20261208111000): abuso por quem esta dentro do domicilio -----------------------
-- Estado aqui: Casa A = TEST Adulto A (A, ativo), TEST Filho (menor sem conta), TEST Adulto B (B, ativo); nota de A p/ B.

-- 2.9 criador nao revincula/desvincula/rebaixa a conta de outra pessoa
DO $$
DECLARE v_rebind boolean := false; v_clear boolean := false; v_demote boolean := false; v_uid uuid; v_st text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.household_people SET user_id = '00000000-0000-0000-0000-0000000002c1'
     WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_rebind := true;
  END;
  BEGIN
    UPDATE public.household_people SET user_id = NULL WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_clear := true;
  END;
  BEGIN
    UPDATE public.household_people SET status = 'convidado' WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_demote := true;
  END;
  RESET ROLE;
  SELECT user_id, status INTO v_uid, v_st FROM public.household_people WHERE id = current_setting('test.pb2')::uuid;
  PERFORM pg_temp.assert(v_rebind, '2.9a', 'criador nao troca o user_id da pessoa de B');
  PERFORM pg_temp.assert(v_clear, '2.9b', 'criador nao desvincula a conta de B');
  PERFORM pg_temp.assert(v_demote, '2.9c', 'criador nao rebaixa B para convidado');
  PERFORM pg_temp.assert(v_uid = '00000000-0000-0000-0000-0000000002b1' AND v_st = 'ativo', '2.9d',
    'linha de B intacta');
END $$;

-- 2.10 criador nao marca adulto com conta como menor nem consente por ele
DO $$
DECLARE v_menor boolean := false; v_cons boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.household_people SET menor = true, responsavel_person_id = current_setting('test.pa')::uuid
     WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_menor := true;
  END;
  BEGIN
    INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto)
    VALUES (current_setting('test.pb2')::uuid, '00000000-0000-0000-0000-0000000002a1',
            'indices_precos', 'farmacia', 'TEST v1');
  EXCEPTION WHEN insufficient_privilege THEN v_cons := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_menor, '2.10a', 'menor/responsavel bloqueado em pessoa com conta');
  PERFORM pg_temp.assert(v_cons, '2.10b', 'criador nao grava consentimento de adulto com conta');
END $$;

-- 2.11 membro nao muda de domicilio nem edita a propria linha alem de aceitar/sair
DO $$
DECLARE v_hc uuid; v_hop boolean := false; v_ap boolean := false; v_hh uuid;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.households (nome, created_by) VALUES ('TEST Casa C', '00000000-0000-0000-0000-0000000002c1')
    RETURNING id INTO v_hc;
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.household_people SET household_id = v_hc WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_hop := true;
  END;
  BEGIN
    UPDATE public.household_people SET apelido = 'TEST Outro' WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_ap := true;
  END;
  RESET ROLE;
  SELECT household_id INTO v_hh FROM public.household_people WHERE id = current_setting('test.pb2')::uuid;
  PERFORM pg_temp.assert(v_hop AND v_hh = current_setting('test.ha')::uuid, '2.11a', 'membro nao troca household_id');
  PERFORM pg_temp.assert(v_ap, '2.11b', 'membro so aceita o convite ou sai (nao edita a linha)');
END $$;

-- 2.12 item em nota alheia e troca de chave do item
DO $$
DECLARE v_c boolean := false; v_b boolean := false; v_key boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario)
    VALUES (current_setting('test.nota')::uuid, '00000000-0000-0000-0000-0000000002c1', 'TEST Intruso', 1.00);
  EXCEPTION WHEN insufficient_privilege THEN v_c := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario)
    VALUES (current_setting('test.nota')::uuid, '00000000-0000-0000-0000-0000000002b1', 'TEST Intruso', 1.00);
  EXCEPTION WHEN insufficient_privilege THEN v_b := true;
  END;
  BEGIN
    UPDATE public.nfe_product_prices SET user_id = '00000000-0000-0000-0000-0000000002b1'
     WHERE nfe_import_id = current_setting('test.nota')::uuid;
  EXCEPTION WHEN raise_exception THEN v_key := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_c, '2.12a', 'terceiro nao insere item em nota alheia');
  PERFORM pg_temp.assert(v_b, '2.12b', 'membro que ve a nota nao insere item nela');
  PERFORM pg_temp.assert(v_key, '2.12c', 'user_id do item e imutavel');
END $$;

-- 2.13 consentimento: so revogado_em muda, e revogacao nao se desfaz
DO $$
DECLARE v_col boolean := false; v_rev int; v_unrev boolean := false; v_seg text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.user_consents SET segmento = 'farmacia' WHERE person_id = current_setting('test.filho')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN v_col := true;
  END;
  UPDATE public.user_consents SET revogado_em = now() WHERE person_id = current_setting('test.filho')::uuid;
  GET DIAGNOSTICS v_rev = ROW_COUNT;
  BEGIN
    UPDATE public.user_consents SET revogado_em = NULL WHERE person_id = current_setting('test.filho')::uuid;
  EXCEPTION WHEN raise_exception THEN v_unrev := true;
  END;
  RESET ROLE;
  SELECT segmento INTO v_seg FROM public.user_consents WHERE person_id = current_setting('test.filho')::uuid;
  PERFORM pg_temp.assert(v_col AND v_seg = 'supermercado', '2.13a', 'colunas do consentimento nao sao reescritas');
  PERFORM pg_temp.assert(v_rev = 1, '2.13b', 'responsavel revoga (revogado_em)');
  PERFORM pg_temp.assert(v_unrev, '2.13c', 'revogacao nao pode ser desfeita');
END $$;

-- 2.14 convidado recusa o convite (DELETE) e nao edita nada alem de aceitar
DO $$
DECLARE v_pc uuid; v_edit boolean := false; v_del int; v_left int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_people (household_id, user_id, apelido, status)
    VALUES (current_setting('test.ha')::uuid, '00000000-0000-0000-0000-0000000002c1', 'TEST Adulto C', 'convidado')
    RETURNING id INTO v_pc;
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.household_people SET status = 'ativo', apelido = 'TEST Mudado' WHERE id = v_pc;
  EXCEPTION WHEN raise_exception THEN v_edit := true;
  END;
  DELETE FROM public.household_people WHERE id = v_pc;
  GET DIAGNOSTICS v_del = ROW_COUNT;
  RESET ROLE;
  SELECT count(*) INTO v_left FROM public.household_people WHERE id = v_pc;
  PERFORM pg_temp.assert(v_edit, '2.14a', 'convidado nao altera apelido ao aceitar');
  PERFORM pg_temp.assert(v_del = 1 AND v_left = 0, '2.14b', 'convidado recusa o convite (DELETE da propria linha)');
END $$;

-- 2.15 nota que o membro importa para si mesmo e invisivel ao criador do domicilio
DO $$
DECLARE v_nb uuid; v_a int; v_b int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, person_id)
    VALUES ('00000000-0000-0000-0000-0000000002b1', '00000000000000', 'TEST Emitente',
            current_setting('test.pb2')::uuid) RETURNING id INTO v_nb;
  SELECT count(*) INTO v_b FROM public.nfe_imports WHERE id = v_nb;
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_a FROM public.nfe_imports WHERE id = v_nb;
  RESET ROLE;
  PERFORM pg_temp.assert(v_b = 1 AND v_a = 0, '2.15', 'nota propria de B nao aparece para o criador A');
END $$;

-- 2.16 household_share: criador decide pela pessoa sem conta, nao pela pessoa com conta; terceiro nao ve
DO $$
DECLARE v_ok int; v_blocked boolean := false; v_c int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_share (person_id, segmento, compartilha)
    VALUES (current_setting('test.filho')::uuid, 'supermercado', true);
  GET DIAGNOSTICS v_ok = ROW_COUNT;
  BEGIN
    INSERT INTO public.household_share (person_id, segmento, compartilha)
      VALUES (current_setting('test.pb2')::uuid, 'farmacia', true);
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c FROM public.household_share WHERE person_id = current_setting('test.filho')::uuid;
  RESET ROLE;
  PERFORM pg_temp.assert(v_ok = 1, '2.16a', 'criador grava compartilhamento da pessoa sem conta');
  PERFORM pg_temp.assert(v_blocked, '2.16b', 'criador nao decide compartilhamento de adulto com conta');
  PERFORM pg_temp.assert(v_c = 0, '2.16c', 'terceiro nao ve o compartilhamento');
END $$;

-- ----- T2 fix 2 (20261208112000): sair do domicilio, consentimento forjado no INSERT ------------------

-- 2.17 criador nao vincula conta em pessoa sem conta nem muda household_id de outra pessoa
DO $$
DECLARE v_bind boolean := false; v_hop boolean := false; v_hc uuid; v_avo uuid; v_msg text := '';
BEGIN
  SELECT id INTO v_hc FROM public.households WHERE nome = 'TEST Casa C';
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  -- pessoa adulta sem conta (nao menor): isola a regra do user_id
  INSERT INTO public.household_people (household_id, apelido)
    VALUES (current_setting('test.ha')::uuid, 'TEST Avo') RETURNING id INTO v_avo;
  BEGIN
    UPDATE public.household_people SET user_id = '00000000-0000-0000-0000-0000000002c1' WHERE id = v_avo;
  EXCEPTION WHEN raise_exception THEN v_msg := SQLERRM;
  END;
  v_bind := v_msg LIKE 'user_id da pessoa%';
  BEGIN
    UPDATE public.household_people SET household_id = v_hc WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_hop := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_bind, '2.17a',
    format('criador nao vincula conta em adulto sem conta (TEST Avo) pela regra do user_id (obtido: %s)', v_msg));
  PERFORM pg_temp.assert(v_hop, '2.17b', 'criador nao muda household_id de outra pessoa');
END $$;

-- 2.18 consentimento INSERT: concedido_em e revogado_em sao forcados (nao da para retroagir)
DO $$
DECLARE v_id bigint; v_em timestamptz; v_rev timestamptz;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto,
                                    concedido_em, revogado_em)
  VALUES (current_setting('test.pb2')::uuid, '00000000-0000-0000-0000-0000000002b1',
          'indices_precos', 'supermercado', 'TEST v1', '2000-01-01', '2000-01-02')
  RETURNING id, concedido_em, revogado_em INTO v_id, v_em, v_rev;
  RESET ROLE;
  PERFORM set_config('test.cons_b', v_id::text, TRUE);
  PERFORM pg_temp.assert(v_em = now() AND v_rev IS NULL, '2.18',
    'INSERT forca concedido_em = now() e revogado_em = NULL');
END $$;

-- 2.19 B sai do domicilio: status 'saiu', consentimentos revogados, compartilhamentos apagados
DO $$
DECLARE v_n int; v_st text; v_uid uuid; v_rev timestamptz; v_sh int; v_hh int; v_nota int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_share (person_id, segmento, compartilha)
    VALUES (current_setting('test.pb2')::uuid, 'supermercado', true);
  UPDATE public.household_people SET user_id = NULL WHERE id = current_setting('test.pb2')::uuid;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  SELECT count(*) INTO v_hh FROM public.household_people WHERE household_id = current_setting('test.ha')::uuid;
  SELECT count(*) INTO v_nota FROM public.nfe_imports WHERE id = current_setting('test.nota')::uuid;
  RESET ROLE;
  SELECT status, user_id INTO v_st, v_uid FROM public.household_people WHERE id = current_setting('test.pb2')::uuid;
  SELECT revogado_em INTO v_rev FROM public.user_consents WHERE id = current_setting('test.cons_b')::bigint;
  SELECT count(*) INTO v_sh FROM public.household_share WHERE person_id = current_setting('test.pb2')::uuid;
  PERFORM pg_temp.assert(v_n = 1 AND v_st = 'saiu' AND v_uid IS NULL, '2.19a', 'sair: user_id NULL e status saiu');
  PERFORM pg_temp.assert(v_rev IS NOT NULL, '2.19b', 'sair revoga os consentimentos ativos da pessoa');
  PERFORM pg_temp.assert(v_sh = 0, '2.19c', 'sair apaga os compartilhamentos da pessoa');
  PERFORM pg_temp.assert(v_hh = 0 AND v_nota = 0, '2.19d', 'ex-membro nao ve mais o domicilio nem a nota de A');
END $$;

-- 2.20 linha 'saiu' congelada: criador nao assume a pessoa (menor/responsavel/apelido/consentimento/compartilhamento)
DO $$
DECLARE v_menor boolean := false; v_ap boolean := false; v_cons boolean := false; v_sh boolean := false;
        v_del int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.household_people SET menor = true, responsavel_person_id = current_setting('test.pa')::uuid
     WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_menor := true;
  END;
  BEGIN
    UPDATE public.household_people SET apelido = 'TEST Outro' WHERE id = current_setting('test.pb2')::uuid;
  EXCEPTION WHEN raise_exception THEN v_ap := true;
  END;
  BEGIN
    INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto)
    VALUES (current_setting('test.pb2')::uuid, '00000000-0000-0000-0000-0000000002a1',
            'indices_precos', 'farmacia', 'TEST v1');
  EXCEPTION WHEN insufficient_privilege THEN v_cons := true;
  END;
  BEGIN
    INSERT INTO public.household_share (person_id, segmento, compartilha)
      VALUES (current_setting('test.pb2')::uuid, 'farmacia', true);
  EXCEPTION WHEN insufficient_privilege THEN v_sh := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_menor, '2.20a', 'criador nao marca menor/responsavel em linha saiu');
  PERFORM pg_temp.assert(v_ap, '2.20b', 'criador nao edita apelido de linha saiu');
  PERFORM pg_temp.assert(v_cons, '2.20c', 'criador nao consente por linha saiu');
  PERFORM pg_temp.assert(v_sh, '2.20d', 'criador nao grava compartilhamento de linha saiu');
END $$;

-- 2.21 ex-membro ainda le o consentimento que concedeu e ve a revogacao
DO $$
DECLARE v_n int; v_rev timestamptz; v_upd int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002b1');
  SET LOCAL ROLE authenticated;
  SELECT count(*), max(revogado_em) INTO v_n, v_rev FROM public.user_consents
   WHERE id = current_setting('test.cons_b')::bigint;
  UPDATE public.user_consents SET revogado_em = revogado_em WHERE id = current_setting('test.cons_b')::bigint;
  GET DIAGNOSTICS v_upd = ROW_COUNT;
  RESET ROLE;
  PERFORM pg_temp.assert(v_n = 1 AND v_rev IS NOT NULL, '2.21a', 'ex-membro le o proprio consentimento revogado');
  PERFORM pg_temp.assert(v_upd = 1, '2.21b', 'ex-membro alcanca o consentimento para revogar (UPDATE revogado_em)');
END $$;

-- 2.21c nota nao pode ser atribuida a pessoa que saiu
DO $$
DECLARE v_msg text := '';
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, person_id)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000000000000', 'TEST Emitente',
            current_setting('test.pb2')::uuid);
  EXCEPTION WHEN raise_exception THEN v_msg := SQLERRM;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_msg LIKE '%person_id fora do domicílio%', '2.21c',
    format('nota para pessoa saiu e rejeitada (obtido: %s)', v_msg));
END $$;

-- 2.22 so o criador apaga a linha 'saiu'
DO $$
DECLARE v_del int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  DELETE FROM public.household_people WHERE id = current_setting('test.pb2')::uuid;
  GET DIAGNOSTICS v_del = ROW_COUNT;
  RESET ROLE;
  PERFORM pg_temp.assert(v_del = 1, '2.22', 'criador apaga a linha saiu');
END $$;

-- ----- T2 fix 3 (20261208113000): responsavel sai; importador precisa estar ativo ---------------------
-- Casa C: C (criador, ativo), B convidado -> ativo, 'TEST Filho C' (menor sem conta, responsavel = B).
DO $$
DECLARE
  v_b  uuid := '00000000-0000-0000-0000-0000000002b1';
  v_c  uuid := '00000000-0000-0000-0000-0000000002c1';
  v_hc uuid; v_pc uuid; v_pbc uuid; v_fc uuid; v_cons bigint;
  v_msg text := ''; v_rev timestamptz; v_resp uuid; v_ap int; v_apelido text;
BEGIN
  SELECT id INTO v_hc FROM public.households WHERE nome = 'TEST Casa C';
  PERFORM pg_temp.as_user(v_c::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_people (household_id, user_id, apelido)
    VALUES (v_hc, v_c, 'TEST Adulto C') RETURNING id INTO v_pc;
  INSERT INTO public.household_people (household_id, user_id, apelido, status)
    VALUES (v_hc, v_b, 'TEST Adulto B', 'convidado') RETURNING id INTO v_pbc;
  RESET ROLE;

  -- 2.23 convidado (ainda nao ativo) nao atribui nota a pessoa do domicilio
  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, person_id)
    VALUES (v_b, '00000000000000', 'TEST Emitente', v_pc);
  EXCEPTION WHEN raise_exception THEN v_msg := SQLERRM;
  END;
  UPDATE public.household_people SET status = 'ativo' WHERE id = v_pbc;
  RESET ROLE;
  PERFORM pg_temp.assert(v_msg LIKE '%person_id fora do domicílio%', '2.23',
    format('importador convidado (nao ativo) e rejeitado (obtido: %s)', v_msg));

  PERFORM pg_temp.as_user(v_c::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_people (household_id, apelido, menor, responsavel_person_id)
    VALUES (v_hc, 'TEST Filho C', true, v_pbc) RETURNING id INTO v_fc;
  RESET ROLE;

  -- 2.24 B (responsavel) consente pelo Filho C e sai: consentimento revogado, ponteiro limpo, criador volta a editar
  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.user_consents (person_id, concedido_por_user_id, finalidade, segmento, versao_texto)
    VALUES (v_fc, v_b, 'indices_precos', 'supermercado', 'TEST v1') RETURNING id INTO v_cons;
  UPDATE public.household_people SET user_id = NULL WHERE id = v_pbc;
  RESET ROLE;

  PERFORM pg_temp.as_user(v_c::text);
  SET LOCAL ROLE authenticated;
  UPDATE public.household_people SET apelido = 'TEST Filho C2' WHERE id = v_fc;
  GET DIAGNOSTICS v_ap = ROW_COUNT;
  RESET ROLE;

  SELECT revogado_em INTO v_rev FROM public.user_consents WHERE id = v_cons;
  SELECT responsavel_person_id, apelido INTO v_resp, v_apelido FROM public.household_people WHERE id = v_fc;
  PERFORM pg_temp.assert(v_rev IS NOT NULL, '2.24a', 'responsavel sai: consentimento que concedeu pelo menor e revogado');
  PERFORM pg_temp.assert(v_resp IS NULL, '2.24b', 'responsavel sai: responsavel_person_id do menor fica NULL');
  PERFORM pg_temp.assert(v_ap = 1 AND v_apelido = 'TEST Filho C2', '2.24c', 'criador volta a editar a linha do menor');
END $$;

-- ===== T3 =====================================================================================
-- Classificacao automatica (regras 0-3) e correcao pelo usuario. Usuarios FICTICIOS A e C da secao T2.
-- CNPJs ficticios com raizes 0000000x (nenhuma em nfe_rede_map); ids trafegam via set_config('test.*').

-- 3.1 fantasia TEST DROGARIA X -> farmacia/nome (trigger BEFORE INSERT, regra 2)
DO $$
DECLARE v_id uuid; v_seg text; v_ori text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, emitente_fantasia)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000001000000', 'TEST Comercio Ltda', 'TEST DROGARIA X')
    RETURNING id, segmento, segmento_origem INTO v_id, v_seg, v_ori;
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'farmacia' AND v_ori = 'nome', '3.1',
    format('fantasia TEST DROGARIA X nasce farmacia/nome (obtido: %s/%s)', v_seg, v_ori));
END $$;

-- 3.2 loja sem regra, 60% do valor em NCM 30049099 (decisivo) -> classify_nfe_segment = farmacia/itens
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_id uuid; v_ret text; v_seg0 text; v_ori0 text;
        v_seg text; v_ori text;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00000002000000', 'TEST Loja Y') RETURNING id, segmento, segmento_origem INTO v_id, v_seg0, v_ori0;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm)
    VALUES (v_id, v_a, 'TEST Remedio', 60.00, 60.00, '3004.90.99'),
           (v_id, v_a, 'TEST Pote', 40.00, 40.00, '39241000');
  v_ret := public.classify_nfe_segment(v_id);
  SELECT segmento, segmento_origem INTO v_seg, v_ori FROM public.nfe_imports WHERE id = v_id;
  RESET ROLE;
  PERFORM set_config('test.n32', v_id::text, TRUE);
  PERFORM pg_temp.assert(v_seg0 = 'outros' AND v_ori0 = 'padrao', '3.2a',
    format('loja sem regra nasce outros/padrao (obtido: %s/%s)', v_seg0, v_ori0));
  PERFORM pg_temp.assert(v_ret = 'farmacia' AND v_seg = 'farmacia' AND v_ori = 'itens', '3.2b',
    format('60%% NCM 3004 -> farmacia/itens (obtido: %s, %s/%s)', v_ret, v_seg, v_ori));
END $$;

-- 3.3 loja sem regra, 70% em NCM 33061000 + 96190000 (nao decisivos) -> continua outros
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_id uuid; v_ret text; v_seg text; v_ori text;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00000003000000', 'TEST Loja W') RETURNING id INTO v_id;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm)
    VALUES (v_id, v_a, 'TEST Creme dental', 40.00, 40.00, '33061000'),
           (v_id, v_a, 'TEST Fralda', 30.00, 30.00, '96190000'),
           (v_id, v_a, 'TEST Pote', 30.00, 30.00, '39241000');
  v_ret := public.classify_nfe_segment(v_id);
  SELECT segmento, segmento_origem INTO v_seg, v_ori FROM public.nfe_imports WHERE id = v_id;
  RESET ROLE;
  PERFORM pg_temp.assert(v_ret = 'outros' AND v_seg = 'outros' AND v_ori = 'padrao', '3.3',
    format('NCMs nao decisivos nao decidem segmento (obtido: %s, %s/%s)', v_ret, v_seg, v_ori));
END $$;

-- 3.4 nota sem NCM em nenhum item -> classify_nfe_segment devolve outros sem erro
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_id uuid; v_ret text;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00.000.004/0001-00', 'TEST Loja V') RETURNING id INTO v_id;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm)
    VALUES (v_id, v_a, 'TEST Item sem NCM', 5.00, 5.00, NULL),
           (v_id, v_a, 'TEST Item NCM vazio', 5.00, 5.00, '');
  v_ret := public.classify_nfe_segment(v_id);
  RESET ROLE;
  PERFORM set_config('test.n34', v_id::text, TRUE);
  PERFORM pg_temp.assert(v_ret = 'outros', '3.4', format('sem NCM -> outros sem erro (obtido: %s)', v_ret));
END $$;

-- 3.5 set_my_nfe_segment -> supermercado/usuario; classify_nfe_segment de novo nao desfaz
DO $$
DECLARE v_id uuid := current_setting('test.n34')::uuid; v_seg text; v_ori text; v_ret text; v_seg2 text; v_ori2 text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  PERFORM public.set_my_nfe_segment(v_id, 'supermercado');
  SELECT segmento, segmento_origem INTO v_seg, v_ori FROM public.nfe_imports WHERE id = v_id;
  v_ret := public.classify_nfe_segment(v_id);
  SELECT segmento, segmento_origem INTO v_seg2, v_ori2 FROM public.nfe_imports WHERE id = v_id;
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'supermercado' AND v_ori = 'usuario', '3.5a',
    format('correcao grava supermercado/usuario (obtido: %s/%s)', v_seg, v_ori));
  PERFORM pg_temp.assert(v_ret = 'supermercado' AND v_seg2 = 'supermercado' AND v_ori2 = 'usuario', '3.5b',
    format('classify nao desfaz a correcao (obtido: %s, %s/%s)', v_ret, v_seg2, v_ori2));
END $$;

-- 3.6 nova nota do mesmo CNPJ raiz, mesmo usuario -> nasce supermercado/usuario (regra 0)
DO $$
DECLARE v_seg text; v_ori text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000004000299', 'TEST Loja V filial')
    RETURNING segmento, segmento_origem INTO v_seg, v_ori;
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'supermercado' AND v_ori = 'usuario', '3.6',
    format('regra pessoal da loja vale para a nova nota (obtido: %s/%s)', v_seg, v_ori));
END $$;

-- 3.7 C (terceiro) nao corrige nem classifica nota de A; nao ve a regra pessoal de A; nota de C nao herda a regra de A
DO $$
DECLARE v_set boolean := false; v_cls boolean := false; v_rules int; v_seg text; v_ori text; v_seg_a text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.set_my_nfe_segment(current_setting('test.n32')::uuid, 'supermercado');
  EXCEPTION WHEN OTHERS THEN v_set := true;
  END;
  BEGIN
    PERFORM public.classify_nfe_segment(current_setting('test.n32')::uuid);
  EXCEPTION WHEN OTHERS THEN v_cls := true;
  END;
  SELECT count(*) INTO v_rules FROM public.user_store_segments;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES ('00000000-0000-0000-0000-0000000002c1', '00000004000399', 'TEST Loja V outra')
    RETURNING segmento, segmento_origem INTO v_seg, v_ori;
  RESET ROLE;
  SELECT segmento INTO v_seg_a FROM public.nfe_imports WHERE id = current_setting('test.n32')::uuid;
  PERFORM pg_temp.assert(v_set AND v_seg_a = 'farmacia', '3.7a', 'C nao corrige o segmento da nota de A');
  PERFORM pg_temp.assert(v_cls, '3.7b', 'C nao classifica nota de A');
  PERFORM pg_temp.assert(v_rules = 0, '3.7c', 'C nao ve user_store_segments de A');
  PERFORM pg_temp.assert(v_seg = 'outros' AND v_ori = 'padrao', '3.7d',
    format('regra pessoal de A nao vale para C (obtido: %s/%s)', v_seg, v_ori));
END $$;

-- 3.8 segmento inexistente -> excecao
DO $$
DECLARE v_failed boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.set_my_nfe_segment(current_setting('test.n34')::uuid, 'inexistente');
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_failed, '3.8', 'segmento inexistente e rejeitado');
END $$;

-- 3.9 relatorio de divergencias: so admin; anon nao executa as RPCs
DO $$
DECLARE v_user boolean := false; v_anon boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM count(*) FROM public.segment_divergence_report();
  EXCEPTION WHEN OTHERS THEN v_user := true;
  END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.set_my_nfe_segment(current_setting('test.n34')::uuid, 'supermercado');
  EXCEPTION WHEN insufficient_privilege THEN v_anon := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_user, '3.9a', 'usuario comum nao roda segment_divergence_report');
  PERFORM pg_temp.assert(v_anon, '3.9b', 'anon nao executa set_my_nfe_segment');
END $$;

-- 3.10 origem forjada no INSERT (ex.: 'legado'/'itens') e reclassificada pelo trigger; 'usuario' explicito e mantido
DO $$
DECLARE v_seg text; v_ori text; v_seg2 text; v_ori2 text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, emitente_fantasia, segmento, segmento_origem)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000005000000', 'TEST Comercio', 'TEST Drogaria Z',
            'supermercado', 'legado')
    RETURNING segmento, segmento_origem INTO v_seg, v_ori;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, emitente_fantasia, segmento, segmento_origem)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000006000000', 'TEST Comercio', 'TEST Drogaria Q',
            'outros', 'usuario')
    RETURNING segmento, segmento_origem INTO v_seg2, v_ori2;
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'farmacia' AND v_ori = 'nome', '3.10a',
    format('origem legado forjada e reclassificada (obtido: %s/%s)', v_seg, v_ori));
  PERFORM pg_temp.assert(v_seg2 = 'outros' AND v_ori2 = 'usuario', '3.10b',
    format('origem usuario informada e mantida (obtido: %s/%s)', v_seg2, v_ori2));
END $$;

-- ----- T3 fix 1 (20261208121000): regex invalido em segment_name_rules nao bloqueia importacao ----------------

-- 3.11 regra com padrao '(' e rejeitada na escrita (INSERT e UPDATE)
DO $$
DECLARE v_ins text := ''; v_upd text := '';
BEGIN
  BEGIN
    INSERT INTO public.segment_name_rules (segmento, pattern, prioridade) VALUES ('outros', '(', 1);
  EXCEPTION WHEN OTHERS THEN v_ins := SQLERRM;
  END;
  BEGIN
    UPDATE public.segment_name_rules SET pattern = '(' WHERE segmento = 'supermercado';
  EXCEPTION WHEN OTHERS THEN v_upd := SQLERRM;
  END;
  PERFORM pg_temp.assert(v_ins LIKE 'padrão de regex inválido%', '3.11a',
    format('INSERT com padrao invalido rejeitado (obtido: %s)', v_ins));
  PERFORM pg_temp.assert(v_upd LIKE 'padrão de regex inválido%', '3.11b',
    format('UPDATE para padrao invalido rejeitado (obtido: %s)', v_upd));
END $$;

-- 3.12 padrao invalido que escapou da validacao (trigger desligado so nesta transacao) nao bloqueia o INSERT da nota
ALTER TABLE public.segment_name_rules DISABLE TRIGGER segment_name_rules_validate;
INSERT INTO public.segment_name_rules (segmento, pattern, prioridade) VALUES ('supermercado', '(', 1);
ALTER TABLE public.segment_name_rules ENABLE TRIGGER segment_name_rules_validate;
DO $$
DECLARE v_seg text; v_ori text; v_seg2 text; v_ori2 text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000007000000', 'TEST Loja U')
    RETURNING segmento, segmento_origem INTO v_seg, v_ori;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, emitente_fantasia)
    VALUES ('00000000-0000-0000-0000-0000000002a1', '00000008000000', 'TEST Comercio', 'TEST Drogaria T')
    RETURNING segmento, segmento_origem INTO v_seg2, v_ori2;
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'outros' AND v_ori = 'padrao', '3.12a',
    format('regex invalido e ignorado: nota cai em outros/padrao (obtido: %s/%s)', v_seg, v_ori));
  PERFORM pg_temp.assert(v_seg2 = 'farmacia' AND v_ori2 = 'nome', '3.12b',
    format('regras validas seguintes continuam valendo (obtido: %s/%s)', v_seg2, v_ori2));
END $$;

ROLLBACK;
