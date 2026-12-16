-- Tela "Elasticidade de Preços" (agora "Volatilidade de Preços"): lia chain_prices (1 linha por produto+rede, sem série) e por isso
-- nunca formava séries; o KPI ainda misturava redes diferentes no mesmo produto e a disponibilidade assumia coleta semanal.
-- "Mesmo item" = mesmo produto + mesma rede + mesma chave de item da loja (store_item_key): produto legado casado por nome trocava de
-- item na loja e gerava amplitudes absurdas. Não é elasticidade-preço da demanda (não há quantidades vendidas): mede amplitude do preço do MESMO item na MESMA rede no tempo.
-- Série diária (último preço de cada dia) em chain_price_history; só itens com >= 2 dias. Agregado no servidor (o cliente
-- truncava em 20 mil linhas e perdia os dados mais recentes). Retorna jsonb (sem teto de 1.000 linhas do PostgREST).
-- ROLLBACK: drop function public.get_price_volatility(integer, text, text);
CREATE OR REPLACE FUNCTION public.get_price_volatility(p_days integer DEFAULT 30, p_chain text DEFAULT NULL, p_category text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
SET statement_timeout = '60s'
AS $$
DECLARE
  d int := CASE WHEN p_days IN (30, 60, 90) THEN p_days ELSE 30 END;
  v_mid date := current_date - (d / 2);
  v_items jsonb; v_totals jsonb; v_heat jsonb; v_total_products int;
BEGIN
  SELECT count(*) INTO v_total_products FROM public.products p
   WHERE p.product_status <> 'archived' AND (p_category IS NULL OR p_category = 'all' OR p.category = p_category);

  DROP TABLE IF EXISTS _vol;
  CREATE TEMP TABLE _vol ON COMMIT DROP AS
  WITH s AS (
    SELECT h.product_id, h.chain_id, h.store_item_key, (h.scanned_at AT TIME ZONE 'UTC')::date AS dia,
           (array_agg(h.price ORDER BY h.scanned_at DESC))[1] AS price
      FROM public.chain_price_history h
      JOIN public.products p ON p.id = h.product_id
     WHERE h.scanned_at >= now() - make_interval(days => d) AND h.price > 0 AND h.store_item_key IS NOT NULL
       AND (p_chain IS NULL OR p_chain = 'all' OR h.chain_id = p_chain)
       AND (p_category IS NULL OR p_category = 'all' OR p.category = p_category)
     GROUP BY 1, 2, 3, 4
  )
  SELECT product_id, chain_id, store_item_key, count(*)::int AS n_days, min(price) AS mn, max(price) AS mx, round(avg(price), 2) AS av,
         (array_agg(price ORDER BY dia))[1] AS first_p, (array_agg(price ORDER BY dia DESC))[1] AS last_p,
         avg(price) FILTER (WHERE dia < v_mid) AS h1, avg(price) FILTER (WHERE dia >= v_mid) AS h2
    FROM s GROUP BY product_id, chain_id, store_item_key;

  SELECT coalesce(jsonb_agg(x ORDER BY (x->>'amplitude')::numeric DESC), '[]'::jsonb) INTO v_items FROM (
    SELECT jsonb_build_object('product_id', v.product_id, 'produto', p.name, 'categoria', coalesce(p.category, '—'),
             'chain_id', v.chain_id, 'rede', coalesce(sc.name, v.chain_id), 'dias', v.n_days, 'min', v.mn, 'max', v.mx, 'media', v.av,
             'primeiro', v.first_p, 'ultimo', v.last_p, 'amplitude', round(((v.mx - v.mn) / v.mn * 100)::numeric, 2),
             'metade1', round(v.h1, 4), 'metade2', round(v.h2, 4)) AS x
      FROM _vol v JOIN public.products p ON p.id = v.product_id LEFT JOIN public.supermarket_chains sc ON sc.id = v.chain_id
     WHERE v.n_days >= 2
     ORDER BY (v.mx - v.mn) / v.mn DESC LIMIT 1000
  ) q;

  SELECT jsonb_build_object(
           'itens', count(*) FILTER (WHERE n_days >= 2),
           'produtos', count(DISTINCT product_id) FILTER (WHERE n_days >= 2),
           'redes', count(DISTINCT chain_id) FILTER (WHERE n_days >= 2),
           'alta_volatilidade', count(*) FILTER (WHERE n_days >= 2 AND (mx - mn) / mn > 0.10),
           'amplitude_media', round(avg((mx - mn) / mn * 100) FILTER (WHERE n_days >= 2), 2),
           'produtos_total', v_total_products,
           'produtos_com_preco', count(DISTINCT product_id))
    INTO v_totals FROM _vol;

  SELECT coalesce(jsonb_agg(jsonb_build_object('chain_id', r.chain_id, 'rede', coalesce(sc.name, r.chain_id), 'cobertura',
           round((r.prods::numeric / nullif(v_total_products, 0) * 100), 1), 'variacao_media', r.chg) ORDER BY r.prods DESC), '[]'::jsonb)
    INTO v_heat FROM (
      SELECT chain_id, count(DISTINCT product_id) AS prods,
             round(avg((last_p - first_p) / first_p * 100) FILTER (WHERE n_days >= 2), 2) AS chg
        FROM _vol GROUP BY chain_id) r
    LEFT JOIN public.supermarket_chains sc ON sc.id = r.chain_id;

  RETURN jsonb_build_object('dias', d, 'itens', v_items, 'totais', v_totals, 'cobertura_por_rede', v_heat);
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_price_volatility(integer, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_price_volatility(integer, text, text) FROM anon, PUBLIC;
