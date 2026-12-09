-- NÃO reaplicar sozinha: substituída em parte por 20261208150000_segment_isolation.sql (reaplicar esta regride proteções posteriores).
-- Endurece a classificacao por nome (T3 fix 1): um regex invalido em segment_name_rules nunca bloqueia a importacao.
-- (a) Validacao na escrita: trigger rejeita padrao invalido com mensagem clara (admin ve o erro na hora).
-- (b) Fail-soft na leitura: segment_by_header vira plpgsql e ignora um padrao invalido que tenha escapado da validacao
--     (cai na proxima regra / em outros/padrao), em vez de abortar o INSERT da nota.
-- (c) set_my_nfe_segment: falha explicita se o UPDATE nao alcancou a nota.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secoes T1-T3, 3.11-3.12)
-- ROLLBACK:   drop trigger segment_name_rules_validate on segment_name_rules; drop function segment_name_rules_validate_fn();
--             reaplicar segment_by_header e set_my_nfe_segment de 20261208120000_classify_nfe_segment.sql
--             (drop function segment_by_header(uuid, text, text, text) antes, pois muda a linguagem).

-- 1. Validacao do padrao na escrita ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.segment_name_rules_validate_fn()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
BEGIN
  IF NEW.pattern IS NULL OR btrim(NEW.pattern) = '' THEN
    RAISE EXCEPTION 'padrão de regex vazio em segment_name_rules' USING ERRCODE = '22023';
  END IF;
  BEGIN
    PERFORM '' ~* NEW.pattern;
  EXCEPTION WHEN invalid_regular_expression THEN
    RAISE EXCEPTION 'padrão de regex inválido em segment_name_rules: %', SQLERRM USING ERRCODE = '22023';
  END;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS segment_name_rules_validate ON public.segment_name_rules;
CREATE TRIGGER segment_name_rules_validate
  BEFORE INSERT OR UPDATE OF pattern ON public.segment_name_rules
  FOR EACH ROW EXECUTE FUNCTION public.segment_name_rules_validate_fn();

REVOKE ALL ON FUNCTION public.segment_name_rules_validate_fn() FROM PUBLIC, anon, authenticated;

-- 2. segment_by_header fail-soft (mesma assinatura, mesmas regras 0-2; padrao invalido e pulado) -------------------
CREATE OR REPLACE FUNCTION public.segment_by_header(p_user_id uuid, p_cnpj text, p_nome text, p_fantasia text)
RETURNS TABLE (segmento text, origem text)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_root text := left(regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g'), 8);
  v_txt  text := coalesce(p_fantasia, '') || ' ' || coalesce(p_nome, '');
  v_seg  text;
  r      record;
  v_hit  boolean;
BEGIN
  -- regra 0: regra pessoal (RLS: so as linhas do proprio usuario)
  SELECT u.segmento INTO v_seg
    FROM public.user_store_segments u
    JOIN public.market_segments s ON s.id = u.segmento AND s.ativo
   WHERE u.user_id = p_user_id AND u.cnpj_root = v_root;
  IF v_seg IS NOT NULL THEN
    RETURN QUERY SELECT v_seg, 'usuario'::text; RETURN;
  END IF;

  -- regra 1: rede pelo CNPJ raiz
  SELECT m.segmento INTO v_seg
    FROM public.nfe_rede_map m
    JOIN public.market_segments s ON s.id = m.segmento AND s.ativo
   WHERE m.cnpj_root = v_root;
  IF v_seg IS NOT NULL THEN
    RETURN QUERY SELECT v_seg, 'rede'::text; RETURN;
  END IF;

  -- regra 2: primeira regra de nome que casar, por prioridade; padrao invalido e ignorado
  FOR r IN SELECT n.segmento AS seg, n.pattern AS pat
             FROM public.segment_name_rules n
             JOIN public.market_segments s ON s.id = n.segmento AND s.ativo
            ORDER BY n.prioridade, n.id LOOP
    BEGIN
      v_hit := v_txt ~* r.pat;
    EXCEPTION WHEN invalid_regular_expression THEN
      v_hit := false;
    END;
    IF v_hit THEN
      RETURN QUERY SELECT r.seg, 'nome'::text; RETURN;
    END IF;
  END LOOP;

  RETURN QUERY SELECT 'outros'::text, 'padrao'::text;
END; $$;

REVOKE ALL ON FUNCTION public.segment_by_header(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.segment_by_header(uuid, text, text, text) TO authenticated;

-- 3. set_my_nfe_segment: o UPDATE precisa alcancar a nota -----------------------------------------------------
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

REVOKE ALL ON FUNCTION public.set_my_nfe_segment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_nfe_segment(uuid, text) TO authenticated;
