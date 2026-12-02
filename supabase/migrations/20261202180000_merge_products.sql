-- Fusão REAL de produtos duplicados (detector-duplicados).
--
-- Antes: "Unificar" só gravava uma linha em duplicate_merge_decisions; nada era fundido.
-- Agora: public.merge_products(canonical, duplicates[], group_id, dry_run) faz, em UMA transação:
--   1) reaponta para o produto canônico TODAS as referências dos duplicados (18 colunas em 17 tabelas + watchlist,
--      supplier_products e cartel_alerts, que não têm FK);
--   2) quando o reapontamento violaria um índice único (ex.: o canônico já tem preço na mesma rede),
--      a linha do DUPLICADO é descartada e o canônico prevalece;
--   3) NÃO apaga o produto duplicado: ele fica com product_status = 'archived' (reversível e auditável);
--   4) registra a decisão em duplicate_merge_decisions e em audit_logs, com as contagens por tabela.
--
-- SEGURANÇA: SECURITY DEFINER, exige has_min_role('admin') (chamadas sem usuário, ex. SQL Editor / service role,
-- são aceitas). Máximo de 20 duplicados por chamada. EXECUTE só para authenticated.
-- DRY RUN: merge_products(..., p_dry_run := true) executa tudo e desfaz (devolve as contagens sem alterar nada).
--
-- LIMITES CONHECIDOS (decisões de projeto):
--   * chain_prices: se canônico e duplicado têm preço na mesma rede, vale o do canônico (não compara datas).
--   * Estatísticas do produto canônico (avg/min/max, variações) NÃO são recalculadas aqui; a próxima varredura
--     (refresh_scan_derived_data) as atualiza.
--   * Desfazer: não há botão. Os produtos arquivados continuam na tabela, mas as linhas reapontadas ficam no canônico.
--     O jsonb gravado em notes registra quantas linhas foram movidas/descartadas por tabela.
--
-- ACCEPTANCE (como Master Admin, no SQL Editor):
--   SELECT public.merge_products('<id canônico>', ARRAY['<id duplicado>'], NULL, true);   -- dry run
--   SELECT count(*) FROM chain_prices WHERE product_id = '<id duplicado>';                 -- depois de uma fusão real: 0
-- ROLLBACK: DROP FUNCTION public.merge_products(text, text[], text, boolean); DROP FUNCTION public._merge_repoint(regclass, name, text, text);
--           (não desfaz fusões já executadas)

CREATE OR REPLACE FUNCTION public._merge_repoint(p_table regclass, p_col name, p_canon text, p_dup text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  r record;
  moved int := 0;
  dropped int := 0;
BEGIN
  FOR r IN EXECUTE format('SELECT ctid AS c FROM %s WHERE %I = $1', p_table, p_col) USING p_dup LOOP
    BEGIN
      EXECUTE format('UPDATE %s SET %I = $1 WHERE ctid = $2', p_table, p_col) USING p_canon, r.c;
      moved := moved + 1;
    EXCEPTION WHEN unique_violation THEN
      EXECUTE format('DELETE FROM %s WHERE ctid = $1', p_table) USING r.c;
      dropped := dropped + 1;
    END;
  END LOOP;
  RETURN jsonb_build_object('moved', moved, 'dropped', dropped);
END;
$$;

CREATE OR REPLACE FUNCTION public.merge_products(
  p_canonical text,
  p_duplicates text[],
  p_group_id text DEFAULT NULL,
  p_dry_run boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  refs text[][] := ARRAY[
    ['anomaly_detections', 'product_id'],
    ['catalog_items', 'legacy_product_id'],
    ['chain_price_history', 'product_id'],
    ['chain_prices', 'product_id'],
    ['cross_price_correlations', 'product_a_id'],
    ['cross_price_correlations', 'product_b_id'],
    ['crowdsourced_prices', 'product_id'],
    ['custom_basket_items', 'product_id'],
    ['demand_forecasts', 'product_id'],
    ['demand_seasonality', 'product_id'],
    ['price_alerts', 'product_id'],
    ['price_forecasts', 'product_id'],
    ['price_thresholds', 'product_id'],
    ['product_ean_conflicts', 'conflicting_product_id'],
    ['product_ean_conflicts', 'mapped_product_id'],
    ['product_ean_map', 'product_id'],
    ['threshold_alerts', 'product_id'],
    ['wholesale_prices', 'product_id'],
    ['cartel_alerts', 'product_id'],
    ['supplier_products', 'product_id'],
    ['watchlist', 'product_id']
  ];
  dup text;
  i int;
  per_table jsonb := '{}'::jsonb;
  step jsonb;
  key text;
  canon_name text;
  result jsonb;
  clean_dups text[];
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Forbidden: apenas administradores podem unificar produtos' USING ERRCODE = '42501';
  END IF;

  IF p_canonical IS NULL OR p_duplicates IS NULL OR cardinality(p_duplicates) = 0 THEN
    RAISE EXCEPTION 'Informe o produto canônico e ao menos um duplicado' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO clean_dups
    FROM unnest(p_duplicates) AS d WHERE d IS NOT NULL AND d <> p_canonical;
  IF cardinality(clean_dups) = 0 THEN
    RAISE EXCEPTION 'Nenhum duplicado válido (o canônico não pode ser duplicado de si mesmo)' USING ERRCODE = '22023';
  END IF;
  IF cardinality(clean_dups) > 20 THEN
    RAISE EXCEPTION 'No máximo 20 duplicados por fusão' USING ERRCODE = '22023';
  END IF;

  SELECT name INTO canon_name FROM public.products WHERE id = p_canonical AND product_status <> 'archived';
  IF canon_name IS NULL THEN
    RAISE EXCEPTION 'Produto canônico % não existe ou está arquivado', p_canonical USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.products WHERE id = ANY (clean_dups)) <> cardinality(clean_dups) THEN
    RAISE EXCEPTION 'Algum produto duplicado não existe' USING ERRCODE = '22023';
  END IF;

  BEGIN  -- sub-transação: no dry run tudo abaixo é desfeito pela exceção final
    FOREACH dup IN ARRAY clean_dups LOOP
      FOR i IN 1 .. array_length(refs, 1) LOOP
        step := public._merge_repoint(refs[i][1]::regclass, refs[i][2]::name, p_canonical, dup);
        key := refs[i][1] || '.' || refs[i][2];
        per_table := jsonb_set(
          per_table, ARRAY[key],
          jsonb_build_object(
            'moved',   coalesce((per_table #>> ARRAY[key, 'moved'])::int, 0)   + (step->>'moved')::int,
            'dropped', coalesce((per_table #>> ARRAY[key, 'dropped'])::int, 0) + (step->>'dropped')::int
          ),
          true
        );
      END LOOP;

      -- correlação de um produto consigo mesmo deixa de fazer sentido
      DELETE FROM public.cross_price_correlations WHERE product_a_id = product_b_id;

      UPDATE public.products SET product_status = 'archived', last_updated = now() WHERE id = dup;
    END LOOP;

    result := jsonb_build_object(
      'canonical', p_canonical,
      'merged', to_jsonb(clean_dups),
      'tables', per_table,
      'dry_run', p_dry_run
    );

    IF p_dry_run THEN
      RAISE EXCEPTION 'DRY_RUN' USING DETAIL = result::text, ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.duplicate_merge_decisions (group_id, product_name, action, canonical_product_id, decided_by, notes)
    VALUES (coalesce(p_group_id, 'manual-' || gen_random_uuid()::text), canon_name, 'merged', p_canonical, auth.uid(), result::text);

    IF auth.uid() IS NOT NULL THEN
      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
      VALUES (auth.uid(), 'products_merged', 'product', p_canonical, result);
    END IF;
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM = 'DRY_RUN' THEN
      GET STACKED DIAGNOSTICS key = PG_EXCEPTION_DETAIL;
      RETURN key::jsonb;
    END IF;
    RAISE;
  END;

  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._merge_repoint(regclass, name, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_products(text, text[], text, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.merge_products(text, text[], text, boolean) TO authenticated;
