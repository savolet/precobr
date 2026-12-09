-- NÃO reaplicar sozinha: substituída em parte por 20261208121000_segment_rules_hardening.sql e 20261208150000_segment_isolation.sql (reaplicar esta regride proteções posteriores).
-- Classificacao automatica do segmento da nota (regras 0-3) e correcao pelo usuario.
-- Ordem: 0 regra pessoal do usuario para a loja (user_store_segments, origem 'usuario'); 1 raiz do CNPJ em nfe_rede_map
-- ('rede'); 2 primeira segment_name_rules que casar por prioridade ('nome'); sem casar -> ('outros','padrao').
-- Regras 0-2 rodam no trigger BEFORE INSERT; a regra 3 (itens com NCM decisivo >= 50% do valor, origem 'itens') roda em
-- classify_nfe_segment depois que os itens foram gravados. Classificacao automatica nunca sobrescreve origem 'usuario'.
-- Nenhum nome de segmento e regra de protecao aqui; 'outros' e so o destino padrao.
-- Notas criadas depois da T1 (>= 2026-12-08) que ficaram 'legado' so porque o trigger ainda nao existia viram 'padrao'
-- e sao classificadas; notas mais antigas continuam 'legado' (so aparecem em segment_divergence_report).
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1-T3)
-- ROLLBACK:   drop trigger nfe_imports_classify on nfe_imports;
--             drop function nfe_imports_classify_fn(), classify_nfe_segment(uuid), set_my_nfe_segment(uuid, text),
--               segment_divergence_report(), segment_by_items(uuid), segment_by_header(uuid, text, text, text);
--             drop table user_store_segments;
--             update nfe_imports set segmento = 'supermercado', segmento_origem = 'legado'
--              where created_at >= '2026-12-08 00:00:00+00' and segmento_origem in ('padrao','rede','nome','itens');

-- 1. Regra pessoal do usuario por loja (raiz do CNPJ) ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_store_segments (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cnpj_root  text NOT NULL CHECK (cnpj_root ~ '^[0-9]{8}$'),
  segmento   text NOT NULL REFERENCES public.market_segments(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cnpj_root)
);

ALTER TABLE public.user_store_segments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_store_segments_own ON public.user_store_segments;
CREATE POLICY user_store_segments_own ON public.user_store_segments FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.user_store_segments FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_store_segments TO authenticated;

-- 2. Regras 0-2 pelo cabecalho (SECURITY INVOKER: a regra 0 so enxerga as linhas do proprio usuario via RLS) ----
CREATE OR REPLACE FUNCTION public.segment_by_header(p_user_id uuid, p_cnpj text, p_nome text, p_fantasia text)
RETURNS TABLE (segmento text, origem text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH k AS (SELECT left(regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g'), 8) AS cnpj_root,
                    coalesce(p_fantasia, '') || ' ' || coalesce(p_nome, '') AS txt)
  SELECT x.segmento, x.origem
    FROM (
      SELECT u.segmento, 'usuario'::text AS origem, 0 AS regra, 0 AS prioridade, 0::bigint AS desempate
        FROM k
        JOIN public.user_store_segments u ON u.user_id = p_user_id AND u.cnpj_root = k.cnpj_root
        JOIN public.market_segments s ON s.id = u.segmento AND s.ativo
      UNION ALL
      SELECT m.segmento, 'rede', 1, 0, 0
        FROM k
        JOIN public.nfe_rede_map m ON m.cnpj_root = k.cnpj_root
        JOIN public.market_segments s ON s.id = m.segmento AND s.ativo
      UNION ALL
      SELECT r.segmento, 'nome', 2, r.prioridade, r.id
        FROM k
        JOIN public.segment_name_rules r ON k.txt ~* r.pattern
        JOIN public.market_segments s ON s.id = r.segmento AND s.ativo
      UNION ALL
      SELECT 'outros', 'padrao', 3, 0, 0
    ) x
   ORDER BY x.regra, x.prioridade, x.desempate
   LIMIT 1;
$$;

-- 3. Regra 3 pelos itens: segmento cujos NCMs DECISIVOS (prefixo decisivo mais longo vence) somam >= 50% do valor
--    dos itens; NULL se nenhum. SECURITY INVOKER: quem chama so soma itens que a RLS deixa ver.
CREATE OR REPLACE FUNCTION public.segment_by_items(p_import_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH it AS (
    SELECT coalesce(p.valor_total_item, p.quantidade * p.preco_unitario, 0) AS v,
           regexp_replace(coalesce(p.ncm, ''), '[^0-9]', '', 'g') AS ncm
      FROM public.nfe_product_prices p
     WHERE p.nfe_import_id = p_import_id
  ), tot AS (
    SELECT sum(v) AS t FROM it
  ), m AS (
    SELECT it.v,
           (SELECT r.segmento
              FROM public.segment_item_rules r
              JOIN public.market_segments s ON s.id = r.segmento AND s.ativo
             WHERE r.decisivo AND it.ncm <> '' AND it.ncm LIKE r.ncm_prefix || '%'
             ORDER BY length(r.ncm_prefix) DESC, s.ordem, r.segmento
             LIMIT 1) AS seg
      FROM it
  )
  SELECT m.seg
    FROM m CROSS JOIN tot
    JOIN public.market_segments s ON s.id = m.seg
   WHERE tot.t > 0
   GROUP BY m.seg, s.ordem, tot.t
  HAVING sum(m.v) / tot.t >= 0.5
   ORDER BY sum(m.v) DESC, s.ordem, m.seg
   LIMIT 1;
$$;

-- 4. Trigger BEFORE INSERT: regras 0-2 (nao toca user_id nem person_id; convive com person_guard/user_immutable) ----
CREATE OR REPLACE FUNCTION public.nfe_imports_classify_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
BEGIN
  IF NEW.segmento_origem IS DISTINCT FROM 'usuario' THEN
    SELECT h.segmento, h.origem INTO NEW.segmento, NEW.segmento_origem
      FROM public.segment_by_header(NEW.user_id, NEW.emitente_cnpj, NEW.emitente_nome, NEW.emitente_fantasia) h;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS nfe_imports_classify ON public.nfe_imports;
CREATE TRIGGER nfe_imports_classify
  BEFORE INSERT ON public.nfe_imports
  FOR EACH ROW EXECUTE FUNCTION public.nfe_imports_classify_fn();

-- 5. RPC: regra 3 depois que os itens foram gravados -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.classify_nfe_segment(p_import_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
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

-- 6. RPC: correcao pelo usuario (vale para a nota e, como regra 0, para as proximas notas da mesma loja) ---------
CREATE OR REPLACE FUNCTION public.set_my_nfe_segment(p_import_id uuid, p_segmento text)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  r      record;
  v_cnpj text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.market_segments s WHERE s.id = p_segmento AND s.ativo) THEN
    RAISE EXCEPTION 'segmento inválido' USING ERRCODE = '22023';
  END IF;
  SELECT i.user_id, i.person_id, i.emitente_cnpj INTO r
    FROM public.nfe_imports i WHERE i.id = p_import_id;
  IF NOT FOUND OR NOT coalesce(public.nfe_is_mine(r.user_id, r.person_id), false) THEN
    RAISE EXCEPTION 'nota não encontrada' USING ERRCODE = '42501';
  END IF;
  UPDATE public.nfe_imports i SET segmento = p_segmento, segmento_origem = 'usuario' WHERE i.id = p_import_id;
  -- so CNPJ (14 digitos) vira regra da loja; nunca grava raiz de outro tipo de documento
  v_cnpj := regexp_replace(coalesce(r.emitente_cnpj, ''), '[^0-9]', '', 'g');
  IF length(v_cnpj) = 14 THEN
    INSERT INTO public.user_store_segments (user_id, cnpj_root, segmento)
    VALUES (auth.uid(), left(v_cnpj, 8), p_segmento)
    ON CONFLICT (user_id, cnpj_root) DO UPDATE SET segmento = EXCLUDED.segmento, updated_at = now();
  END IF;
END; $$;

-- 7. Relatorio (admin): o que as regras 1-3 sugeririam para as notas legado que divergem do segmento atual -------
--    SECURITY DEFINER para ler todas as notas; devolve so ids e segmentos (nada de emitente nem itens).
CREATE OR REPLACE FUNCTION public.segment_divergence_report()
RETURNS TABLE (import_id uuid, atual text, sugerido text, origem_sugerida text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT q.id, q.atual, q.sugerido, q.origem_sugerida
    FROM (
      SELECT i.id, i.segmento AS atual,
             coalesce(it.seg, h.segmento) AS sugerido,
             CASE WHEN it.seg IS NOT NULL THEN 'itens' ELSE h.origem END AS origem_sugerida
        FROM public.nfe_imports i
       CROSS JOIN LATERAL public.segment_by_header(NULL, i.emitente_cnpj, i.emitente_nome, i.emitente_fantasia) h
        LEFT JOIN LATERAL (SELECT public.segment_by_items(i.id) AS seg WHERE h.origem = 'padrao') it ON true
       WHERE i.segmento_origem = 'legado'
    ) q
   WHERE q.sugerido IS DISTINCT FROM q.atual;
END; $$;

-- 8. Privilegios ------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.segment_by_header(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.segment_by_items(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.classify_nfe_segment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_my_nfe_segment(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.segment_divergence_report() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.nfe_imports_classify_fn() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.segment_by_header(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.segment_by_items(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.classify_nfe_segment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_nfe_segment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.segment_divergence_report() TO authenticated;

-- 9. Notas criadas apos a T1 que ficaram 'legado' por falta do trigger: 'padrao' e classificadas (regras 0-2, depois 3) -
UPDATE public.nfe_imports SET segmento_origem = 'padrao'
 WHERE created_at >= '2026-12-08 00:00:00+00' AND segmento_origem = 'legado';

UPDATE public.nfe_imports i SET segmento = h.segmento, segmento_origem = h.origem
  FROM public.nfe_imports j
 CROSS JOIN LATERAL public.segment_by_header(j.user_id, j.emitente_cnpj, j.emitente_nome, j.emitente_fantasia) h
 WHERE j.id = i.id AND i.segmento_origem = 'padrao';

UPDATE public.nfe_imports i SET segmento = s.seg, segmento_origem = 'itens'
  FROM (SELECT n.id, public.segment_by_items(n.id) AS seg
          FROM public.nfe_imports n WHERE n.segmento_origem = 'padrao') s
 WHERE s.id = i.id AND s.seg IS NOT NULL;
