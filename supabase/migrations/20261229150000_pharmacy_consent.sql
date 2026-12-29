-- Farmacia: categorias por produto (medicamentos etc.) SO com o aceite do dono das notas; sem aceite, tudo vira "Gasto com farmacia".
-- Motivo (LGPD, dado de saude): o nome de um medicamento revela condicao de saude. Padrao = desligado; o usuario liga/desliga na tela.
-- O aceite vale para as notas DO PROPRIO usuario (segment_category usa auth.uid()). Escolha manual do usuario por item (overrides) continua valendo.
-- LIMITE conhecido: no escopo 'casa' (ainda sem tela) o aceite aplicado seria o de quem consulta; antes de abrir a casa, tornar o aceite por dono da nota.
-- ROLLBACK: recriar segment_category de 20261229120000; delete from segment_keyword_rules where segmento='farmacia'; drop table user_pharmacy_consent; recriar my_category_groups de 20261229140000.
CREATE TABLE IF NOT EXISTS public.user_pharmacy_consent (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  detalhar   boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_pharmacy_consent ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_pharmacy_consent ON public.user_pharmacy_consent;
CREATE POLICY own_pharmacy_consent ON public.user_pharmacy_consent FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.user_pharmacy_consent TO authenticated;

-- regras de palavras da farmacia (vocabulario geral; so valem com o aceite)
INSERT INTO public.segment_keyword_rules (segmento, precedencia, prioridade, padrao, category)
SELECT 'farmacia', 1, v.prioridade, v.padrao, v.category FROM (VALUES
('Fraldas e absorventes',101,'(^|[^a-z])(fralda[a-z]*|absorvente[a-z]*|protetor diarios?|lenco umedecidos?|toalha umedecidas?)([^a-z]|$)'),
('Curativos e primeiros socorros',102,'(^|[^a-z])(curativo[a-z]*|band ?aid|esparadrapo|micropore|gaze[a-z]*|atadura[a-z]*|algodao|alcool|agua oxigenada|povidine|clorexidina|soro fisiologico|cotonete[a-z]*|luvas? (de )?procedimentos?|mascaras? cirurgicas?|compressas?|hastes? flexiveis?)([^a-z]|$)'),
('Aparelhos e acessórios',103,'(^|[^a-z])(termometro[a-z]*|seringa[a-z]*|agulha[a-z]*|inalador[a-z]*|nebulizador[a-z]*|medidor[a-z]*|glicosimetro|tensiometro|aparelho de pressao|lancetas?|fitas? teste|tiras? (de )?glicemia|bolsa termica|bolsa de agua)([^a-z]|$)'),
('Suplementos e nutrição',104,'(^|[^a-z])(vitamina[a-z]*|suplemento[a-z]*|whey|creatina|colageno|omega|multivitaminico|polivitaminico|probiotico[a-z]*|melatonina|magnesio|zinco|calcio|fortificante|vit c|vit d|bcaa)([^a-z]|$)'),
('Dermocosméticos e beleza',105,'(^|[^a-z])(protetor solar|filtro solar|hidratante[a-z]*|locao|creme facial|serum|esfoliante|demaquilante|agua micelar|batom|base liquida|po compacto|maquiagem|esmalte|removedor de esmalte|perfume|colonia|anti ?rugas|anti ?idade|acne|clareador|cicatri[a-z]*|sabonete facial|tonico facial)([^a-z]|$)'),
('Higiene pessoal',106,'(^|[^a-z])(shampoo[a-z]*|xampu[a-z]*|condicionador[a-z]*|sabonete[a-z]*|desodorante[a-z]*|antitranspirante|creme dentals?|pasta de dentes?|pasta dentals?|escova dentals?|escova de dentes?|fio dentals?|enxaguante[a-z]*|antisseptico bucals?|laminas? de barbear|aparelho de barbear|barbear|papel higienico|lenco de papel|preservativo[a-z]*|camisinha[a-z]*|lubrificante[a-z]*|talco|cortador de unhas|alicate|lixa)([^a-z]|$)'),
('Medicamentos',107,'(^|[^a-z])(mg|mcg|comprimid[a-z]*|cpr|cps|caps[a-z]*|capsula[a-z]*|drageas?|xarope|suspensao oral|solucao oral|gotas|pomada|creme dermatologico|spray nasal|colirio|solucao nasal|injetavel|ampola|supositorio|pastilha[a-z]*|sache|efervescente|dipirona|paracetamol|ibuprofeno|dorflex|neosaldina|amoxicilina|azitromicina|omeprazol|losartana|metformina|sinvastatina|atenolol|dexametasona|prednisolona|loratadina|desloratadina|cetirizina|ranitidina|diclofenaco|nimesulida|buscopan|escopolamina|simeticona|bromoprida|dramin|clonazepam|sertralina|fluoxetina|escitalopram|anticoncepcional|levotiroxina|pantoprazol|ivermectina|nistatina|hipoglos|bepantol|cataflam|tylenol|novalgina|benegrip|torsilax|engov|aspirina|acido acetilsalicilico)([^a-z]|$)')
) AS v(category, prioridade, padrao);

CREATE OR REPLACE FUNCTION public.segment_category(p_segmento text, p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT o.category FROM public.spending_item_overrides o
      WHERE o.user_id = auth.uid() AND o.name_key = public.spending_name_key(p_nome)),
    CASE WHEN p_segmento = 'farmacia'
          AND NOT EXISTS (SELECT 1 FROM public.user_pharmacy_consent c WHERE c.user_id = auth.uid() AND c.detalhar)
         THEN 'Gasto com farmácia' END,
    (SELECT c.category FROM public.segment_category_cache c
      WHERE c.segmento = p_segmento AND c.ncm = regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g')
        AND c.name_key = public.spending_name_key(p_nome)),
    public.segment_category_compute(p_segmento, p_ncm, p_nome));
$$;

CREATE OR REPLACE FUNCTION public.my_category_groups()
RETURNS TABLE (grupo text, category text)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT g, c FROM (
    SELECT r.segmento AS g, r.category AS c FROM public.segment_keyword_rules r WHERE r.segmento IN ('supermercado', 'farmacia')
    UNION SELECT m.segmento, m.category FROM public.segment_category_map m WHERE m.segmento IN ('supermercado', 'farmacia')
    UNION SELECT 'farmacia', 'Gasto com farmácia'
    UNION SELECT u.grupo, u.nome FROM public.user_custom_categories u WHERE u.user_id = auth.uid()
  ) x WHERE c <> 'Outros' ORDER BY g, c;
$$;
NOTIFY pgrst, 'reload schema';
