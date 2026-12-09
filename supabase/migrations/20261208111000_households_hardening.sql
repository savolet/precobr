-- NÃO reaplicar sozinha: substituída em parte por 20261208112000_households_leave_consent.sql e 20261208113000_households_leave_responsavel.sql (reaplicar esta regride proteções posteriores).
-- Endurecimento da autorizacao do domicilio (correcoes da revisao de seguranca da T2: S1-S6, R-C1, R-I1, R-I2).
-- household_people: household_id imutavel; user_id so e gravado no INSERT (criador convida como 'convidado', ou a si mesmo)
--   e depois so pode virar NULL pelo proprio usuario (sair); so o convidado aceita ('convidado' -> 'ativo') e, como membro,
--   so aceita ou sai; o convidado pode recusar (DELETE da propria linha 'convidado'); menor/responsavel so em pessoa sem conta.
-- user_consents: pessoa com conta -> so ela concede/revoga; caminho do responsavel so para menor sem conta;
--   UPDATE so altera revogado_em (grant por coluna + gatilho). household_share segue a mesma regra de titularidade.
-- nfe_product_prices: INSERT exige nota pai do proprio usuario; UPDATE nao troca user_id nem nfe_import_id.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1+T2)
-- ROLLBACK:   reaplicar as secoes 3c, 4 e 5 (policies household_people_*, household_share_write, user_consents_*) e a policy
--             nfe_product_prices_insert_own de 20261208110000_households_people.sql; drop trigger user_consents_guard on
--             user_consents; drop trigger nfe_product_prices_keys_immutable on nfe_product_prices;
--             drop function user_consents_guard_fn, nfe_product_prices_keys_immutable_fn;
--             grant update on user_consents to authenticated;

-- 1. household_people: gatilho de integridade/autorizacao ---------------------------------------------
CREATE OR REPLACE FUNCTION public.household_people_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_creator boolean;
BEGIN
  -- Regras estruturais (valem tambem para o contexto de servico)
  IF TG_OP = 'UPDATE' AND NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    RAISE EXCEPTION 'household_id da pessoa e imutavel';
  END IF;
  IF NEW.user_id IS NOT NULL AND (NEW.menor OR NEW.responsavel_person_id IS NOT NULL) THEN
    RAISE EXCEPTION 'menor/responsavel so para pessoa sem conta';
  END IF;
  IF NEW.responsavel_person_id IS NOT NULL AND (NEW.responsavel_person_id = NEW.id OR NOT EXISTS (
       SELECT 1 FROM public.household_people r
        WHERE r.id = NEW.responsavel_person_id AND r.household_id = NEW.household_id)) THEN
    RAISE EXCEPTION 'responsavel fora do domicílio';
  END IF;

  IF v_uid IS NULL THEN
    RETURN NEW;  -- contexto de servico (ex.: ON DELETE SET NULL vindo de auth.users)
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- o criador (policy de INSERT) vincula outra conta so como convite; a si mesmo pode entrar 'ativo'
    IF NEW.user_id IS NOT NULL AND NEW.user_id <> v_uid AND NEW.status <> 'convidado' THEN
      RAISE EXCEPTION 'so o proprio usuario aceita o convite';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     AND NOT (OLD.user_id = v_uid AND NEW.user_id IS NULL) THEN
    RAISE EXCEPTION 'user_id da pessoa so pode ser desvinculado pelo proprio usuario';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'convidado' AND NEW.status = 'ativo'
              AND OLD.user_id = v_uid AND NEW.user_id = v_uid) THEN
    RAISE EXCEPTION 'so o proprio convidado aceita o convite';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.households h WHERE h.id = OLD.household_id AND h.created_by = v_uid)
    INTO v_creator;
  IF OLD.user_id = v_uid AND NOT v_creator
     AND (NEW.apelido IS DISTINCT FROM OLD.apelido
          OR NEW.menor IS DISTINCT FROM OLD.menor
          OR NEW.responsavel_person_id IS DISTINCT FROM OLD.responsavel_person_id) THEN
    RAISE EXCEPTION 'membro so aceita o convite ou sai do domicilio';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS household_people_guard ON public.household_people;
CREATE TRIGGER household_people_guard
  BEFORE INSERT OR UPDATE ON public.household_people
  FOR EACH ROW EXECUTE FUNCTION public.household_people_guard_fn();
REVOKE ALL ON FUNCTION public.household_people_guard_fn() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS household_people_update ON public.household_people;
CREATE POLICY household_people_update ON public.household_people FOR UPDATE TO authenticated
  USING (user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()))
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL
              OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()));

-- recusar convite: o convidado apaga a propria linha 'convidado'
DROP POLICY IF EXISTS household_people_delete ON public.household_people;
CREATE POLICY household_people_delete ON public.household_people FOR DELETE TO authenticated
  USING ((user_id = auth.uid() AND status = 'convidado')
         OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()));

-- 2. household_share: pessoa com conta decide sozinha; pessoa sem conta, o criador do domicilio ----------
DROP POLICY IF EXISTS household_share_write ON public.household_share;
CREATE POLICY household_share_write ON public.household_share FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.user_id IS NULL
                             AND EXISTS (SELECT 1 FROM public.households h
                                          WHERE h.id = p.household_id AND h.created_by = auth.uid())))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.household_people p
                       WHERE p.id = person_id
                         AND (p.user_id = auth.uid()
                              OR (p.user_id IS NULL
                                  AND EXISTS (SELECT 1 FROM public.households h
                                               WHERE h.id = p.household_id AND h.created_by = auth.uid())))));

-- 3. user_consents ------------------------------------------------------------------------------------
-- pessoa com conta: so ela; menor SEM conta: o usuario (ativo) do responsavel
DROP POLICY IF EXISTS user_consents_select ON public.user_consents;
CREATE POLICY user_consents_select ON public.user_consents FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.user_id IS NULL AND p.menor
                             AND EXISTS (SELECT 1 FROM public.household_people r
                                          WHERE r.id = p.responsavel_person_id
                                            AND r.user_id = auth.uid() AND r.status = 'ativo')))));
DROP POLICY IF EXISTS user_consents_insert ON public.user_consents;
CREATE POLICY user_consents_insert ON public.user_consents FOR INSERT TO authenticated
  WITH CHECK (concedido_por_user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.household_people p
                           WHERE p.id = person_id
                             AND (p.user_id = auth.uid()
                                  OR (p.user_id IS NULL AND p.menor
                                      AND EXISTS (SELECT 1 FROM public.household_people r
                                                   WHERE r.id = p.responsavel_person_id
                                                     AND r.user_id = auth.uid() AND r.status = 'ativo')))));
DROP POLICY IF EXISTS user_consents_update ON public.user_consents;
CREATE POLICY user_consents_update ON public.user_consents FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.user_id IS NULL AND p.menor
                             AND EXISTS (SELECT 1 FROM public.household_people r
                                          WHERE r.id = p.responsavel_person_id
                                            AND r.user_id = auth.uid() AND r.status = 'ativo')))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.household_people p
                       WHERE p.id = person_id
                         AND (p.user_id = auth.uid()
                              OR (p.user_id IS NULL AND p.menor
                                  AND EXISTS (SELECT 1 FROM public.household_people r
                                               WHERE r.id = p.responsavel_person_id
                                                 AND r.user_id = auth.uid() AND r.status = 'ativo')))));

-- UPDATE so em revogado_em (nivel de coluna) + gatilho: demais colunas imutaveis e revogacao nao se desfaz
REVOKE UPDATE ON public.user_consents FROM authenticated;
GRANT UPDATE (revogado_em) ON public.user_consents TO authenticated;

CREATE OR REPLACE FUNCTION public.user_consents_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.person_id IS DISTINCT FROM OLD.person_id
     OR NEW.concedido_por_user_id IS DISTINCT FROM OLD.concedido_por_user_id
     OR NEW.finalidade IS DISTINCT FROM OLD.finalidade
     OR NEW.segmento IS DISTINCT FROM OLD.segmento
     OR NEW.versao_texto IS DISTINCT FROM OLD.versao_texto
     OR NEW.concedido_em IS DISTINCT FROM OLD.concedido_em THEN
    RAISE EXCEPTION 'consentimento: so revogado_em pode ser alterado';
  END IF;
  IF OLD.revogado_em IS NOT NULL AND NEW.revogado_em IS DISTINCT FROM OLD.revogado_em THEN
    RAISE EXCEPTION 'consentimento revogado nao pode ser alterado';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS user_consents_guard ON public.user_consents;
CREATE TRIGGER user_consents_guard
  BEFORE UPDATE ON public.user_consents
  FOR EACH ROW EXECUTE FUNCTION public.user_consents_guard_fn();
REVOKE ALL ON FUNCTION public.user_consents_guard_fn() FROM PUBLIC, anon, authenticated;

-- 4. nfe_product_prices -------------------------------------------------------------------------------
DROP POLICY IF EXISTS nfe_product_prices_insert_own ON public.nfe_product_prices;
CREATE POLICY nfe_product_prices_insert_own ON public.nfe_product_prices FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.nfe_imports i
                           WHERE i.id = nfe_import_id AND i.user_id = auth.uid()));

-- item nao troca de nota nem de importador (excecao: ON DELETE SET NULL de auth.users, usuario ja apagado)
CREATE OR REPLACE FUNCTION public.nfe_product_prices_keys_immutable_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.nfe_import_id IS DISTINCT FROM OLD.nfe_import_id THEN
    RAISE EXCEPTION 'nfe_import_id do item e imutavel';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    IF NEW.user_id IS NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'user_id (importador) do item e imutavel';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS nfe_product_prices_keys_immutable ON public.nfe_product_prices;
CREATE TRIGGER nfe_product_prices_keys_immutable
  BEFORE UPDATE ON public.nfe_product_prices
  FOR EACH ROW EXECUTE FUNCTION public.nfe_product_prices_keys_immutable_fn();
REVOKE ALL ON FUNCTION public.nfe_product_prices_keys_immutable_fn() FROM PUBLIC, anon, authenticated;
