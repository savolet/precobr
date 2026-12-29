-- Seletor de categoria em 3 grupos (Supermercado, Farmacia, Outras) + categorias adicionadas pelo proprio usuario.
-- my_category_groups(): devolve (grupo, categoria). Supermercado e Farmacia vem das regras/mapa de cada segmento (listas SEPARADAS,
-- ao contrario de my_categories, que mistura); as do usuario vem de user_custom_categories (so as dele, RLS). "Outras" tambem tem
-- uma lista base no app (servicos e despesas gerais).
-- ROLLBACK: drop function public.my_category_groups(); drop table public.user_custom_categories;
CREATE TABLE IF NOT EXISTS public.user_custom_categories (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  grupo      text NOT NULL CHECK (grupo IN ('supermercado', 'farmacia', 'outras')),
  nome       text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 2 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, grupo, nome)
);
ALTER TABLE public.user_custom_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_custom_categories ON public.user_custom_categories;
CREATE POLICY own_custom_categories ON public.user_custom_categories FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, DELETE ON public.user_custom_categories TO authenticated;

CREATE OR REPLACE FUNCTION public.my_category_groups()
RETURNS TABLE (grupo text, category text)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT g, c FROM (
    SELECT r.segmento AS g, r.category AS c FROM public.segment_keyword_rules r WHERE r.segmento IN ('supermercado', 'farmacia')
    UNION SELECT m.segmento, m.category FROM public.segment_category_map m WHERE m.segmento IN ('supermercado', 'farmacia')
    UNION SELECT u.grupo, u.nome FROM public.user_custom_categories u WHERE u.user_id = auth.uid()
  ) x WHERE c <> 'Outros' ORDER BY g, c;
$$;
GRANT EXECUTE ON FUNCTION public.my_category_groups() TO authenticated;
NOTIFY pgrst, 'reload schema';
