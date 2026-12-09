-- NÃO reaplicar sozinha: substituída em parte por 20261208113000_households_leave_responsavel.sql (reaplicar esta regride proteções posteriores).
-- Sair do domicilio e consentimento (correcoes S7-S10 da revisao de seguranca da T2, rodada 2).
-- Sair (user_id -> NULL pelo proprio usuario, ou ON DELETE SET NULL de auth.users): a linha vira status 'saiu' e fica
--   congelada; os consentimentos ativos da pessoa sao revogados e os compartilhamentos apagados. Linha 'saiu' fica fora de
--   todo caminho do criador/responsavel e de nfe_is_mine/my_household_id (que ja exigem 'ativo'); so o criador a apaga.
-- user_consents: gatilho tambem no INSERT (concedido_em := now(), revogado_em := NULL); quem concedeu continua lendo e
--   podendo revogar o que concedeu, mesmo depois de sair (rede de seguranca: sair ja revoga).
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1+T2)
-- ROLLBACK:   reaplicar household_people_guard_fn e as policies household_share_write / user_consents_* de
--             20261208111000_households_hardening.sql; recriar o gatilho user_consents_guard so BEFORE UPDATE com a funcao
--             daquela migracao; update household_people set status='ativo' where status='saiu';
--             alter table household_people drop constraint household_people_status_check,
--               add constraint household_people_status_check check (status in ('convidado','ativo'));

-- 1. status 'saiu' -------------------------------------------------------------------------------------
ALTER TABLE public.household_people DROP CONSTRAINT IF EXISTS household_people_status_check;
ALTER TABLE public.household_people
  ADD CONSTRAINT household_people_status_check CHECK (status IN ('convidado', 'ativo', 'saiu'));

-- 2. household_people: sair + linha congelada ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.household_people_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_creator boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- linha de quem saiu: congelada (so DELETE pelo criador)
    IF OLD.status = 'saiu' THEN
      RAISE EXCEPTION 'pessoa que saiu do domicilio nao pode ser alterada';
    END IF;
    -- sair: o proprio usuario (ou a cascata de auth.users em contexto de servico) desvincula a conta
    IF OLD.user_id IS NOT NULL AND NEW.user_id IS NULL
       AND (OLD.user_id = v_uid OR (v_uid IS NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id))) THEN
      NEW := OLD;
      NEW.user_id := NULL;
      NEW.status  := 'saiu';
      UPDATE public.user_consents SET revogado_em = now() WHERE person_id = OLD.id AND revogado_em IS NULL;
      DELETE FROM public.household_share WHERE person_id = OLD.id;
      RETURN NEW;
    END IF;
  END IF;

  -- Regras estruturais (valem tambem para o contexto de servico)
  IF TG_OP = 'INSERT' AND NEW.status = 'saiu' THEN
    RAISE EXCEPTION 'status saiu so por saida do domicilio';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    RAISE EXCEPTION 'household_id da pessoa e imutavel';
  END IF;
  IF NEW.user_id IS NOT NULL AND (NEW.menor OR NEW.responsavel_person_id IS NOT NULL) THEN
    RAISE EXCEPTION 'menor/responsavel so para pessoa sem conta';
  END IF;
  IF NEW.responsavel_person_id IS NOT NULL AND (NEW.responsavel_person_id = NEW.id OR NOT EXISTS (
       SELECT 1 FROM public.household_people r
        WHERE r.id = NEW.responsavel_person_id AND r.household_id = NEW.household_id AND r.status <> 'saiu')) THEN
    RAISE EXCEPTION 'responsavel fora do domicílio';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'user_id da pessoa so pode ser desvinculado pelo proprio usuario';
  END IF;

  IF v_uid IS NULL THEN
    RETURN NEW;  -- contexto de servico
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- o criador (policy de INSERT) vincula outra conta so como convite; a si mesmo pode entrar 'ativo'
    IF NEW.user_id IS NOT NULL AND NEW.user_id <> v_uid AND NEW.status <> 'convidado' THEN
      RAISE EXCEPTION 'so o proprio usuario aceita o convite';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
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
REVOKE ALL ON FUNCTION public.household_people_guard_fn() FROM PUBLIC, anon, authenticated;

-- 3. household_share: linha 'saiu' fora do caminho do criador --------------------------------------------
DROP POLICY IF EXISTS household_share_write ON public.household_share;
CREATE POLICY household_share_write ON public.household_share FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.user_id IS NULL AND p.status <> 'saiu'
                             AND EXISTS (SELECT 1 FROM public.households h
                                          WHERE h.id = p.household_id AND h.created_by = auth.uid())))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.household_people p
                       WHERE p.id = person_id
                         AND (p.user_id = auth.uid()
                              OR (p.user_id IS NULL AND p.status <> 'saiu'
                                  AND EXISTS (SELECT 1 FROM public.households h
                                               WHERE h.id = p.household_id AND h.created_by = auth.uid())))));

-- 4. user_consents ------------------------------------------------------------------------------------
DROP POLICY IF EXISTS user_consents_select ON public.user_consents;
CREATE POLICY user_consents_select ON public.user_consents FOR SELECT TO authenticated
  USING (concedido_por_user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.household_people p
                     WHERE p.id = person_id
                       AND (p.user_id = auth.uid()
                            OR (p.user_id IS NULL AND p.menor AND p.status <> 'saiu'
                                AND EXISTS (SELECT 1 FROM public.household_people r
                                             WHERE r.id = p.responsavel_person_id
                                               AND r.user_id = auth.uid() AND r.status = 'ativo')))));
DROP POLICY IF EXISTS user_consents_insert ON public.user_consents;
CREATE POLICY user_consents_insert ON public.user_consents FOR INSERT TO authenticated
  WITH CHECK (concedido_por_user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.household_people p
                           WHERE p.id = person_id
                             AND (p.user_id = auth.uid()
                                  OR (p.user_id IS NULL AND p.menor AND p.status <> 'saiu'
                                      AND EXISTS (SELECT 1 FROM public.household_people r
                                                   WHERE r.id = p.responsavel_person_id
                                                     AND r.user_id = auth.uid() AND r.status = 'ativo')))));
-- UPDATE: so revogado_em (grant por coluna + gatilho); quem concedeu sempre alcanca a linha para revogar
DROP POLICY IF EXISTS user_consents_update ON public.user_consents;
CREATE POLICY user_consents_update ON public.user_consents FOR UPDATE TO authenticated
  USING (concedido_por_user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.household_people p
                     WHERE p.id = person_id
                       AND (p.user_id = auth.uid()
                            OR (p.user_id IS NULL AND p.menor AND p.status <> 'saiu'
                                AND EXISTS (SELECT 1 FROM public.household_people r
                                             WHERE r.id = p.responsavel_person_id
                                               AND r.user_id = auth.uid() AND r.status = 'ativo')))))
  WITH CHECK (concedido_por_user_id = auth.uid()
              OR EXISTS (SELECT 1 FROM public.household_people p
                          WHERE p.id = person_id
                            AND (p.user_id = auth.uid()
                                 OR (p.user_id IS NULL AND p.menor AND p.status <> 'saiu'
                                     AND EXISTS (SELECT 1 FROM public.household_people r
                                                  WHERE r.id = p.responsavel_person_id
                                                    AND r.user_id = auth.uid() AND r.status = 'ativo')))));

CREATE OR REPLACE FUNCTION public.user_consents_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.concedido_em := now();
    NEW.revogado_em  := NULL;
    RETURN NEW;
  END IF;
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
  BEFORE INSERT OR UPDATE ON public.user_consents
  FOR EACH ROW EXECUTE FUNCTION public.user_consents_guard_fn();
REVOKE ALL ON FUNCTION public.user_consents_guard_fn() FROM PUBLIC, anon, authenticated;
