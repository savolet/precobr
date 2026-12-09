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

-- 1.3 FK rejects unknown segment. Desde a T6 o INSERT sempre reclassifica (o cliente nao escolhe o segmento) e o
--     authenticated nao tem UPDATE na coluna; a FK e exercida pelo dono (postgres) num UPDATE direto.
DO $$
DECLARE v_failed boolean := false; v_id uuid;
BEGIN
  INSERT INTO public.nfe_imports (emitente_cnpj, emitente_nome)
  VALUES ('00000000000000', 'TEST Emitente') RETURNING id INTO v_id;
  BEGIN
    UPDATE public.nfe_imports SET segmento = 'inexistente' WHERE id = v_id;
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

-- 3.10 origem forjada no INSERT (ex.: 'legado'/'itens') e reclassificada pelo trigger; desde a T6 'usuario' informado
--      pelo cliente tambem e ignorado (o cliente nao escolhe o segmento ao nascer; correcao so via set_my_nfe_segment)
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
  PERFORM pg_temp.assert(v_seg2 = 'farmacia' AND v_ori2 = 'nome', '3.10b',
    format('origem usuario informada pelo cliente e ignorada (obtido: %s/%s)', v_seg2, v_ori2));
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

-- ===== T6 =====================================================================================
-- Agregados so com segmentos compartilhaveis; admin sem itens sensiveis de terceiros; segmento so muda pela RPC.
-- Admin X FICTICIO (user_profiles.role = 'admin'); redes FICTICIAS em nfe_rede_map: raiz 00000009 (segmento farmacia)
-- e 00000010 (segmento supermercado), so dentro desta transacao. product_key dos itens = 'cod:TEST-T6-*'.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, aud, role, instance_id) VALUES
    ('00000000-0000-0000-0000-0000000006a1', 'test-t6-x@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000')
  ON CONFLICT (id) DO NOTHING;
  -- sem JWT: o gatilho de protecao de papel trata como contexto de servico
  PERFORM set_config('request.jwt.claims', '', TRUE);
  PERFORM set_config('request.jwt.claim.sub', '', TRUE);
  INSERT INTO public.user_profiles (id, email, full_name, role)
    VALUES ('00000000-0000-0000-0000-0000000006a1', 'test-t6-x@example.invalid', 'TEST Admin X', 'viewer')
  ON CONFLICT (id) DO NOTHING;
  UPDATE public.user_profiles SET role = 'admin', is_active = true WHERE id = '00000000-0000-0000-0000-0000000006a1';
  INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id, segmento) VALUES
    ('00000009', 'TEST Rede Farmacia', NULL, 'farmacia'),
    ('00000010', 'TEST Rede Mercado', NULL, 'supermercado');
END $$;

-- 6.1 admin X nao ve os itens da nota de farmacia de A, mas ve o cabecalho
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_id uuid; v_itens int; v_cab int;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00000009000100', 'TEST Comercio') RETURNING id INTO v_id;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, ncm, codigo_produto,
                                         unidade, data_emissao, emitente_cnpj)
    VALUES (v_id, v_a, 'TEST Remedio A', 10.00, '30049099', 'TEST-T6-REM-A', 'UN', now(), '00000009000100');
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_itens FROM public.nfe_product_prices WHERE nfe_import_id = v_id;
  SELECT count(*) INTO v_cab FROM public.nfe_imports WHERE id = v_id;
  RESET ROLE;
  PERFORM set_config('test.n61', v_id::text, TRUE);
  PERFORM pg_temp.assert(v_itens = 0, '6.1a', format('admin nao ve itens da farmacia de A (obtido: %s)', v_itens));
  PERFORM pg_temp.assert(v_cab = 1, '6.1b', format('admin ve o cabecalho (suporte) (obtido: %s)', v_cab));
END $$;

-- 6.2 admin X ve os itens da PROPRIA nota de farmacia; X tambem importa uma nota de supermercado
DO $$
DECLARE v_x uuid := '00000000-0000-0000-0000-0000000006a1'; v_far uuid; v_sup uuid; v_n int;
        v_seg_far text; v_seg_sup text;
BEGIN
  PERFORM pg_temp.as_user(v_x::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_x, '00000009000200', 'TEST Comercio') RETURNING id, segmento INTO v_far, v_seg_far;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, ncm, codigo_produto,
                                         unidade, data_emissao, emitente_cnpj)
    VALUES (v_far, v_x, 'TEST BANANA PRATA', 6.00, '08039000', 'TEST-T6-BAN-FAR', 'KG', now(), '00000009000200'),
           (v_far, v_x, 'TEST Remedio X',     20.00, '30049099', 'TEST-T6-REM-FAR', 'UN', now(), '00000009000200');
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_x, '00000010000100', 'TEST Comercio') RETURNING id, segmento INTO v_sup, v_seg_sup;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, ncm, codigo_produto,
                                         unidade, data_emissao, emitente_cnpj)
    VALUES (v_sup, v_x, 'TEST BANANA NANICA', 5.00, '08039000', 'TEST-T6-BAN-SUP', 'KG', now(), '00000010000100'),
           (v_sup, v_x, 'TEST Dipirona',      8.00, '3004.90.99', 'TEST-T6-REM-SUP', 'UN', now(), '00000010000100');
  SELECT count(*) INTO v_n FROM public.nfe_product_prices WHERE nfe_import_id = v_far;
  RESET ROLE;
  PERFORM set_config('test.n6far', v_far::text, TRUE);
  PERFORM set_config('test.n6sup', v_sup::text, TRUE);
  PERFORM pg_temp.assert(v_seg_far = 'farmacia' AND v_seg_sup = 'supermercado', '6.2a',
    format('fixtures: notas de X nascem farmacia e supermercado (obtido: %s, %s)', v_seg_far, v_seg_sup));
  PERFORM pg_temp.assert(v_n = 2, '6.2b', format('admin ve os itens da propria nota de farmacia (obtido: %s)', v_n));
END $$;

-- 6.3 refresh_price_observations (como admin X): nada de farmacia nem de NCM 3004 em nota de supermercado
DO $$
DECLARE v_bad int; v_ok int; v_res jsonb;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  v_res := public.refresh_price_observations();
  RESET ROLE;
  SELECT count(*) INTO v_bad FROM public.price_observations
   WHERE source = 'nfe' AND product_key IN ('cod:TEST-T6-BAN-FAR', 'cod:TEST-T6-REM-FAR', 'cod:TEST-T6-REM-SUP');
  SELECT count(*) INTO v_ok FROM public.price_observations
   WHERE source = 'nfe' AND product_key = 'cod:TEST-T6-BAN-SUP';
  PERFORM pg_temp.assert(v_bad = 0, '6.3a',
    format('nenhuma observacao nfe de item de farmacia ou NCM 3004 (obtido: %s)', v_bad));
  PERFORM pg_temp.assert(v_ok = 1, '6.3b', format('item compartilhavel de supermercado entra (obtido: %s)', v_ok));
END $$;

-- 6.4 nota de supermercado movida para outros (RPC) -> itens herdam o segmento e as linhas nfe dela somem no refresh
DO $$
DECLARE v_sup uuid := current_setting('test.n6sup')::uuid; v_seg_it int; v_n int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  PERFORM public.set_my_nfe_segment(v_sup, 'outros');
  PERFORM public.refresh_price_observations();
  RESET ROLE;
  SELECT count(*) INTO v_seg_it FROM public.nfe_product_prices WHERE nfe_import_id = v_sup AND segmento = 'outros';
  SELECT count(*) INTO v_n FROM public.price_observations
   WHERE source = 'nfe' AND product_key = 'cod:TEST-T6-BAN-SUP';
  PERFORM pg_temp.assert(v_seg_it = 2, '6.4a', format('itens herdam o segmento da nota (obtido: %s de 2)', v_seg_it));
  PERFORM pg_temp.assert(v_n = 0, '6.4b', format('linhas nfe da nota movida somem (obtido: %s)', v_n));
END $$;

-- 6.5 refresh_cesta_nfe_prices ignora banana de farmacia; banana de supermercado volta quando a nota volta
DO $$
DECLARE v_far int; v_sup0 int; v_sup1 int;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  PERFORM public.refresh_cesta_nfe_prices();
  RESET ROLE;
  SELECT count(*) INTO v_far FROM public.cesta_basica_nfe_prices WHERE cnpj_root = '00000009';
  SELECT count(*) INTO v_sup0 FROM public.cesta_basica_nfe_prices WHERE cnpj_root = '00000010';
  -- a tabela temporaria do refresh so cai no COMMIT; segunda chamada na mesma transacao precisa remove-la
  DROP TABLE IF EXISTS tmp_nfe_cesta;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  PERFORM public.set_my_nfe_segment(current_setting('test.n6sup')::uuid, 'supermercado');
  PERFORM public.refresh_cesta_nfe_prices();
  RESET ROLE;
  SELECT count(*) INTO v_sup1 FROM public.cesta_basica_nfe_prices WHERE cnpj_root = '00000010' AND item_id = 'cb-banana';
  PERFORM pg_temp.assert(v_far = 0, '6.5a', format('cesta ignora item de farmacia (obtido: %s)', v_far));
  PERFORM pg_temp.assert(v_sup0 = 0, '6.5b', format('cesta ignora nota movida para outros (obtido: %s)', v_sup0));
  PERFORM pg_temp.assert(v_sup1 = 1, '6.5c', format('banana de supermercado entra na cesta (obtido: %s)', v_sup1));
END $$;

-- 6.6 cliente nao muda o segmento por UPDATE direto (nota nem item); nao escolhe o segmento do item no INSERT
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_nota boolean := false; v_ori boolean := false;
        v_item boolean := false; v_seg text; v_iseg text;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.nfe_imports SET segmento = 'supermercado' WHERE id = current_setting('test.n61')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN v_nota := true;
  END;
  BEGIN
    UPDATE public.nfe_imports SET segmento_origem = 'usuario' WHERE id = current_setting('test.n61')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN v_ori := true;
  END;
  BEGIN
    UPDATE public.nfe_product_prices SET segmento = 'supermercado' WHERE nfe_import_id = current_setting('test.n61')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN v_item := true;
  END;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, segmento)
    VALUES (current_setting('test.n61')::uuid, v_a, 'TEST Forjado', 1.00, 'supermercado')
    RETURNING segmento INTO v_iseg;
  RESET ROLE;
  SELECT segmento INTO v_seg FROM public.nfe_imports WHERE id = current_setting('test.n61')::uuid;
  PERFORM pg_temp.assert(v_nota AND v_ori AND v_seg = 'farmacia', '6.6a',
    'UPDATE direto de segmento/segmento_origem da nota e negado');
  PERFORM pg_temp.assert(v_item, '6.6b', 'UPDATE direto do segmento do item e negado');
  PERFORM pg_temp.assert(v_iseg = 'farmacia', '6.6c',
    format('segmento do item vem da nota, nao do cliente (obtido: %s)', v_iseg));
END $$;

-- 6.7 is_shareable_item: flag do segmento + NCM 3003-3006 (so digitos)
DO $$
BEGIN
  PERFORM pg_temp.assert(public.is_shareable_item('supermercado', '08039000'), '6.7a', 'supermercado + NCM comum');
  PERFORM pg_temp.assert(NOT public.is_shareable_item('supermercado', '3004.90.99'), '6.7b', 'NCM 3004 com pontos');
  PERFORM pg_temp.assert(NOT public.is_shareable_item('supermercado', '30061000'), '6.7c', 'NCM 3006');
  PERFORM pg_temp.assert(NOT public.is_shareable_item('farmacia', '08039000'), '6.7d', 'segmento nao compartilhavel');
  PERFORM pg_temp.assert(NOT public.is_shareable_item('outros', NULL), '6.7e', 'outros nao e compartilhavel');
  PERFORM pg_temp.assert(NOT coalesce(public.is_shareable_item(NULL, '08039000'), true), '6.7f', 'segmento nulo');
  PERFORM pg_temp.assert(public.is_shareable_item('supermercado', NULL), '6.7g', 'supermercado sem NCM');
END $$;

-- 6.8 RPCs de segmento sao SECURITY DEFINER (unico caminho de escrita) e continuam negando nota alheia
DO $$
DECLARE v_def int; v_c boolean := false;
BEGIN
  SELECT count(*) INTO v_def FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace AND prosecdef
     AND proname IN ('set_my_nfe_segment', 'classify_nfe_segment');
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.set_my_nfe_segment(current_setting('test.n61')::uuid, 'supermercado');
  EXCEPTION WHEN insufficient_privilege THEN v_c := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_def = 2, '6.8a', format('set_my/classify SECURITY DEFINER (obtido: %s de 2)', v_def));
  PERFORM pg_temp.assert(v_c, '6.8b', 'C nao corrige a nota de farmacia de A');
END $$;

-- 6.9 nota de A que escapou da classificacao (outros/padrao; raiz FICTICIA 00000011 sem regra), com item NCM 3004,
--     item comum e item SEM NCM (caso PDF). Regra (20261209110000, negar por padrao): admin le itens de terceiros SO
--     em segmento compartilhavel e sem NCM de medicamento. X continua lendo os PROPRIOS itens 3004.
--     Nota de supermercado de A (raiz FICTICIA 00000012, nome casa 'supermerc'): admin le o item comum, nao o remedio.
DO $$
DECLARE v_a uuid := '00000000-0000-0000-0000-0000000002a1'; v_id uuid; v_seg text; v_ori text;
        v_sup uuid; v_sseg text;
        v_med int; v_ban int; v_own int; v_pdf int; v_supc int; v_supm int;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00000011000100', 'TEST Comercio') RETURNING id, segmento, segmento_origem INTO v_id, v_seg, v_ori;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, ncm, codigo_produto,
                                         unidade, data_emissao, emitente_cnpj)
    VALUES (v_id, v_a, 'TEST Remedio Outros', 10.00, '3004.90.99', 'TEST-T6-REM-OUT', 'UN', now(), '00000011000100'),
           (v_id, v_a, 'TEST BANANA OUTROS',  20.00, '08039000',   'TEST-T6-BAN-OUT', 'KG', now(), '00000011000100'),
           (v_id, v_a, 'TEST Item PDF',        5.00, NULL,         'TEST-T6-PDF-OUT', 'UN', now(), '00000011000100');
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome)
    VALUES (v_a, '00000012000100', 'TEST SUPERMERCADO FICTICIO') RETURNING id, segmento INTO v_sup, v_sseg;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, ncm, codigo_produto,
                                         unidade, data_emissao, emitente_cnpj)
    VALUES (v_sup, v_a, 'TEST ARROZ SUP',     7.00, '10063021',   'TEST-T6-ARR-SUP2', 'KG', now(), '00000012000100'),
           (v_sup, v_a, 'TEST Remedio Sup2',  9.00, '30049099',   'TEST-T6-REM-SUP2', 'UN', now(), '00000012000100');
  RESET ROLE;
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000006a1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_med FROM public.nfe_product_prices
   WHERE nfe_import_id = v_id AND codigo_produto = 'TEST-T6-REM-OUT';
  SELECT count(*) INTO v_ban FROM public.nfe_product_prices
   WHERE nfe_import_id = v_id AND codigo_produto = 'TEST-T6-BAN-OUT';
  SELECT count(*) INTO v_pdf FROM public.nfe_product_prices
   WHERE nfe_import_id = v_id AND codigo_produto = 'TEST-T6-PDF-OUT';
  SELECT count(*) INTO v_own FROM public.nfe_product_prices
   WHERE nfe_import_id = current_setting('test.n6sup')::uuid AND codigo_produto = 'TEST-T6-REM-SUP';
  SELECT count(*) INTO v_supc FROM public.nfe_product_prices
   WHERE nfe_import_id = v_sup AND codigo_produto = 'TEST-T6-ARR-SUP2';
  SELECT count(*) INTO v_supm FROM public.nfe_product_prices
   WHERE nfe_import_id = v_sup AND codigo_produto = 'TEST-T6-REM-SUP2';
  RESET ROLE;
  PERFORM pg_temp.assert(v_seg = 'outros' AND v_ori = 'padrao', '6.9a',
    format('fixture: nota de A cai em outros/padrao (obtido: %s/%s)', v_seg, v_ori));
  PERFORM pg_temp.assert(v_med = 0, '6.9b',
    format('admin nao le item NCM 3004 de nota de terceiro em outros (obtido: %s)', v_med));
  PERFORM pg_temp.assert(v_ban = 0, '6.9c',
    format('admin nao le item comum de nota de terceiro em segmento nao compartilhavel (obtido: %s)', v_ban));
  PERFORM pg_temp.assert(v_own = 1, '6.9d',
    format('admin le o proprio item NCM 3004 (obtido: %s)', v_own));
  PERFORM pg_temp.assert(v_pdf = 0, '6.9e',
    format('admin nao le item SEM NCM (PDF) de nota de terceiro em outros (obtido: %s)', v_pdf));
  PERFORM pg_temp.assert(v_sseg = 'supermercado', '6.9f',
    format('fixture: nota TEST SUPERMERCADO cai em supermercado (obtido: %s)', v_sseg));
  PERFORM pg_temp.assert(v_supc = 1, '6.9g',
    format('admin le item comum de nota de supermercado de terceiro (obtido: %s)', v_supc));
  PERFORM pg_temp.assert(v_supm = 0, '6.9h',
    format('admin nao le remedio em nota de supermercado de terceiro (obtido: %s)', v_supm));
END $$;

-- ===== T4 =====
-- 4.1-4.5 categorias por segmento (prefixo NCM mais longo; fallback generico; heuristica por nome; Outros)
DO $$
BEGIN
  PERFORM pg_temp.assert(public.segment_category('farmacia', '30049099', NULL) = 'Medicamentos', '4.1', 'farmacia 30049099 = Medicamentos');
  PERFORM pg_temp.assert(public.segment_category('farmacia', '30051010', NULL) = 'Curativos e primeiros socorros', '4.2', 'farmacia 30051010 = Curativos');
  PERFORM pg_temp.assert(public.segment_category('farmacia', '04011010', NULL) = 'Laticínios e ovos', '4.3', 'farmacia cai no mapa generico (cap. 04)');
  PERFORM pg_temp.assert(public.segment_category('outros', '22021000', NULL) = 'Bebidas', '4.4', 'outros usa o mapa generico');
  PERFORM pg_temp.assert(public.segment_category('farmacia', NULL, 'TEST XAROPE') = 'Outros', '4.5', 'sem NCM e sem palavra-chave = Outros');
  PERFORM pg_temp.assert(public.segment_category('supermercado', '3004.90.99', NULL) = public.spending_category('3004.90.99', NULL), '4.7a', 'spending_category = segment_category(supermercado)');
  PERFORM pg_temp.assert(public.segment_category('farmacia', NULL, 'TEST BANANA') = 'Hortifrúti', '4.7b', 'heuristica por nome preservada');
  PERFORM pg_temp.assert(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.segment_category(text,text,text)'::regprocedure), '4.7c', 'segment_category nao e SECURITY DEFINER');
END $$;

-- 4.8 ncm_category_map congelada: ninguem (nem admin) escreve; leitura publica continua
DO $$
DECLARE v_failed boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-00000000bb01');
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.ncm_category_map (chapter, category) VALUES ('99', 'TEST Categoria');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.assert(v_failed, '4.8a', 'INSERT em ncm_category_map negado (sem privilegio, vale tambem para admin)');
  PERFORM pg_temp.assert(NOT has_table_privilege('authenticated', 'public.ncm_category_map', 'INSERT, UPDATE, DELETE, TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.ncm_category_map', 'INSERT, UPDATE, DELETE, TRUNCATE'), '4.8b', 'authenticated/anon sem escrita');
  PERFORM pg_temp.assert(has_table_privilege('authenticated', 'public.ncm_category_map', 'SELECT'), '4.8c', 'SELECT continua');
END $$;

-- ===== T5 =====
-- Gastos por segmento e por escopo ('eu' | 'casa'). Usuarios FICTICIOS novos: A5 e B5 (mesmo domicilio), C5 (fora),
-- D5 (so farmacia, sem domicilio). Ano 2001 (nenhum outro dado do teste nem real cai nele). Redes FICTICIAS em
-- nfe_rede_map: raiz 00000051 (supermercado) e 00000052 (farmacia); segmento inativo FICTICIO test_t5_off.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, aud, role, instance_id) VALUES
    ('00000000-0000-0000-0000-0000000005a1', 'test-t5-a@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000005b1', 'test-t5-b@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000005c1', 'test-t5-c@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000005d1', 'test-t5-d@example.invalid', 'authenticated', 'authenticated',
     '00000000-0000-0000-0000-000000000000')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id, segmento) VALUES
    ('00000051', 'TEST Rede Mercado T5', NULL, 'supermercado'),
    ('00000052', 'TEST Rede Farmacia T5', NULL, 'farmacia');
  INSERT INTO public.market_segments (id, nome, ativo) VALUES ('test_t5_off', 'TEST Inativo', false);
END $$;

-- Fixtures: Casa T5 (A5 criador, B5 aceita o convite); notas de 2001
DO $$
DECLARE
  v_a uuid := '00000000-0000-0000-0000-0000000005a1';
  v_b uuid := '00000000-0000-0000-0000-0000000005b1';
  v_d uuid := '00000000-0000-0000-0000-0000000005d1';
  v_h uuid; v_pa uuid; v_pb uuid; v_n uuid;
  v_segs text[] := '{}'; v_s text;
BEGIN
  PERFORM pg_temp.as_user(v_a::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.households (nome, created_by) VALUES ('TEST Casa T5', v_a) RETURNING id INTO v_h;
  INSERT INTO public.household_people (household_id, user_id, apelido) VALUES (v_h, v_a, 'TEST A5') RETURNING id INTO v_pa;
  INSERT INTO public.household_people (household_id, user_id, apelido, status)
    VALUES (v_h, v_b, 'TEST B5', 'convidado') RETURNING id INTO v_pb;
  -- A5: 2 notas de supermercado (mar, abr) e 1 de farmacia (mar)
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_a, '00000051000100', 'TEST Comercio', '2001-03-10 12:00-03', 100.00, 'imported')
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         codigo_produto, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_a, 'TEST Arroz', 100.00, 100.00, '10063021', 'TEST-T5-ARROZ', 'UN', '2001-03-10 12:00-03', '00000051000100');
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_a, '00000051000200', 'TEST Comercio', '2001-04-10 12:00-03', 50.00, 'imported')
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         codigo_produto, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_a, 'TEST Feijao', 50.00, 50.00, '07133399', 'TEST-T5-FEIJAO', 'UN', '2001-04-10 12:00-03', '00000051000200');
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_a, '00000052000100', 'TEST Comercio', '2001-03-12 12:00-03', 30.00, 'imported')
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         ean_gtin, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_a, 'TEST Remedio T5', 30.00, 30.00, '30049099', '7890000000017', 'UN', '2001-03-12 12:00-03', '00000052000100');
  RESET ROLE;

  -- B5 aceita e importa para si (person_id = pessoa B5): 1 farmacia (abr, mesmo EAN) e 1 supermercado (abr)
  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  UPDATE public.household_people SET status = 'ativo' WHERE id = v_pb;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status, person_id)
    VALUES (v_b, '00000052000200', 'TEST Comercio', '2001-04-15 12:00-03', 40.00, 'imported', v_pb)
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         ean_gtin, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_b, 'TEST Remedio T5', 40.00, 40.00, '30049099', '7890000000017', 'UN', '2001-04-15 12:00-03', '00000052000200');
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status, person_id)
    VALUES (v_b, '00000051000300', 'TEST Comercio', '2001-04-20 12:00-03', 20.00, 'imported', v_pb)
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         codigo_produto, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_b, 'TEST Leite', 20.00, 20.00, '04012010', 'TEST-T5-LEITE', 'UN', '2001-04-20 12:00-03', '00000051000300');
  RESET ROLE;

  -- D5 (sem domicilio): so farmacia
  PERFORM pg_temp.as_user(v_d::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_d, '00000052000300', 'TEST Comercio', '2001-05-01 12:00-03', 15.00, 'imported')
    RETURNING id, segmento INTO v_n, v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_product_prices (nfe_import_id, user_id, nome_produto, preco_unitario, valor_total_item, ncm,
                                         ean_gtin, unidade, data_emissao, emitente_cnpj)
    VALUES (v_n, v_d, 'TEST Remedio T5', 15.00, 15.00, '30049099', '7890000000017', 'UN', '2001-05-01 12:00-03', '00000052000300');
  RESET ROLE;

  PERFORM set_config('test.t5_pb', v_pb::text, TRUE);
  PERFORM pg_temp.assert(v_segs = ARRAY['supermercado', 'supermercado', 'farmacia', 'farmacia', 'supermercado', 'farmacia'],
    '5.0', format('fixtures T5 nascem nos segmentos esperados (obtido: %s)', v_segs));
END $$;

-- 5.1-5.3 A5 em 'eu': default = supermercado (comportamento antigo); farmacia separada; my_segments com contagens
DO $$
DECLARE v_sum numeric; v_n int; v_rows int; v_fsum numeric; v_fn int; v_segs text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  SELECT sum(gasto), sum(n_notas), count(*) INTO v_sum, v_n, v_rows FROM public.my_spending_monthly(2001);
  SELECT sum(gasto), sum(n_notas) INTO v_fsum, v_fn FROM public.my_spending_monthly(2001, 'farmacia');
  SELECT string_agg(segmento || ':' || n_notas, ',' ORDER BY ordem) INTO v_segs FROM public.my_segments(2001);
  RESET ROLE;
  PERFORM pg_temp.assert(v_sum = 150.00 AND v_n = 2 AND v_rows = 2, '5.1',
    format('my_spending_monthly(ano) soma so supermercado (obtido: %s em %s notas, %s linhas)', v_sum, v_n, v_rows));
  PERFORM pg_temp.assert(v_fsum = 30.00 AND v_fn = 1, '5.2',
    format('com farmacia soma so a nota de farmacia (obtido: %s em %s notas)', v_fsum, v_fn));
  PERFORM pg_temp.assert(v_segs = 'supermercado:2,farmacia:1', '5.3',
    format('my_segments = supermercado 2, farmacia 1 (obtido: %s)', v_segs));
END $$;

-- 5.4 D5 so com farmacia: monthly default devolve 0 linhas sem erro; my_segments so farmacia
DO $$
DECLARE v_rows int; v_segs text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005d1');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_rows FROM public.my_spending_monthly(2001);
  SELECT string_agg(segmento || ':' || n_notas, ',' ORDER BY ordem) INTO v_segs FROM public.my_segments(2001);
  RESET ROLE;
  PERFORM pg_temp.assert(v_rows = 0, '5.4a', format('so farmacia: monthly default sem linhas (obtido: %s)', v_rows));
  PERFORM pg_temp.assert(v_segs = 'farmacia:1', '5.4b', format('my_segments so farmacia (obtido: %s)', v_segs));
END $$;

-- 5.5 soma da casa: farmacia de B5 (sensivel) so entra se B5 compartilhar; supermercado entra por padrao
DO $$
DECLARE
  v_cat0 numeric; v_eu0 numeric; v_pp0 int; v_sup0 numeric;
  v_cat1 numeric; v_eu1 numeric; v_pp1 int; v_ppeu int; v_seg1 int; v_sup2 numeric;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  SELECT sum(gasto) INTO v_cat0 FROM public.my_spending_by_category(2001, 'farmacia', 'casa');
  SELECT sum(gasto) INTO v_eu0 FROM public.my_spending_by_category(2001, 'farmacia', 'eu');
  SELECT count(*) INTO v_pp0 FROM public.my_price_pairs(2001, 'farmacia', 'casa');
  SELECT sum(gasto) INTO v_sup0 FROM public.my_spending_monthly(2001, 'supermercado', 'casa');
  RESET ROLE;

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005b1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_share (person_id, segmento, compartilha)
    VALUES (current_setting('test.t5_pb')::uuid, 'farmacia', true),
           (current_setting('test.t5_pb')::uuid, 'supermercado', false);
  RESET ROLE;

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  SELECT sum(gasto) INTO v_cat1 FROM public.my_spending_by_category(2001, 'farmacia', 'casa');
  SELECT sum(gasto) INTO v_eu1 FROM public.my_spending_by_category(2001, 'farmacia', 'eu');
  SELECT count(*) INTO v_pp1 FROM public.my_price_pairs(2001, 'farmacia', 'casa');
  SELECT count(*) INTO v_ppeu FROM public.my_price_pairs(2001, 'farmacia', 'eu');
  SELECT n_notas INTO v_seg1 FROM public.my_segments(2001, 'casa') WHERE segmento = 'farmacia';
  SELECT sum(gasto) INTO v_sup2 FROM public.my_spending_monthly(2001, 'supermercado', 'casa');
  RESET ROLE;

  PERFORM pg_temp.assert(v_cat0 = 30.00 AND v_eu0 = 30.00 AND v_pp0 = 0, '5.5a',
    format('sem compartilhar, casa/farmacia de A5 nao inclui B5 (obtido: casa %s, eu %s, pares %s)', v_cat0, v_eu0, v_pp0));
  PERFORM pg_temp.assert(v_sup0 = 170.00, '5.5b',
    format('supermercado (nao sensivel) entra na casa por padrao (obtido: %s)', v_sup0));
  PERFORM pg_temp.assert(v_cat1 = 70.00 AND v_pp1 = 1 AND v_seg1 = 2, '5.5c',
    format('com household_share(B5, farmacia, true) a casa inclui B5 (obtido: %s, pares %s, notas %s)', v_cat1, v_pp1, v_seg1));
  PERFORM pg_temp.assert(v_eu1 = 30.00 AND v_ppeu = 0, '5.5d',
    format('escopo eu continua so com as notas de A5 (obtido: %s, pares %s)', v_eu1, v_ppeu));
  PERFORM pg_temp.assert(v_sup2 = 150.00, '5.5e',
    format('B5 desliga supermercado: some da casa (obtido: %s)', v_sup2));
END $$;

-- 5.6 C5 (fora do domicilio, sem notas) recebe 0 linhas em qualquer escopo
DO $$
DECLARE v_n int := 0; v_k int; v_scope text; v_seg text;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005c1');
  SET LOCAL ROLE authenticated;
  FOREACH v_scope IN ARRAY ARRAY['eu', 'casa'] LOOP
    FOREACH v_seg IN ARRAY ARRAY['supermercado', 'farmacia'] LOOP
      SELECT count(*) INTO v_k FROM public.my_spending_monthly(2001, v_seg, v_scope); v_n := v_n + v_k;
      SELECT count(*) INTO v_k FROM public.my_spending_by_category(2001, v_seg, v_scope); v_n := v_n + v_k;
      SELECT count(*) INTO v_k FROM public.my_price_pairs(2001, v_seg, v_scope); v_n := v_n + v_k;
    END LOOP;
    SELECT count(*) INTO v_k FROM public.my_segments(2001, v_scope); v_n := v_n + v_k;
  END LOOP;
  RESET ROLE;
  PERFORM pg_temp.assert(v_n = 0, '5.6', format('C5 fora recebe 0 linhas (obtido: %s)', v_n));
END $$;

-- 5.7 escopo invalido, segmento inexistente/inativo/nulo e chamada sem login -> excecao
DO $$
DECLARE v_scope boolean := false; v_seg boolean := false; v_off boolean := false; v_null boolean := false;
        v_segs boolean := false; v_anon boolean := false;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM count(*) FROM public.my_spending_monthly(2001, 'supermercado', 'todos');
  EXCEPTION WHEN OTHERS THEN v_scope := true; END;
  BEGIN PERFORM count(*) FROM public.my_spending_by_category(2001, 'inexistente', 'eu');
  EXCEPTION WHEN OTHERS THEN v_seg := true; END;
  BEGIN PERFORM count(*) FROM public.my_price_pairs(2001, 'test_t5_off', 'eu');
  EXCEPTION WHEN OTHERS THEN v_off := true; END;
  BEGIN PERFORM count(*) FROM public.my_spending_monthly(2001, NULL, 'eu');
  EXCEPTION WHEN OTHERS THEN v_null := true; END;
  BEGIN PERFORM count(*) FROM public.my_segments(2001, 'todos');
  EXCEPTION WHEN OTHERS THEN v_segs := true; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', TRUE);
  PERFORM set_config('request.jwt.claim.sub', '', TRUE);
  BEGIN PERFORM count(*) FROM public.my_spending_monthly(2001);
  EXCEPTION WHEN OTHERS THEN v_anon := true; END;
  PERFORM pg_temp.assert(v_scope, '5.7a', 'p_scope = todos -> excecao');
  PERFORM pg_temp.assert(v_seg AND v_off AND v_null, '5.7b', 'segmento inexistente, inativo ou nulo -> excecao');
  PERFORM pg_temp.assert(v_segs, '5.7c', 'my_segments com escopo invalido -> excecao');
  PERFORM pg_temp.assert(v_anon, '5.7d', 'sem auth.uid() -> excecao');
END $$;

-- 5.8 seguranca: 4 RPCs SECURITY DEFINER sem coluna que identifique pessoa; anon nao executa; helpers fechados
DO $$
DECLARE v_def int; v_cols int; v_anon int; v_help int;
BEGIN
  SELECT count(*) INTO v_def FROM pg_proc
   WHERE oid IN ('public.my_spending_monthly(integer,text,text)'::regprocedure,
                 'public.my_spending_by_category(integer,text,text)'::regprocedure,
                 'public.my_price_pairs(integer,text,text)'::regprocedure,
                 'public.my_segments(integer,text)'::regprocedure)
     AND prosecdef AND proconfig @> ARRAY['search_path=public'];
  SELECT count(*) INTO v_cols FROM pg_proc p, unnest(p.proargnames) a(n)
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('my_spending_monthly', 'my_spending_by_category', 'my_price_pairs', 'my_segments')
     AND a.n IN ('person_id', 'apelido', 'user_id', 'household_id');
  SELECT count(*) INTO v_anon FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('my_spending_monthly', 'my_spending_by_category', 'my_price_pairs', 'my_segments',
                       'spending_scope_guard', 'spending_visible_nfe')
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  SELECT count(*) INTO v_help FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('spending_scope_guard', 'spending_visible_nfe')
     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE');
  PERFORM pg_temp.assert(v_def = 4, '5.8a', format('4 RPCs SECURITY DEFINER com search_path = public (obtido: %s)', v_def));
  PERFORM pg_temp.assert(v_cols = 0, '5.8b', format('nenhuma coluna identifica a pessoa (obtido: %s)', v_cols));
  PERFORM pg_temp.assert(v_anon = 0, '5.8c', format('anon nao executa as RPCs nem os helpers (obtido: %s)', v_anon));
  PERFORM pg_temp.assert(v_help = 2, '5.8d', format('helpers internos fechados para authenticated (obtido: %s de 2)', v_help));
  PERFORM pg_temp.assert(to_regprocedure('public.my_spending_monthly(integer)') IS NULL, '5.8e',
    'versao antiga (integer) removida');
END $$;

-- ----- T5 fix 1 (20261208141000): dona da nota sem person_id = pessoa 'ativo' do importador ------------------------
-- Ano 2002. E5 = convidado (nao aceitou) da Casa T5; F5 = ativo em outro domicilio (TEST Casa F5). Raiz 00000053 sem regra
-- (segmento outros, nao sensivel). Os compartilhamentos de B5 da secao anterior sao apagados (como dono) para partir do padrao.
DO $$
DECLARE
  v_b uuid := '00000000-0000-0000-0000-0000000005b1';
  v_e uuid := '00000000-0000-0000-0000-0000000005e1';
  v_f uuid := '00000000-0000-0000-0000-0000000005f1';
  v_h uuid; v_hf uuid; v_pf uuid; v_s text; v_segs text[] := '{}';
BEGIN
  INSERT INTO auth.users (id, email, aud, role, instance_id) VALUES
    (v_e, 'test-t5-e@example.invalid', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (v_f, 'test-t5-f@example.invalid', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000')
  ON CONFLICT (id) DO NOTHING;
  DELETE FROM public.household_share WHERE person_id = current_setting('test.t5_pb')::uuid;
  SELECT id INTO v_h FROM public.households WHERE nome = 'TEST Casa T5';

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_people (household_id, user_id, apelido, status) VALUES (v_h, v_e, 'TEST E5', 'convidado');
  RESET ROLE;

  -- B5 (ativo na Casa T5) importa sem person_id: outros 25.00 e farmacia 12.00
  PERFORM pg_temp.as_user(v_b::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_b, '00000053000100', 'TEST Loja T5', '2002-03-10 12:00-03', 25.00, 'imported') RETURNING segmento INTO v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_b, '00000052000400', 'TEST Comercio', '2002-03-11 12:00-03', 12.00, 'imported') RETURNING segmento INTO v_s;
  v_segs := v_segs || v_s;
  RESET ROLE;

  -- E5 (convidado) importa outros 7.00
  PERFORM pg_temp.as_user(v_e::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_e, '00000053000200', 'TEST Loja T5', '2002-03-12 12:00-03', 7.00, 'imported') RETURNING segmento INTO v_s;
  v_segs := v_segs || v_s;
  RESET ROLE;

  -- F5 (outro domicilio) compartilha farmacia e importa farmacia 9.00 e outros 3.00
  PERFORM pg_temp.as_user(v_f::text);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.households (nome, created_by) VALUES ('TEST Casa F5', v_f) RETURNING id INTO v_hf;
  INSERT INTO public.household_people (household_id, user_id, apelido) VALUES (v_hf, v_f, 'TEST F5') RETURNING id INTO v_pf;
  INSERT INTO public.household_share (person_id, segmento, compartilha) VALUES (v_pf, 'farmacia', true);
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_f, '00000052000500', 'TEST Comercio', '2002-03-13 12:00-03', 9.00, 'imported') RETURNING segmento INTO v_s;
  v_segs := v_segs || v_s;
  INSERT INTO public.nfe_imports (user_id, emitente_cnpj, emitente_nome, data_emissao, valor_total, status)
    VALUES (v_f, '00000053000300', 'TEST Loja T5', '2002-03-14 12:00-03', 3.00, 'imported') RETURNING segmento INTO v_s;
  v_segs := v_segs || v_s;
  RESET ROLE;

  PERFORM pg_temp.assert(v_segs = ARRAY['outros', 'farmacia', 'outros', 'farmacia', 'outros'], '5.9.0',
    format('fixtures do fix nascem nos segmentos esperados (obtido: %s)', v_segs));
END $$;

-- 5.9-5.11 visao de A5 (ativo na Casa T5) no ano 2002
DO $$
DECLARE v_out numeric; v_eu int; v_far0 int; v_far1 numeric;
BEGIN
  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  SELECT sum(gasto) INTO v_out FROM public.my_spending_monthly(2002, 'outros', 'casa');
  SELECT count(*) INTO v_eu FROM public.my_spending_monthly(2002, 'outros', 'eu');
  SELECT count(*) INTO v_far0 FROM public.my_spending_monthly(2002, 'farmacia', 'casa');
  RESET ROLE;

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005b1');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.household_share (person_id, segmento, compartilha)
    VALUES (current_setting('test.t5_pb')::uuid, 'farmacia', true);
  RESET ROLE;

  PERFORM pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
  SET LOCAL ROLE authenticated;
  SELECT sum(gasto) INTO v_far1 FROM public.my_spending_monthly(2002, 'farmacia', 'casa');
  RESET ROLE;

  PERFORM pg_temp.assert(v_out = 25.00 AND v_eu = 0, '5.9a',
    format('nota de B5 sem person_id em segmento nao sensivel entra na casa de A5, nao no eu (obtido: %s, eu %s linhas)', v_out, v_eu));
  PERFORM pg_temp.assert(v_far0 = 0, '5.9b',
    format('nota de farmacia de B5 sem person_id fica fora ate B5 compartilhar (obtido: %s linhas)', v_far0));
  PERFORM pg_temp.assert(v_far1 = 12.00, '5.9c',
    format('com household_share(B5, farmacia) a nota sem person_id entra (obtido: %s)', v_far1));
  PERFORM pg_temp.assert(v_out = 25.00, '5.10',
    'nota de E5 (convidado, nao ativo) fica fora da casa de A5');
  PERFORM pg_temp.assert(v_far1 = 12.00 AND v_out = 25.00, '5.11',
    'notas de F5 (ativo em outro domicilio, compartilha farmacia) ficam fora da casa de A5');
END $$;

ROLLBACK;
