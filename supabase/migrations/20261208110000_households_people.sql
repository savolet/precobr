-- NÃO reaplicar sozinha: substituída em parte por 20261208111000_households_hardening.sql, 20261208112000_households_leave_consent.sql e 20261208113000_households_leave_responsavel.sql (reaplicar esta regride proteções posteriores).
-- Domicilio, pessoas da casa (com ou sem conta), consentimento por pessoa e visibilidade da nota fiscal importada.
-- A nota (e seus itens) e visivel para quem importou e para a pessoa ATIVA da casa a quem a compra pertence (person_id).
-- Dado de saude (farmacia) -> LGPD: pessoa da casa so tem apelido; nenhum acesso anon; importador imutavel.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1+T2)
-- ROLLBACK:   drop policy nfe_imports_insert_own, nfe_imports_select_mine, nfe_imports_update_mine, nfe_imports_delete_mine on nfe_imports;
--             drop policy nfe_product_prices_insert_own, nfe_product_prices_select_mine, nfe_product_prices_update_mine,
--               nfe_product_prices_delete_mine on nfe_product_prices;
--             create policy users_manage_own_nfe_imports on nfe_imports for all to authenticated
--               using (user_id = auth.uid()) with check (user_id = auth.uid());
--             create policy users_manage_own_nfe_product_prices on nfe_product_prices for all to authenticated
--               using (user_id = auth.uid()) with check (user_id = auth.uid());
--             drop trigger nfe_imports_person_guard, nfe_imports_user_immutable on nfe_imports;
--             alter table nfe_imports drop column person_id;
--             drop table user_consents, household_share, household_people, households;
--             drop function nfe_is_mine, my_household_id, nfe_imports_person_guard_fn, nfe_imports_user_immutable_fn,
--               household_people_guard_fn;

-- 1. Tabelas ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.households (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.household_people (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id          uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id               uuid NULL UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  apelido               text NOT NULL,
  menor                 bool NOT NULL DEFAULT false,
  responsavel_person_id uuid NULL REFERENCES public.household_people(id) ON DELETE SET NULL,
  status                text NOT NULL DEFAULT 'ativo' CHECK (status IN ('convidado', 'ativo'))
);
CREATE INDEX IF NOT EXISTS idx_household_people_household ON public.household_people(household_id);

-- Default logico (sem linha): compartilha = NOT market_segments.sensivel
CREATE TABLE IF NOT EXISTS public.household_share (
  person_id   uuid NOT NULL REFERENCES public.household_people(id) ON DELETE CASCADE,
  segmento    text NOT NULL REFERENCES public.market_segments(id),
  compartilha bool NOT NULL,
  PRIMARY KEY (person_id, segmento)
);

CREATE TABLE IF NOT EXISTS public.user_consents (
  id                    bigserial PRIMARY KEY,
  person_id             uuid NOT NULL REFERENCES public.household_people(id) ON DELETE CASCADE,
  concedido_por_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  finalidade            text NOT NULL CHECK (finalidade IN ('indices_precos')),
  segmento              text NOT NULL REFERENCES public.market_segments(id),
  versao_texto          text NOT NULL,
  concedido_em          timestamptz NOT NULL DEFAULT now(),
  revogado_em           timestamptz NULL
);
CREATE INDEX IF NOT EXISTS idx_user_consents_person ON public.user_consents(person_id);

ALTER TABLE public.nfe_imports
  ADD COLUMN IF NOT EXISTS person_id uuid NULL REFERENCES public.household_people(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_nfe_imports_person_id ON public.nfe_imports(person_id) WHERE person_id IS NOT NULL;

-- 2. Funcoes de visibilidade (SECURITY DEFINER: leem household_people sem recursao de RLS) -----------
-- So pessoa ATIVA (convite aceito) conta: convidado ainda nao ve o domicilio nem as notas.
CREATE OR REPLACE FUNCTION public.my_household_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT hp.household_id FROM public.household_people hp
   WHERE hp.user_id = auth.uid() AND hp.status = 'ativo'
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.nfe_is_mine(p_user_id uuid, p_person_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    p_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.household_people hp
                WHERE hp.id = p_person_id AND hp.user_id = auth.uid() AND hp.status = 'ativo'));
$$;

REVOKE ALL ON FUNCTION public.my_household_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.nfe_is_mine(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_household_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_is_mine(uuid, uuid) TO authenticated;

-- 3. Gatilhos -----------------------------------------------------------------------------------------
-- 3a. person_id da nota precisa ser pessoa do domicilio de quem importou
CREATE OR REPLACE FUNCTION public.nfe_imports_person_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.person_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.household_people p
         JOIN public.household_people imp ON imp.household_id = p.household_id
        WHERE p.id = NEW.person_id AND imp.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'person_id fora do domicílio';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS nfe_imports_person_guard ON public.nfe_imports;
CREATE TRIGGER nfe_imports_person_guard
  BEFORE INSERT OR UPDATE OF person_id ON public.nfe_imports
  FOR EACH ROW EXECUTE FUNCTION public.nfe_imports_person_guard_fn();

-- 3b. importador (user_id) e imutavel; unica excecao: o ON DELETE SET NULL de auth.users (usuario ja apagado)
CREATE OR REPLACE FUNCTION public.nfe_imports_user_immutable_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    IF NEW.user_id IS NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'user_id (importador) da nota e imutavel';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS nfe_imports_user_immutable ON public.nfe_imports;
CREATE TRIGGER nfe_imports_user_immutable
  BEFORE UPDATE ON public.nfe_imports
  FOR EACH ROW EXECUTE FUNCTION public.nfe_imports_user_immutable_fn();

-- 3c. household_people: so o proprio usuario aceita o convite (ninguem cadastra outro usuario ja ativo);
--     o convidado so muda o proprio status; responsavel precisa ser do mesmo domicilio.
--     Contexto de servico (auth.uid() nulo) nao e restringido.
CREATE OR REPLACE FUNCTION public.household_people_guard_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NEW.responsavel_person_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.household_people r
        WHERE r.id = NEW.responsavel_person_id AND r.household_id = NEW.household_id) THEN
    RAISE EXCEPTION 'responsavel fora do domicílio';
  END IF;
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS NOT NULL AND NEW.user_id <> v_uid AND NEW.status = 'ativo'
     AND (TG_OP = 'INSERT' OR OLD.status <> 'ativo' OR OLD.user_id IS DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION 'so o proprio usuario aceita o convite';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.user_id = v_uid AND NOT EXISTS (
       SELECT 1 FROM public.households h WHERE h.id = OLD.household_id AND h.created_by = v_uid)
     AND (NEW.household_id IS DISTINCT FROM OLD.household_id OR NEW.user_id IS DISTINCT FROM OLD.user_id
          OR NEW.menor IS DISTINCT FROM OLD.menor
          OR NEW.responsavel_person_id IS DISTINCT FROM OLD.responsavel_person_id) THEN
    RAISE EXCEPTION 'convidado so altera o proprio status/apelido';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS household_people_guard ON public.household_people;
CREATE TRIGGER household_people_guard
  BEFORE INSERT OR UPDATE ON public.household_people
  FOR EACH ROW EXECUTE FUNCTION public.household_people_guard_fn();

REVOKE ALL ON FUNCTION public.nfe_imports_person_guard_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nfe_imports_user_immutable_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.household_people_guard_fn() FROM PUBLIC, anon, authenticated;

-- 4. Privilegios: nada para anon ----------------------------------------------------------------------
REVOKE ALL ON public.households, public.household_people, public.household_share, public.user_consents FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.households, public.household_people, public.household_share
  TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_consents TO authenticated;
REVOKE DELETE, TRUNCATE ON public.user_consents FROM authenticated;
GRANT USAGE ON SEQUENCE public.user_consents_id_seq TO authenticated;
REVOKE ALL ON SEQUENCE public.user_consents_id_seq FROM anon;

ALTER TABLE public.households       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_share  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_consents    ENABLE ROW LEVEL SECURITY;

-- 5. RLS das tabelas novas ----------------------------------------------------------------------------
DROP POLICY IF EXISTS households_select ON public.households;
CREATE POLICY households_select ON public.households FOR SELECT TO authenticated
  USING (id = public.my_household_id() OR created_by = auth.uid());
DROP POLICY IF EXISTS households_insert ON public.households;
CREATE POLICY households_insert ON public.households FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS households_update ON public.households;
CREATE POLICY households_update ON public.households FOR UPDATE TO authenticated
  USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS households_delete ON public.households;
CREATE POLICY households_delete ON public.households FOR DELETE TO authenticated
  USING (created_by = auth.uid());

DROP POLICY IF EXISTS household_people_select ON public.household_people;
CREATE POLICY household_people_select ON public.household_people FOR SELECT TO authenticated
  USING (household_id = public.my_household_id()
         OR user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()));
DROP POLICY IF EXISTS household_people_insert ON public.household_people;
CREATE POLICY household_people_insert ON public.household_people FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()));
DROP POLICY IF EXISTS household_people_update ON public.household_people;
CREATE POLICY household_people_update ON public.household_people FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid())
         OR (user_id = auth.uid() AND status = 'convidado'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid())
              OR user_id = auth.uid());
DROP POLICY IF EXISTS household_people_delete ON public.household_people;
CREATE POLICY household_people_delete ON public.household_people FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_id AND h.created_by = auth.uid()));

DROP POLICY IF EXISTS household_share_select ON public.household_share;
CREATE POLICY household_share_select ON public.household_share FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p WHERE p.id = person_id));
DROP POLICY IF EXISTS household_share_write ON public.household_share;
CREATE POLICY household_share_write ON public.household_share FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR EXISTS (SELECT 1 FROM public.households h
                                     WHERE h.id = p.household_id AND h.created_by = auth.uid()))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.household_people p
                       WHERE p.id = person_id
                         AND (p.user_id = auth.uid()
                              OR EXISTS (SELECT 1 FROM public.households h
                                          WHERE h.id = p.household_id AND h.created_by = auth.uid()))));

-- consentimento: a propria pessoa (com conta) ou o usuario responsavel pelo menor
DROP POLICY IF EXISTS user_consents_select ON public.user_consents;
CREATE POLICY user_consents_select ON public.user_consents FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.menor AND EXISTS (SELECT 1 FROM public.household_people r
                                                  WHERE r.id = p.responsavel_person_id AND r.user_id = auth.uid())))));
DROP POLICY IF EXISTS user_consents_insert ON public.user_consents;
CREATE POLICY user_consents_insert ON public.user_consents FOR INSERT TO authenticated
  WITH CHECK (concedido_por_user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.household_people p
                           WHERE p.id = person_id
                             AND (p.user_id = auth.uid()
                                  OR (p.menor AND EXISTS (SELECT 1 FROM public.household_people r
                                                           WHERE r.id = p.responsavel_person_id
                                                             AND r.user_id = auth.uid())))));
DROP POLICY IF EXISTS user_consents_update ON public.user_consents;
CREATE POLICY user_consents_update ON public.user_consents FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.household_people p
                  WHERE p.id = person_id
                    AND (p.user_id = auth.uid()
                         OR (p.menor AND EXISTS (SELECT 1 FROM public.household_people r
                                                  WHERE r.id = p.responsavel_person_id AND r.user_id = auth.uid())))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.household_people p
                       WHERE p.id = person_id
                         AND (p.user_id = auth.uid()
                              OR (p.menor AND EXISTS (SELECT 1 FROM public.household_people r
                                                       WHERE r.id = p.responsavel_person_id
                                                         AND r.user_id = auth.uid())))));

-- 6. Notas e itens: visibilidade por pessoa (policies "own" ALL divididas por comando) ---------------
DROP POLICY IF EXISTS users_manage_own_nfe_imports ON public.nfe_imports;
DROP POLICY IF EXISTS nfe_imports_insert_own ON public.nfe_imports;
CREATE POLICY nfe_imports_insert_own ON public.nfe_imports FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS nfe_imports_select_mine ON public.nfe_imports;
CREATE POLICY nfe_imports_select_mine ON public.nfe_imports FOR SELECT TO authenticated
  USING (public.nfe_is_mine(user_id, person_id));
DROP POLICY IF EXISTS nfe_imports_update_mine ON public.nfe_imports;
CREATE POLICY nfe_imports_update_mine ON public.nfe_imports FOR UPDATE TO authenticated
  USING (public.nfe_is_mine(user_id, person_id)) WITH CHECK (public.nfe_is_mine(user_id, person_id));
DROP POLICY IF EXISTS nfe_imports_delete_mine ON public.nfe_imports;
CREATE POLICY nfe_imports_delete_mine ON public.nfe_imports FOR DELETE TO authenticated
  USING (public.nfe_is_mine(user_id, person_id));

DROP POLICY IF EXISTS users_manage_own_nfe_product_prices ON public.nfe_product_prices;
DROP POLICY IF EXISTS nfe_product_prices_insert_own ON public.nfe_product_prices;
CREATE POLICY nfe_product_prices_insert_own ON public.nfe_product_prices FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS nfe_product_prices_select_mine ON public.nfe_product_prices;
CREATE POLICY nfe_product_prices_select_mine ON public.nfe_product_prices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.nfe_imports i
                  WHERE i.id = nfe_import_id AND public.nfe_is_mine(i.user_id, i.person_id)));
DROP POLICY IF EXISTS nfe_product_prices_update_mine ON public.nfe_product_prices;
CREATE POLICY nfe_product_prices_update_mine ON public.nfe_product_prices FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.nfe_imports i
                  WHERE i.id = nfe_import_id AND public.nfe_is_mine(i.user_id, i.person_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nfe_imports i
                       WHERE i.id = nfe_import_id AND public.nfe_is_mine(i.user_id, i.person_id)));
DROP POLICY IF EXISTS nfe_product_prices_delete_mine ON public.nfe_product_prices;
CREATE POLICY nfe_product_prices_delete_mine ON public.nfe_product_prices FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.nfe_imports i
                  WHERE i.id = nfe_import_id AND public.nfe_is_mine(i.user_id, i.person_id)));
