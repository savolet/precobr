-- Isolamento dos agregados por segmento e bloqueio do admin no segmento sensivel (T6).
-- Contexto: notas de farmacia (dado de saude, LGPD art. 11) entraram em price_observations pelo refresh noturno, porque os
-- agregados nao olhavam o segmento. A partir daqui:
--  * nfe_product_prices.segmento: copia do segmento da nota, mantida SO por gatilho (INSERT/UPDATE do item forca o valor da
--    nota; AFTER UPDATE OF segmento em nfe_imports propaga). O cliente nao escolhe nem altera (sem UPDATE na coluna).
--  * nfe_imports.segmento/segmento_origem: o cliente nao escolhe no INSERT (o gatilho sempre reclassifica) nem altera por UPDATE
--    direto; o unico caminho e set_my_nfe_segment (ou classify_nfe_segment), agora SECURITY DEFINER com checagem explicita.
--  * is_shareable_item(segmento, ncm): market_segments.compartilhavel do segmento E NCM fora de 3003-3006 (medicamentos/curativos).
--  * refresh_price_observations(): a fonte 'nfe' e recalculada inteira (DELETE + INSERT) so com itens compartilhaveis;
--    refresh_cesta_nfe_prices(): idem no WHERE de src. Parte 'coleta' inalterada.
--  * admins_view_all_nfe_product_prices: admin nao le itens de segmento sensivel de terceiros (os proprios continuam pela
--    politica _select_mine). admins_view_all_nfe_imports inalterada (cabecalho visivel para suporte).
-- Outras tabelas/visoes que persistem linhas derivadas de price_observations/nfe_product_prices: nenhuma (price_index,
-- price_series_pairs e my_* sao funcoes calculadas na hora; nao ha materialized view). Ver relatorio da T6.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1-T6);
--             select refresh_price_observations(); select refresh_cesta_nfe_prices(); -> nenhuma linha source='nfe' de nota
--             com segmento nao compartilhavel; python scripts/run_guardrails.py -> exit 0.
-- ROLLBACK:   reaplicar refresh_price_observations de 20261206100000 e refresh_cesta_nfe_prices de 20261206160000;
--             reaplicar nfe_imports_classify_fn, classify_nfe_segment e set_my_nfe_segment de 20261208120000/20261208121000;
--             drop trigger nfe_product_prices_segment on nfe_product_prices; drop trigger nfe_imports_segment_propagate on nfe_imports;
--             drop function nfe_product_prices_segment_fn(), nfe_imports_segment_propagate_fn(), is_shareable_item(text, text);
--             recriar admins_view_all_nfe_product_prices com USING (has_min_role('admin'));
--             grant update on nfe_imports, nfe_product_prices to authenticated; alter table nfe_product_prices drop column segmento;
--             depois rodar os dois refresh.

-- 1. Coluna segmento no item + backfill pela nota ------------------------------------------------------------------
ALTER TABLE public.nfe_product_prices
  ADD COLUMN IF NOT EXISTS segmento text NOT NULL DEFAULT 'supermercado' REFERENCES public.market_segments(id);

UPDATE public.nfe_product_prices p SET segmento = i.segmento
  FROM public.nfe_imports i
 WHERE i.id = p.nfe_import_id AND p.segmento IS DISTINCT FROM i.segmento;

-- item sem nota (so contexto de servico) nunca entra em agregado compartilhavel
UPDATE public.nfe_product_prices p SET segmento = 'outros'
 WHERE p.nfe_import_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.nfe_imports i WHERE i.id = p.nfe_import_id);

CREATE INDEX IF NOT EXISTS nfe_product_prices_segmento_idx ON public.nfe_product_prices (segmento);

-- 2. Gatilho do item: segmento sempre o da nota (valor do cliente ignorado) -----------------------------------------
CREATE OR REPLACE FUNCTION public.nfe_product_prices_segment_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  NEW.segmento := coalesce((SELECT i.segmento FROM public.nfe_imports i WHERE i.id = NEW.nfe_import_id), 'outros');
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS nfe_product_prices_segment ON public.nfe_product_prices;
CREATE TRIGGER nfe_product_prices_segment
  BEFORE INSERT OR UPDATE ON public.nfe_product_prices
  FOR EACH ROW EXECUTE FUNCTION public.nfe_product_prices_segment_fn();

-- 3. Propagacao: mudou o segmento da nota -> itens acompanham ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nfe_imports_segment_propagate_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.nfe_product_prices p SET segmento = NEW.segmento
   WHERE p.nfe_import_id = NEW.id AND p.segmento IS DISTINCT FROM NEW.segmento;
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS nfe_imports_segment_propagate ON public.nfe_imports;
CREATE TRIGGER nfe_imports_segment_propagate
  AFTER UPDATE OF segmento ON public.nfe_imports
  FOR EACH ROW WHEN (OLD.segmento IS DISTINCT FROM NEW.segmento)
  EXECUTE FUNCTION public.nfe_imports_segment_propagate_fn();

REVOKE ALL ON FUNCTION public.nfe_product_prices_segment_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nfe_imports_segment_propagate_fn() FROM PUBLIC, anon, authenticated;

-- 4. Classificacao no INSERT: o cliente nao escolhe o segmento ao nascer (regras 0-2 sempre) --------------------------
CREATE OR REPLACE FUNCTION public.nfe_imports_classify_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
BEGIN
  SELECT h.segmento, h.origem INTO NEW.segmento, NEW.segmento_origem
    FROM public.segment_by_header(NEW.user_id, NEW.emitente_cnpj, NEW.emitente_nome, NEW.emitente_fantasia) h;
  RETURN NEW;
END; $$;

REVOKE ALL ON FUNCTION public.nfe_imports_classify_fn() FROM PUBLIC, anon, authenticated;

-- 5. Sem UPDATE direto do segmento pelo cliente (privilegio por coluna; demais colunas mantem UPDATE) ----------------
--    UPDATE na tabela cobre todas as colunas; por isso revoga-se o da tabela e concede-se coluna a coluna.
DO $$
DECLARE v_cols text;
BEGIN
  REVOKE UPDATE ON public.nfe_imports FROM authenticated;
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nfe_imports' AND column_name NOT IN ('segmento', 'segmento_origem');
  EXECUTE format('GRANT UPDATE (%s) ON public.nfe_imports TO authenticated', v_cols);

  REVOKE UPDATE ON public.nfe_product_prices FROM authenticated;
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nfe_product_prices' AND column_name <> 'segmento';
  EXECUTE format('GRANT UPDATE (%s) ON public.nfe_product_prices TO authenticated', v_cols);
END $$;

-- 6. RPCs de segmento: SECURITY DEFINER (unico caminho de escrita), checagens explicitas mantidas ---------------------
CREATE OR REPLACE FUNCTION public.classify_nfe_segment(p_import_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r     record;
  v_seg text;
  v_new text;
BEGIN
  SELECT i.user_id, i.person_id, i.segmento, i.segmento_origem INTO r
    FROM public.nfe_imports i WHERE i.id = p_import_id;
  IF NOT FOUND OR NOT coalesce(public.nfe_is_mine(r.user_id, r.person_id), false) THEN
    RAISE EXCEPTION 'nota não encontrada' USING ERRCODE = '42501';
  END IF;
  IF r.segmento_origem IN ('usuario', 'rede', 'nome', 'legado') THEN
    RETURN r.segmento;
  END IF;
  v_seg := public.segment_by_items(p_import_id);
  IF v_seg IS NULL THEN
    RETURN r.segmento;
  END IF;
  -- condicao repetida no UPDATE: uma correcao do usuario concorrente nunca e sobrescrita
  UPDATE public.nfe_imports i SET segmento = v_seg, segmento_origem = 'itens'
   WHERE i.id = p_import_id AND i.segmento_origem IN ('padrao', 'itens')
  RETURNING i.segmento INTO v_new;
  IF v_new IS NULL THEN
    SELECT i.segmento INTO v_new FROM public.nfe_imports i WHERE i.id = p_import_id;
  END IF;
  RETURN v_new;
END; $$;

CREATE OR REPLACE FUNCTION public.set_my_nfe_segment(p_import_id uuid, p_segmento text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r      record;
  v_cnpj text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.market_segments s WHERE s.id = p_segmento AND s.ativo) THEN
    RAISE EXCEPTION 'segmento inválido' USING ERRCODE = '22023';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'nota não encontrada' USING ERRCODE = '42501';
  END IF;
  SELECT i.user_id, i.person_id, i.emitente_cnpj INTO r
    FROM public.nfe_imports i WHERE i.id = p_import_id;
  IF NOT FOUND OR NOT coalesce(public.nfe_is_mine(r.user_id, r.person_id), false) THEN
    RAISE EXCEPTION 'nota não encontrada' USING ERRCODE = '42501';
  END IF;
  UPDATE public.nfe_imports i SET segmento = p_segmento, segmento_origem = 'usuario' WHERE i.id = p_import_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nota não encontrada' USING ERRCODE = '42501';
  END IF;
  -- so CNPJ (14 digitos) vira regra da loja; nunca grava raiz de outro tipo de documento
  v_cnpj := regexp_replace(coalesce(r.emitente_cnpj, ''), '[^0-9]', '', 'g');
  IF length(v_cnpj) = 14 THEN
    INSERT INTO public.user_store_segments (user_id, cnpj_root, segmento)
    VALUES (auth.uid(), left(v_cnpj, 8), p_segmento)
    ON CONFLICT (user_id, cnpj_root) DO UPDATE SET segmento = EXCLUDED.segmento, updated_at = now();
  END IF;
END; $$;

REVOKE ALL ON FUNCTION public.classify_nfe_segment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_my_nfe_segment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classify_nfe_segment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_nfe_segment(uuid, text) TO authenticated;

-- 7. Item compartilhavel: flag do segmento + NCM fora de 3003-3006 ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_shareable_item(p_segmento text, p_ncm text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT coalesce((SELECT s.compartilhavel FROM public.market_segments s WHERE s.id = p_segmento), false)
     AND regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g') !~ '^(3003|3004|3005|3006)';
$$;

REVOKE ALL ON FUNCTION public.is_shareable_item(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_shareable_item(text, text) TO authenticated;

-- 8. Admin nao le itens de segmento sensivel de terceiros ---------------------------------------------------------
DROP POLICY IF EXISTS "admins_view_all_nfe_product_prices" ON public.nfe_product_prices;
CREATE POLICY "admins_view_all_nfe_product_prices" ON public.nfe_product_prices
  FOR SELECT TO authenticated
  USING (public.has_min_role('admin')
         AND NOT EXISTS (SELECT 1 FROM public.market_segments s
                          WHERE s.id = nfe_product_prices.segmento AND s.sensivel));

-- 9. refresh_price_observations: fonte 'nfe' recalculada inteira, so itens compartilhaveis ---------------------------
CREATE OR REPLACE FUNCTION public.refresh_price_observations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_coleta integer;
  v_nfe    integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular as observacoes de preco';
  END IF;

  -- ── coleta nos sites: mediana do dia por rede e produto ──────────────────────────────────────────────────────────────
  WITH raw AS (
    SELECT chain_id, product_id, price, scanned_at FROM public.chain_price_history WHERE in_stock AND price > 0
    UNION
    SELECT chain_id, product_id, price, scanned_at FROM public.chain_prices WHERE in_stock AND price > 0
  ),
  daily AS (
    SELECT r.chain_id, r.product_id, (r.scanned_at AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
           (percentile_disc(0.5) WITHIN GROUP (ORDER BY r.price))::numeric AS price, count(*)::int AS n
      FROM raw r
     GROUP BY 1, 2, 3
  ),
  ins AS (
    INSERT INTO public.price_observations (source, chain_key, product_key, ean, unidade, price, observed_on, n_amostras)
    SELECT 'coleta', d.chain_id, 'prod:' || d.product_id, NULL, coalesce(lower(p.unit), ''), d.price, d.dia, d.n
      FROM daily d
      JOIN public.products p ON p.id = d.product_id
    ON CONFLICT (source, chain_key, product_key, unidade, observed_on)
    DO UPDATE SET price = EXCLUDED.price, n_amostras = EXCLUDED.n_amostras, updated_at = now()
    RETURNING 1
  )
  SELECT count(*) INTO v_coleta FROM ins;

  -- ── notas fiscais: fonte inteira recalculada (some o que deixou de ser compartilhavel), so itens compartilhaveis ─────
  DELETE FROM public.price_observations WHERE source = 'nfe';

  WITH src AS (
    SELECT coalesce(m.chain_id, 'nfe:' || left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8)) AS chain_key,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN 'ean:' || p.ean_gtin
                ELSE 'cod:' || coalesce(nullif(p.codigo_produto, ''), md5(lower(p.nome_produto))) END AS product_key,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN p.ean_gtin END AS ean,
           lower(coalesce(p.unidade, '')) AS unidade,
           p.preco_unitario AS price,
           (p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      FROM public.nfe_product_prices p
      JOIN public.user_profiles up ON up.id = p.user_id AND up.is_active
                                  AND up.role::text IN ('master_admin', 'admin', 'analyst')
      LEFT JOIN public.nfe_rede_map m ON m.cnpj_root = left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8)
     WHERE p.preco_unitario > 0 AND p.data_emissao IS NOT NULL
       AND public.is_shareable_item(p.segmento, p.ncm)
  ),
  daily AS (
    SELECT chain_key, product_key, max(ean) AS ean, unidade, dia,
           (percentile_disc(0.5) WITHIN GROUP (ORDER BY price))::numeric AS price, count(*)::int AS n
      FROM src
     GROUP BY chain_key, product_key, unidade, dia
  ),
  ins AS (
    INSERT INTO public.price_observations (source, chain_key, product_key, ean, unidade, price, observed_on, n_amostras)
    SELECT 'nfe', chain_key, product_key, ean, unidade, price, dia, n FROM daily
    RETURNING 1
  )
  SELECT count(*) INTO v_nfe FROM ins;

  RETURN jsonb_build_object(
    'coleta_upserts', v_coleta,
    'nfe_upserts', v_nfe,
    'total', (SELECT count(*) FROM public.price_observations)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_price_observations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_price_observations() TO authenticated;

-- 10. refresh_cesta_nfe_prices: so itens compartilhaveis (ja faz DELETE + INSERT) -----------------------------------
CREATE OR REPLACE FUNCTION public.refresh_cesta_nfe_prices()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '2min'
AS $$
DECLARE
  v_rows integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular os precos de nota fiscal';
  END IF;

  CREATE TEMP TABLE tmp_nfe_cesta ON COMMIT DROP AS
  WITH rules(item, basis, rx, excl, lo, hi) AS (VALUES
    ('cb-carne',  'kg', 'm[uú]sculo',                                   'hamburg|lingui|salsich|presunt|empanad|temper|caldo|nobre',                                      15::numeric, 200::numeric),
    ('cb-batata', 'kg', 'batata',                                       'palha|frit|doce|congel|chips|salgad|pur[eê]|snack|biscoit|bolinho|pizza',                         1,           30),
    ('cb-tomate', 'kg', 'tomate',                                       'molho|extrato|pelado|seco|polpa|catchup|ketchup|passata|cereja|sach|enlat|lata|ma[cç]o|suco|past|sopa|pizza|conserva|temper', 1, 40),
    ('cb-pao',    'kg', 'franc[eê]s|p[aã]o de sal|p[aã]ozinho',          'bisnag|hot ?dog|hamburg|forma|queijo|frango|molho|mostarda|batata|fritas|torrada|doce|integral|congel|mini|pacote|recheado|brioche|presunt', 5, 60),
    ('cb-banana', 'kg', 'banana',                                       'chips|passa|doce|bolo|gelo|barra|ma[cç]a|bombom|sorvete|iogurte|vitamina|suco|cereal|aveia|biscoit|geleia|gelatina', 2, 30),
    ('cb-banana', 'dz', 'banana',                                       'chips|passa|doce|bolo|gelo|barra|ma[cç]a|bombom|sorvete|iogurte|vitamina|suco|cereal|aveia|biscoit|geleia|gelatina', 3, 40)
  ),
  src AS (
    SELECT r.item, r.basis,
           left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) AS cnpj_root,
           CASE WHEN r.basis = 'kg' AND upper(coalesce(p.unidade, '')) IN ('KG', 'KGS') THEN p.preco_unitario
                WHEN r.basis = 'dz' AND upper(coalesce(p.unidade, '')) IN ('DZ', 'DZA', 'DUZIA', 'DÚZIA') THEN p.preco_unitario
                WHEN r.basis = 'dz' AND upper(coalesce(p.unidade, '')) IN ('UN', 'UND', 'UNID', 'UNIDADE', 'PC') THEN p.preco_unitario * 12
           END AS pr,
           r.lo, r.hi,
           p.nfe_import_id,
           p.data_emissao::date AS dia
      FROM public.nfe_product_prices p
      JOIN public.user_profiles up ON up.id = p.user_id AND up.is_active
                                  AND up.role::text IN ('master_admin', 'admin', 'analyst')
      JOIN rules r ON lower(p.nome_produto) ~ r.rx AND lower(p.nome_produto) !~ r.excl
     WHERE p.preco_unitario > 0
       AND p.data_emissao >= now() - interval '180 days'
       AND public.is_shareable_item(p.segmento, p.ncm)
  )
  SELECT s.item AS item_id, s.cnpj_root, s.basis,
         round((percentile_disc(0.5) WITHIN GROUP (ORDER BY s.pr))::numeric, 2) AS price_kg,
         count(*)::int AS n_itens,
         count(DISTINCT s.nfe_import_id)::int AS n_notas,
         max(s.dia) AS data_ref
    FROM src s
    JOIN public.nfe_rede_map m ON m.cnpj_root = s.cnpj_root
   WHERE s.pr BETWEEN s.lo AND s.hi
   GROUP BY s.item, s.basis, s.cnpj_root;

  SELECT count(*) INTO v_rows FROM tmp_nfe_cesta;

  DELETE FROM public.cesta_basica_nfe_prices;
  INSERT INTO public.cesta_basica_nfe_prices (item_id, cnpj_root, basis, price_kg, n_itens, n_notas, data_ref)
  SELECT item_id, cnpj_root, basis, price_kg, n_itens, n_notas, data_ref FROM tmp_nfe_cesta;

  RETURN jsonb_build_object(
    'rows', v_rows,
    'redes', (SELECT count(DISTINCT cnpj_root) FROM tmp_nfe_cesta),
    'itens', (SELECT count(DISTINCT item_id) FROM tmp_nfe_cesta)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_cesta_nfe_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_cesta_nfe_prices() TO authenticated;
