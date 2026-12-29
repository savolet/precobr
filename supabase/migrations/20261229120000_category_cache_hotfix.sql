-- HOTFIX (29/12/2026): a nova segment_category (63 regex por item) estourou o statement_timeout das telas de Meus Gastos.
-- Causa MEDIDA: 41,9 s para 1.648 itens (~25 ms/item). O PostgreSQL guarda so 32 regex compiladas; com 63 regras cada chamada recompila quase todas.
-- Correcao: cache (segmento, ncm, nome normalizado) -> categoria base, preenchido em lote por cron; a escolha do usuario continua por cima (e por pessoa).
-- Se faltar linha no cache, calcula na hora (correto, so mais lento): o resultado NUNCA muda, so a velocidade.
-- Regras/mapa alterados limpam o cache; o cron reabastece. Cache so tem nome de produto + NCM (nada pessoal).
-- ROLLBACK: select cron.unschedule('category-cache-fill'); recriar segment_category da migracao 20261229100000; drop function fill_segment_category_cache(int), segment_category_compute(text,text,text); drop table segment_category_cache;

CREATE TABLE IF NOT EXISTS public.segment_category_cache (
  segmento text NOT NULL,
  ncm      text NOT NULL,
  name_key text NOT NULL,
  category text NOT NULL,
  PRIMARY KEY (segmento, ncm, name_key)
);
ALTER TABLE public.segment_category_cache ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS read_segment_category_cache ON public.segment_category_cache;
CREATE POLICY read_segment_category_cache ON public.segment_category_cache FOR SELECT USING (true);
GRANT SELECT ON public.segment_category_cache TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.segment_category_compute(p_segmento text, p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH n AS (SELECT regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g') AS d, public.spending_name_key(p_nome) AS nm)
  SELECT coalesce(
    -- 2. NCM de 4+ digitos: do segmento, depois do supermercado (o prefixo mais longo vence)
    (SELECT m.category FROM public.segment_category_map m, n
      WHERE m.segmento = p_segmento AND length(m.ncm_prefix) >= 4 AND n.d LIKE m.ncm_prefix || '%'
      ORDER BY length(m.ncm_prefix) DESC LIMIT 1),
    (SELECT m.category FROM public.segment_category_map m, n
      WHERE m.segmento = 'supermercado' AND length(m.ncm_prefix) >= 4 AND n.d LIKE m.ncm_prefix || '%'
      ORDER BY length(m.ncm_prefix) DESC LIMIT 1),
    -- 3. palavras-chave: casos especiais primeiro; depois a palavra mais a esquerda no nome (o substantivo principal vem primeiro)
    (SELECT r.category FROM public.segment_keyword_rules r, n
      WHERE r.segmento IN (p_segmento, 'supermercado') AND n.nm ~ r.padrao
      ORDER BY (r.segmento = p_segmento) DESC, r.precedencia,
               CASE WHEN r.precedencia = 1 THEN regexp_instr(n.nm, r.padrao) ELSE 0 END, r.prioridade
      LIMIT 1),
    -- 4. capitulo do NCM (2 digitos) como reserva
    (SELECT m.category FROM public.segment_category_map m, n
      WHERE m.segmento IN (p_segmento, 'supermercado') AND length(m.ncm_prefix) < 4 AND n.d LIKE m.ncm_prefix || '%'
      ORDER BY (m.segmento = p_segmento) DESC, length(m.ncm_prefix) DESC LIMIT 1),
    'Outros');
$$;

CREATE OR REPLACE FUNCTION public.segment_category(p_segmento text, p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT o.category FROM public.spending_item_overrides o
      WHERE o.user_id = auth.uid() AND o.name_key = public.spending_name_key(p_nome)),
    (SELECT c.category FROM public.segment_category_cache c
      WHERE c.segmento = p_segmento AND c.ncm = regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g')
        AND c.name_key = public.spending_name_key(p_nome)),
    public.segment_category_compute(p_segmento, p_ncm, p_nome));
$$;

CREATE OR REPLACE FUNCTION public.fill_segment_category_cache(p_limit integer DEFAULT 200)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE n integer;
BEGIN
  WITH keys AS (
    SELECT DISTINCT p.segmento, regexp_replace(coalesce(p.ncm, ''), '[^0-9]', '', 'g') AS ncm,
           public.spending_name_key(p.nome_produto) AS nm
      FROM public.nfe_product_prices p WHERE p.segmento IS NOT NULL
  ), todo AS (
    SELECT k.* FROM keys k
     WHERE NOT EXISTS (SELECT 1 FROM public.segment_category_cache c
                        WHERE c.segmento = k.segmento AND c.ncm = k.ncm AND c.name_key = k.nm)
     LIMIT greatest(p_limit, 1)
  ), ins AS (
    INSERT INTO public.segment_category_cache (segmento, ncm, name_key, category)
    SELECT segmento, ncm, nm, public.segment_category_compute(segmento, ncm, nm) FROM todo
    ON CONFLICT DO NOTHING RETURNING 1
  )
  SELECT count(*) INTO n FROM ins;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.fill_segment_category_cache(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fill_segment_category_cache(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.clear_segment_category_cache()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN DELETE FROM public.segment_category_cache WHERE true; RETURN NULL; END;
$$;
DROP TRIGGER IF EXISTS trg_clear_cache_rules ON public.segment_keyword_rules;
CREATE TRIGGER trg_clear_cache_rules AFTER INSERT OR UPDATE OR DELETE ON public.segment_keyword_rules
  FOR EACH STATEMENT EXECUTE FUNCTION public.clear_segment_category_cache();
DROP TRIGGER IF EXISTS trg_clear_cache_map ON public.segment_category_map;
CREATE TRIGGER trg_clear_cache_map AFTER INSERT OR UPDATE OR DELETE ON public.segment_category_map
  FOR EACH STATEMENT EXECUTE FUNCTION public.clear_segment_category_cache();

SELECT cron.schedule('category-cache-fill', '* * * * *', $cron$select public.fill_segment_category_cache(150)$cron$);
