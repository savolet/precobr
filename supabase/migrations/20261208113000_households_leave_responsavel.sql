-- Saida do responsavel e notas para pessoa que saiu (correcoes da rodada 3 da revisao de seguranca da T2: S11 + ruling).
-- Ao sair, alem de revogar os proprios consentimentos, o usuario revoga os consentimentos que CONCEDEU para pessoas do
--   domicilio (ex.: pelo menor) e os menores que apontavam para ele ficam sem responsavel (responsavel_person_id = NULL)
--   ate o criador definir outro.
-- nfe_imports_person_guard: person_id nao pode ser pessoa 'saiu' e o importador precisa estar 'ativo' no domicilio.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1+T2)
-- ROLLBACK:   reaplicar household_people_guard_fn de 20261208112000_households_leave_consent.sql e
--             nfe_imports_person_guard_fn de 20261208110000_households_people.sql.

-- 1. household_people: sair tambem revoga o que o usuario concedeu e limpa o ponteiro de responsavel ---------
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
      -- consentimentos da propria pessoa
      UPDATE public.user_consents SET revogado_em = now() WHERE person_id = OLD.id AND revogado_em IS NULL;
      -- consentimentos que este usuario concedeu para pessoas do domicilio (ex.: menor sob sua responsabilidade)
      UPDATE public.user_consents SET revogado_em = now()
       WHERE concedido_por_user_id = OLD.user_id AND revogado_em IS NULL
         AND person_id IN (SELECT hp.id FROM public.household_people hp WHERE hp.household_id = OLD.household_id);
      DELETE FROM public.household_share WHERE person_id = OLD.id;
      -- menores que apontavam para quem saiu ficam sem responsavel (o UPDATE interno passa pelo ramo comum deste
      -- gatilho: so responsavel_person_id muda, para NULL, e a linha do menor nao tem conta)
      UPDATE public.household_people SET responsavel_person_id = NULL WHERE responsavel_person_id = OLD.id;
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

-- 2. nota: pessoa alvo nao pode ter saido; importador precisa estar ativo no mesmo domicilio ---------------
CREATE OR REPLACE FUNCTION public.nfe_imports_person_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.person_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.household_people p
         JOIN public.household_people imp ON imp.household_id = p.household_id
        WHERE p.id = NEW.person_id AND p.status <> 'saiu'
          AND imp.user_id = NEW.user_id AND imp.status = 'ativo') THEN
    RAISE EXCEPTION 'person_id fora do domicílio';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.nfe_imports_person_guard_fn() FROM PUBLIC, anon, authenticated;
