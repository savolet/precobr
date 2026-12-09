-- Soma da casa: dona da nota sem person_id = a pessoa 'ativo' do proprio importador (T5 fix 1).
-- Achado da revisao: 'casa' so olhava person_id, mas nenhum caminho de importacao grava person_id (spec sec. 6: "sem domicilio,
-- person_id fica nulo e vale user_id"), entao 'casa' = 'eu' na pratica. Agora a pessoa dona da nota e
-- coalesce(person_id, linha household_people 'ativo' do importador) e a mesma porta de antes vale para ela: pessoa 'ativo'
-- em my_household_id() e segmento compartilhado (household_share.compartilha; sem linha: NOT market_segments.sensivel).
-- 'eu' inalterado. Convidado (nao 'ativo') e membro de outro domicilio continuam fora.
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (T5 5.9-5.11); python scripts/run_guardrails.py
-- ROLLBACK:   reaplicar spending_visible_nfe de 20261208140000_spending_by_segment.sql.

CREATE OR REPLACE FUNCTION public.spending_visible_nfe(p_scope text, p_segmento text)
RETURNS TABLE (nfe_id uuid)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH hh AS MATERIALIZED (
    SELECT CASE WHEN p_scope = 'casa' THEN public.my_household_id() END AS id
  )
  SELECT i.id
    FROM public.nfe_imports i
    CROSS JOIN hh
   WHERE (p_segmento IS NULL OR i.segmento = p_segmento)
     AND (i.user_id = auth.uid() OR i.person_id IS NOT NULL OR hh.id IS NOT NULL)   -- pre-filtro barato; a regra vem abaixo
     AND (public.nfe_is_mine(i.user_id, i.person_id)
          OR (hh.id IS NOT NULL AND EXISTS (
                SELECT 1
                  FROM public.household_people hp
                  JOIN public.market_segments ms ON ms.id = i.segmento
                  LEFT JOIN public.household_share hs ON hs.person_id = hp.id AND hs.segmento = i.segmento
                 WHERE hp.id = coalesce(i.person_id,
                                        (SELECT hp2.id FROM public.household_people hp2
                                          WHERE hp2.user_id = i.user_id AND hp2.status = 'ativo'
                                          ORDER BY hp2.id LIMIT 1))
                   AND hp.status = 'ativo'
                   AND hp.household_id = hh.id
                   AND coalesce(hs.compartilha, NOT ms.sensivel))));
$$;

REVOKE ALL ON FUNCTION public.spending_visible_nfe(text, text) FROM PUBLIC, anon, authenticated;
