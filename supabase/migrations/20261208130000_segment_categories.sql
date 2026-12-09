-- Categorias por segmento de mercado, com prefixo NCM de tamanho variavel (2 a 8 digitos; o prefixo mais longo vence).
-- segment_category(segmento, ncm, nome): 1 prefixo mais longo do proprio segmento; 2 prefixo mais longo de 'supermercado' (mapa generico por capitulo);
-- 3 heuristica por palavras-chave do nome (a mesma de spending_category); 4 'Outros'. spending_category passa a delegar para o supermercado (resultado identico).
-- ACCEPTANCE: supabase/tests/segments_acceptance.sql secao T4 (+ comparacao manual antes/depois de spending_category sobre nfe_product_prices).
-- ROLLBACK: reaplicar o corpo de spending_category de 20261206180000_spending_category_fallback.sql; drop function public.segment_category(text, text, text); drop table public.segment_category_map;

CREATE TABLE IF NOT EXISTS public.segment_category_map (
  segmento   text NOT NULL REFERENCES public.market_segments(id),
  ncm_prefix text NOT NULL CHECK (ncm_prefix ~ '^[0-9]{2,8}$'),
  category   text NOT NULL,
  PRIMARY KEY (segmento, ncm_prefix)
);
ALTER TABLE public.segment_category_map ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_segment_category_map ON public.segment_category_map;
CREATE POLICY public_read_segment_category_map ON public.segment_category_map FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_segment_category_map ON public.segment_category_map;
CREATE POLICY admin_write_segment_category_map ON public.segment_category_map FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- Sementes: supermercado = copia do mapa por capitulo; farmacia conforme a spec.
INSERT INTO public.segment_category_map (segmento, ncm_prefix, category)
SELECT 'supermercado', chapter, category FROM public.ncm_category_map
ON CONFLICT (segmento, ncm_prefix) DO NOTHING;

INSERT INTO public.segment_category_map (segmento, ncm_prefix, category) VALUES
  ('farmacia', '3003', 'Medicamentos'), ('farmacia', '3004', 'Medicamentos'),
  ('farmacia', '3005', 'Curativos e primeiros socorros'), ('farmacia', '3006', 'Curativos e primeiros socorros'),
  ('farmacia', '3305', 'Higiene pessoal'), ('farmacia', '3306', 'Higiene pessoal'), ('farmacia', '3307', 'Higiene pessoal'), ('farmacia', '3401', 'Higiene pessoal'),
  ('farmacia', '3304', 'Dermocosméticos e beleza'),
  ('farmacia', '9619', 'Fraldas e absorventes'), ('farmacia', '4818', 'Fraldas e absorventes'),
  ('farmacia', '2106', 'Suplementos e nutrição'), ('farmacia', '1901', 'Suplementos e nutrição'), ('farmacia', '2202', 'Suplementos e nutrição'),
  ('farmacia', '9018', 'Aparelhos e acessórios'), ('farmacia', '9019', 'Aparelhos e acessórios'), ('farmacia', '9021', 'Aparelhos e acessórios'),
  ('farmacia', '9025', 'Aparelhos e acessórios'), ('farmacia', '4015', 'Aparelhos e acessórios')
ON CONFLICT (segmento, ncm_prefix) DO NOTHING;

CREATE OR REPLACE FUNCTION public.segment_category(p_segmento text, p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH n AS (SELECT regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g') AS d)
  SELECT coalesce(
    (SELECT m.category FROM public.segment_category_map m, n
      WHERE m.segmento = p_segmento AND n.d LIKE m.ncm_prefix || '%'
      ORDER BY length(m.ncm_prefix) DESC LIMIT 1),
    (SELECT m.category FROM public.segment_category_map m, n
      WHERE m.segmento = 'supermercado' AND n.d LIKE m.ncm_prefix || '%'
      ORDER BY length(m.ncm_prefix) DESC LIMIT 1),
    CASE
      WHEN lower(p_nome) ~ 'banana|tomate|batata|cebola|alho|alface|fruta|laranja|ma[cç][aã]|mam[aã]o|uva|ab[oó]bora|cenoura|lim[aã]o|abacaxi|melancia|piment|pepino|couve|repolho|br[oó]colis|chuchu|mandioca|verdura|legume' THEN 'Hortifrúti'
      WHEN lower(p_nome) ~ 'carne|frango|lingui[cç]|peixe|bov|su[ií]n|bife|costela|hamb[uú]rguer|salsicha|presunto|mortadela|bacon|fil[eé]|coxa|peito|a[cç]ougue|pat[eê]nio|alcatra|contra' THEN 'Carnes, aves e peixes'
      WHEN lower(p_nome) ~ 'leite|queijo|iogurte|ovo|manteiga|requeij|margarina|creme de leite|nata|coalhada|mussarela|mu[cç]arela' THEN 'Laticínios e ovos'
      WHEN lower(p_nome) ~ 'p[aã]o|biscoit|bolach|macarr|massa|bolo|torrada|pizza|lasanha|rosca|croissant' THEN 'Massas, pães e biscoitos'
      WHEN lower(p_nome) ~ 'refri|suco|cerveja|[aá]gua|vinho|energ[eé]tico|ch[aá] pronto|guaran[aá]|coca|refrigerante|cachaça|vodka|whisky' THEN 'Bebidas'
      WHEN lower(p_nome) ~ 'arroz|feij[aã]o|farinha|[oó]leo|farofa|lentilha|gr[aã]o|milho|aveia|fub[aá]' THEN 'Grãos, farinhas e óleos'
      WHEN lower(p_nome) ~ 'caf[eé]|ch[aá] |tempero|sal |pimenta|or[eé]gano|colorau|especiaria' THEN 'Café, chá e temperos'
      WHEN lower(p_nome) ~ 'a[cç][uú]car|chocolate|bala|sorvete|doce|bombom|goma|gelatina|achocolat|confeit' THEN 'Açúcar, doces e chocolates'
      WHEN lower(p_nome) ~ 'molho|conserva|enlat|extrato|ketchup|maionese|mostarda|azeitona|palmito|sardinha|atum|geleia|sopa' THEN 'Conservas, molhos e sucos'
      WHEN lower(p_nome) ~ 'sab[aã]o|detergente|amaciante|desinfetante|limpa|esponja|[aá]gua sanit|alvejante|multiuso|lava' THEN 'Limpeza'
      WHEN lower(p_nome) ~ 'shampoo|xampu|sabonete|creme dental|pasta de dente|papel higi|absorvente|desodorante|fralda|escova|condicionador' THEN 'Higiene pessoal'
      ELSE 'Outros'
    END
  );
$$;

CREATE OR REPLACE FUNCTION public.spending_category(p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$ SELECT public.segment_category('supermercado', p_ncm, p_nome) $$;

REVOKE ALL ON FUNCTION public.segment_category(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.segment_category(text, text, text) TO anon, authenticated, service_role;
