-- ============================================================
-- Fecha a escalada de privilégio em public.user_profiles.
--
-- Problema (achado na auditoria de 2026-12-02):
--  * a política users_manage_own_profile (ALL, id = auth.uid()) + UPDATE na coluna role
--    deixavam qualquer usuário logado alterar o PRÓPRIO papel (ex.: virar master_admin);
--  * as políticas admins_read_all_profiles / admins_update_all_profiles confiavam em
--    raw_user_meta_data->>'role', que o próprio usuário consegue editar (auth.updateUser),
--    liberando leitura e edição de TODOS os perfis (e-mails = dado pessoal, LGPD).
--
-- Correção:
--  1) trigger que bloqueia mudança de role / is_active por quem não tem autoridade;
--  2) políticas de admin passam a usar has_min_role('admin') (papel do banco).
--
-- Regras da trigger (quando auth.uid() é nulo — service role, SQL, API admin — nada muda):
--  * master_admin: pode tudo;
--  * admin: só move linhas viewer/analyst entre viewer/analyst e ativa/desativa essas linhas;
--  * demais: não alteram role nem is_active (exceção: o self-heal de sync_my_role_from_metadata,
--    quando o novo role é igual ao role em app_metadata, que o usuário não consegue escrever).
--
-- ROLLBACK:
--   DROP TRIGGER IF EXISTS user_profiles_protect_privileged ON public.user_profiles;
--   DROP FUNCTION IF EXISTS public.protect_user_profile_privileged();
--   -- e recriar as políticas antigas (admins_read_all_profiles / admins_update_all_profiles)
--   -- conforme a definição anterior em pg_policies (baseada em raw_user_meta_data / raw_app_meta_data).
-- ============================================================

CREATE OR REPLACE FUNCTION public.protect_user_profile_privileged()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  app_role text;
BEGIN
  -- service role / SQL direto / API admin: sem usuário no JWT
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF public.has_min_role('master_admin') THEN
      RETURN NEW;
    END IF;
    IF NEW.role::text IN ('viewer', 'analyst') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Forbidden: papel % só pode ser atribuído por um Master Admin', NEW.role
      USING ERRCODE = '42501';
  END IF;

  -- UPDATE
  IF NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
    RETURN NEW;
  END IF;

  IF public.has_min_role('master_admin') THEN
    RETURN NEW;
  END IF;

  -- self-heal: o papel novo bate com o papel em app_metadata (escrito só pelo servidor)
  IF OLD.id = auth.uid()
     AND NEW.role IS DISTINCT FROM OLD.role
     AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
    SELECT au.raw_app_meta_data->>'role' INTO app_role FROM auth.users au WHERE au.id = OLD.id;
    IF app_role IS NOT NULL AND NEW.role::text = app_role THEN
      RETURN NEW;
    END IF;
  END IF;

  -- admin: gerencia apenas viewer/analyst
  IF public.has_min_role('admin')
     AND OLD.role::text IN ('viewer', 'analyst')
     AND NEW.role::text IN ('viewer', 'analyst') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Forbidden: você não pode alterar role/is_active deste perfil'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS user_profiles_protect_privileged ON public.user_profiles;
CREATE TRIGGER user_profiles_protect_privileged
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_profile_privileged();

-- Políticas de admin baseadas no papel do banco (não em user_metadata, que o usuário edita)
DROP POLICY IF EXISTS "admins_read_all_profiles" ON public.user_profiles;
CREATE POLICY "admins_read_all_profiles" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));

DROP POLICY IF EXISTS "admins_update_all_profiles" ON public.user_profiles;
CREATE POLICY "admins_update_all_profiles" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

-- A função de trigger não deve ser chamável como RPC
REVOKE EXECUTE ON FUNCTION public.protect_user_profile_privileged() FROM PUBLIC, anon, authenticated;
