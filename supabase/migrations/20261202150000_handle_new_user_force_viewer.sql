-- handle_new_user copiava o papel de raw_user_meta_data->>'role', valor que QUEM SE CADASTRA escolhe
-- (basta chamar a API de cadastro do Supabase com a chave pública e data: { role: 'master_admin' }).
-- Agora todo usuário novo nasce 'viewer'. Papéis mais altos são atribuídos só pelo servidor:
--   * Edge Function admin-manage-users (service role, exige Master Admin para admin/master_admin);
--   * promoção manual no banco/painel.
--
-- ROLLBACK: recriar a função com a leitura de raw_user_meta_data->>'role' (definição anterior, ver pg_get_functiondef histórico).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'viewer'::public.app_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

-- Auditoria: nenhum perfil privilegiado deve existir sem respaldo (consulta de conferência, somente leitura):
--   SELECT up.id, up.role FROM public.user_profiles up JOIN auth.users au ON au.id = up.id
--   WHERE up.role IN ('admin','master_admin') AND (au.raw_app_meta_data->>'role') IS DISTINCT FROM up.role::text;

-- As políticas de escrita das cestas de salário confiavam em auth.users.raw_user_meta_data->>'role',
-- que o PRÓPRIO usuário pode editar (auth.updateUser). Passam a usar o papel do banco.
-- ROLLBACK: recriar as políticas com o EXISTS sobre auth.users (definição anterior em pg_policies).
DROP POLICY IF EXISTS "admin_write_salary_basket_definitions" ON public.salary_basket_definitions;
CREATE POLICY "admin_write_salary_basket_definitions" ON public.salary_basket_definitions
  FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "admin_write_salary_basket_items" ON public.salary_basket_items;
CREATE POLICY "admin_write_salary_basket_items" ON public.salary_basket_items
  FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "admin_write_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots;
CREATE POLICY "admin_write_salary_basket_snapshots" ON public.salary_basket_monthly_snapshots
  FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));
