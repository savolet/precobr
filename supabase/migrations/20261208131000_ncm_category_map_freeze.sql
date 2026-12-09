-- Congela ncm_category_map: a fonte unica de categorias passa a ser segment_category_map (supermercado = copia inicial por capitulo).
-- Evita drift: edicoes posteriores em ncm_category_map seriam ignoradas por spending_category/segment_category.
-- ACCEPTANCE: supabase/tests/segments_acceptance.sql secao T4 (4.8).
-- ROLLBACK: grant insert, update, delete, truncate on public.ncm_category_map to authenticated, anon; recriar a policy admin_write_ncm_category_map (ver 20261206170000_my_spending.sql); comment on table public.ncm_category_map is null;

COMMENT ON TABLE public.ncm_category_map IS 'DEPRECATED: use segment_category_map (segmento = supermercado). Somente leitura; nao e mais consultada por spending_category.';
DROP POLICY IF EXISTS admin_write_ncm_category_map ON public.ncm_category_map;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ncm_category_map FROM authenticated, anon;
