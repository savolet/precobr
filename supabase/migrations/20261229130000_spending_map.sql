-- Mapa apurado dos gastos: uma linha por (fonte, mes, categoria, estabelecimento, local), do usuario logado e so dele.
-- Fontes: 'nota' (itens das NF-e importadas, mesma soma de my_spending_by_category), 'extrato' e 'manual' (manual_spendings aceitos;
-- duplicatas recusadas NAO entram). Mensal/trimestral/semestral/anual sao agregados no navegador a partir deste grao.
-- ROLLBACK: drop function public.my_spending_map(integer);
CREATE OR REPLACE FUNCTION public.my_spending_map(p_year integer)
RETURNS TABLE (fonte text, mes date, categoria text, estabelecimento text, municipio text, uf text, valor numeric, n integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.spending_scope_guard('eu', NULL);
  RETURN QUERY
  SELECT 'nota'::text, b.mes, b.cat, b.est, b.mun, b.uf, round(sum(b.v)::numeric, 2), count(*)::int
    FROM (
      SELECT date_trunc('month', p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS mes,
             public.segment_category(p.segmento, p.ncm, p.nome_produto) AS cat,
             coalesce(nullif(btrim(p.emitente_nome), ''), 'Sem nome') AS est,
             nullif(btrim(p.emitente_municipio), '') AS mun,
             nullif(btrim(p.emitente_uf), '') AS uf,
             p.valor_total_item AS v
        FROM public.nfe_product_prices p
        JOIN public.nfe_imports i ON i.id = p.nfe_import_id AND i.status = 'imported'
        JOIN public.spending_visible_nfe('eu', NULL) vis ON vis.nfe_id = i.id
       WHERE p.valor_total_item > 0
         AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
    ) b
   GROUP BY b.mes, b.cat, b.est, b.mun, b.uf
  UNION ALL
  SELECT m.fonte, date_trunc('month', m.data_gasto)::date, coalesce(nullif(btrim(m.categoria), ''), 'Sem categoria'),
         m.descricao, NULL::text, NULL::text, round(sum(m.valor)::numeric, 2), count(*)::int
    FROM public.manual_spendings m
   WHERE m.user_id = auth.uid() AND m.status = 'aceito' AND extract(year FROM m.data_gasto) = p_year
   GROUP BY 1, 2, 3, 4;
END; $$;
REVOKE ALL ON FUNCTION public.my_spending_map(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_spending_map(integer) TO authenticated;
NOTIFY pgrst, 'reload schema';
