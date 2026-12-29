-- Categorias de gastos ricas e guiadas por dados (22/12/2026, a pedido do dono antes de carregar as notas de 2026).
-- Hoje a categoria sai de segment_category(segmento, ncm, nome): capitulo do NCM (2 digitos) e uma lista FIXA de palavras-chave dentro da funcao.
-- Aqui: (1) ~44 categorias; (2) regras de NCM de 4+ digitos; (3) palavras-chave numa TABELA editavel (sem nova migracao a cada ajuste);
-- (4) escolha do usuario por item ("perguntar"): spending_item_overrides vale para todas as notas dele, atuais e futuras.
-- Ordem: escolha do usuario > NCM 4+ digitos > palavras-chave (casos especiais primeiro; depois a palavra mais a ESQUERDA vence) > capitulo do NCM > 'Outros'.
-- Calibrado contra 947 nomes reais (1.459 itens): 96,6% classificados sem perguntar; o resto vai para a fila "Itens para classificar".
-- ROLLBACK: reaplicar o corpo de segment_category de 20261208130000_segment_categories.sql; drop das RPCs, drop table spending_item_overrides, segment_keyword_rules;
--           restaurar as linhas de capitulo de segment_category_map pelo mapa de 20261206170000_my_spending.sql.
-- ACCEPTANCE: select segment_category('supermercado','','agua mineral m lobato c/g 1500ml pet') = 'Agua'; ver supabase/tests/spending_categories_acceptance.sql


-- ── normalizacao do nome (sem acento, minusculo, espacos unicos): chave da escolha do usuario e entrada das regras ─────────────────
CREATE OR REPLACE FUNCTION public.spending_name_key(p_nome text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT translate(lower(btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'))),
                   'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
$$;

-- ── palavras-chave editaveis (leitura publica; escrita so admin) ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.segment_keyword_rules (
  id          bigserial PRIMARY KEY,
  segmento    text NOT NULL REFERENCES public.market_segments(id),
  precedencia smallint NOT NULL DEFAULT 1 CHECK (precedencia IN (0, 1)),  -- 0 = caso especial (vale antes de tudo); 1 = palavra mais a esquerda vence
  prioridade  integer NOT NULL,                                              -- desempate: menor primeiro
  padrao      text NOT NULL,                                                 -- regex POSIX sobre o nome normalizado (spending_name_key)
  category    text NOT NULL CHECK (btrim(category) <> '')
);
ALTER TABLE public.segment_keyword_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_segment_keyword_rules ON public.segment_keyword_rules;
CREATE POLICY public_read_segment_keyword_rules ON public.segment_keyword_rules FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_segment_keyword_rules ON public.segment_keyword_rules;
CREATE POLICY admin_write_segment_keyword_rules ON public.segment_keyword_rules FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- ── escolha do usuario por item (o "perguntar"): cada pessoa so ve e grava as PROPRIAS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.spending_item_overrides (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name_key   text NOT NULL CHECK (btrim(name_key) <> ''),
  category   text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 2 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, name_key)
);
ALTER TABLE public.spending_item_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_spending_item_overrides ON public.spending_item_overrides;
CREATE POLICY own_spending_item_overrides ON public.spending_item_overrides FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

TRUNCATE public.segment_keyword_rules RESTART IDENTITY;
INSERT INTO public.segment_keyword_rules (segmento, precedencia, prioridade, padrao, category) VALUES
  ('supermercado', 0, 1, '(^|[^a-z])(bife|file|iscas?|tiras?|milanesa|empanado)[a-z ]*frango', 'Aves'),
  ('supermercado', 0, 2, '(^|[^a-z])leite cond', 'Doces e sobremesas'),
  ('supermercado', 0, 3, '(^|[^a-z])(sals|sal ham)[a-z ]*', 'Frios e embutidos'),
  ('supermercado', 1, 4, '(^|[^a-z])(creme dentals?|pasta de dentes?|pasta dentals?|escova dentals?|escova de dentes?|fio dentals?|enxaguante[a-z]*|antisseptico bucals?)([^a-z]|$)', 'Higiene oral'),
  ('supermercado', 1, 5, '(^|[^a-z])(fralda[a-z]*|absorvente[a-z]*|protetor diarios?|lenco umedecidos?|toalha umedecidas?)([^a-z]|$)', 'Fraldas e absorventes'),
  ('supermercado', 1, 6, '(^|[^a-z])(papel higienicos?|papel toalhas?|guardanapos?|saco de lixos?|sacos de lixos?|saco para lixos?|copo descartavels?|prato descartavels?|filme pvcs?|filme plasticos?|papel aluminios?|papel manteigas?|papel aluminios?|marmitexs?|palito de dentes?|papel filtros?|lenco de papels?|papel lencos?|folha de aluminios?|saco plasticos?|saco zips?)([^a-z]|$)', 'Papel e descartáveis'),
  ('supermercado', 1, 7, '(^|[^a-z])(sabao em pos?|sabao liquidos?|sabao em barras?|amaciante[a-z]*|alvejante[a-z]*|tira manchass?|tira\-manchass?|lava roupas?|lava roupass?|lava\-roupass?|lava\-roupas?|barra de sabaos?|sabao de cocos?|detergente em pos?|agua sanitarias?|sabao[a-z]*)([^a-z]|$)', 'Lavanderia'),
  ('supermercado', 1, 8, '(^|[^a-z])(detergente[a-z]*|desinfetante[a-z]*|limpador[a-z]*|limpas?|multiusos?|esponja[a-z]*|bucha[a-z]*|inseticida[a-z]*|repelente[a-z]*|lustra[a-z]*|ceras?|saponaceos?|limpa vidros?|limpa vidross?|desengordurantes?|sapolios?|sapolios?|alcool etilicos?|alcool 70s?|alcools?|pano de chaos?|pano multiusos?|rodos?|vassoura[a-z]*|naftalinas?|odorizador[a-z]*|aromatizador[a-z]*|purificador de ars?|lysoforms?|pinho sols?|qboas?|candidas?|cloros?|soda causticas?)([^a-z]|$)', 'Limpeza da casa'),
  ('supermercado', 1, 9, '(^|[^a-z])(shampoo[a-z]*|xampu[a-z]*|condicionador[a-z]*|creme para pentears?|tintura[a-z]*|coloracaos?|gel fixadors?|mascara capilars?|creme de cabelos?|leave\-ins?|leave ins?|finalizador[a-z]*)([^a-z]|$)', 'Cabelos'),
  ('supermercado', 1, 10, '(^|[^a-z])(sabonete[a-z]*|desodorante[a-z]*|hidratante[a-z]*|protetor solars?|bronzeador[a-z]*|barbeador[a-z]*|aparelho de barbears?|aparelho barbears?|giletes?|creme de barbears?|espuma de barbears?|talcos?|cotonete[a-z]*|haste flexivels?|algodaos?|lamina de barbears?|perfume[a-z]*|colonias?|locaos?|esmalte[a-z]*|removedor de esmaltes?|sabonete liquidos?|banhos?|showers?|creme corporals?|oleo corporals?|lenco demaquilantes?|cuidado[a-z]*)([^a-z]|$)', 'Corpo e banho'),
  ('supermercado', 1, 11, '(^|[^a-z])(racaos?|racaos?|petisco para caos?|petisco para gatos?|areia sanitarias?|areia higienicas?|sache para caos?|sache para gatos?|osso para caos?|caess?|gatoss?)([^a-z]|$)', 'Pet'),
  ('supermercado', 1, 12, '(^|[^a-z])(papinha[a-z]*|formula infantils?|mamadeira[a-z]*|chupeta[a-z]*|aptamils?|nestogenos?|babys?|bebes?|infantils?)([^a-z]|$)', 'Bebê'),
  ('supermercado', 1, 13, '(^|[^a-z])(dipironas?|paracetamols?|ibuprofenos?|dorflexs?|analgesico[a-z]*|comprimido[a-z]*|xaropes?|esparadrapos?|curativo[a-z]*|band\-aids?|curativoss?|alcool gels?|alcool em gels?|agua oxigenadas?|termometros?|seringa[a-z]*|mascara descartavels?|vitamina cs?|sal de frutas?|antialergicos?|pastilha[a-z]*|colirios?|soro fisiologicos?|repositor[a-z]*|gazes?)([^a-z]|$)', 'Saúde e farmácia'),
  ('supermercado', 1, 14, '(^|[^a-z])(whey[a-z]*|suplemento[a-z]*|barra de proteinas?|proteinas?|colagenos?|creatinas?|albuminas?|bcaas?|pre treinos?|hipercaloricos?)([^a-z]|$)', 'Suplementos e fitness'),
  ('supermercado', 1, 15, '(^|[^a-z])(pilha[a-z]*|bateria[a-z]*|lampada[a-z]*|fosforo[a-z]*|isqueiro[a-z]*|vela[a-z]*|carvaos?|acendedor[a-z]*|fita adesivas?|fitas?|tesoura[a-z]*|garrafa[a-z]*|panela[a-z]*|prato[a-z]*|talher[a-z]*|tapete[a-z]*|extensaos?|adaptador[a-z]*|filtro de cafes?|filtro[a-z]*|guarda\-chuvas?|cabide[a-z]*|pregador[a-z]*|balde[a-z]*|bacia[a-z]*|toalha[a-z]*|pano[a-z]*|escova[a-z]*|caneta[a-z]*|caderno[a-z]*|lapiss?|envelope[a-z]*|etiqueta[a-z]*|pincels?|tintas?|prendedor[a-z]*|organizador[a-z]*|lixeira[a-z]*|ventilador[a-z]*|lanterna[a-z]*|varals?|cortina[a-z]*|assadeira[a-z]*|frigideira[a-z]*|faca[a-z]*|colher[a-z]*|garfo[a-z]*|peneira[a-z]*|abridor[a-z]*|ralador[a-z]*|tabua[a-z]*|termicas?|squeezes?|marmita[a-z]*|brinquedo[a-z]*|quebra cabecas?|ecobags?)([^a-z]|$)', 'Utilidades domésticas'),
  ('supermercado', 1, 16, '(^|[^a-z])(chocolate[a-z]*|bombom[a-z]*|bombonss?|balas?|balass?|pirulito[a-z]*|goma[a-z]*|chiclete[a-z]*|tridents?|hallss?|kit kats?|kitkats?|doce de leites?|goiabadas?|marmeladas?|brigadeiro[a-z]*|pacoca[a-z]*|ovo de pascoas?|trufa[a-z]*|confeito[a-z]*|granulado[a-z]*|gelatina[a-z]*|pudim[a-z]*|mousse[a-z]*|leite condensados?|creme de avelas?|nutellas?|sobremesa[a-z]*|cocadas?|sonho de valsas?|nestle chocolates?|bolinho[a-z]*|alfajor[a-z]*|bem casados?|pacocas?|pe de moleques?|rapaduras?|melados?|toppings?|m\&ms?|jujuba[a-z]*|dropss?|caramelo[a-z]*|marshmallows?)([^a-z]|$)', 'Doces e sobremesas'),
  ('supermercado', 1, 17, '(^|[^a-z])(biscoito[a-z]*|bolacha[a-z]*|cream crackers?|wafer[a-z]*|cookie[a-z]*|salgadinho[a-z]*|chipss?|pipoca[a-z]*|amendoims?|torrada[a-z]*|snack[a-z]*|doritoss?|ruffless?|cheetoss?|pringless?|salgado[a-z]*|rosquinha[a-z]*|roscas?|polvilho azedos?|palito salgados?|mini pretzels?|pretzel[a-z]*|amanteigado[a-z]*|maisenas?|club socials?|passatempos?|oreos?|trakinass?|baconzitoss?|mix de castanhas?|castanha[a-z]*|nozs?|nozess?|amendoa[a-z]*|pistaches?|avelas?|uva passas?|frutas secass?|fruta secas?|tamaras?|damasco secos?|ameixa secas?|banana chipss?)([^a-z]|$)', 'Biscoitos e salgadinhos'),
  ('supermercado', 1, 18, '(^|[^a-z])(cereal[a-z]*|granola[a-z]*|aveia[a-z]*|sucrilhoss?|flocoss?|mueslis?|muslis?|barra de cereals?|cornflakess?|corn flakess?|mucilons?|farinha lacteas?|nestons?|quinoas?|chias?|linhacas?|linhacas?|gergelims?|semente[a-z]*|granulado de cereals?)([^a-z]|$)', 'Cereais e granolas'),
  ('supermercado', 1, 19, '(^|[^a-z])(macarrao[a-z]*|espaguete[a-z]*|talharims?|pennes?|parafusos?|fusillis?|nhoque[a-z]*|massa[a-z]*|miojos?|lamens?|yakisobas?|cuscuzs?|spaghettis?|raviolis?|capelettis?|tortellinis?|fettuccines?|conchigliones?|ninho de massas?|vermicellis?|aletrias?|cabelo de anjos?|sopa instantaneas?|nissins?|camil massas?)([^a-z]|$)', 'Massas'),
  ('supermercado', 1, 20, '(^|[^a-z])(pao[a-z]*|paess?|bisnaguinha[a-z]*|baguete[a-z]*|bolo[a-z]*|broas?|croissant[a-z]*|sonho[a-z]*|brioche[a-z]*|panettone[a-z]*|chocotone[a-z]*|torta[a-z]*|rosca[a-z]*|pao de formas?|pao de queijos?|massa de pastels?|pastel[a-z]*|esfiha[a-z]*|coxinha[a-z]*|empada[a-z]*|quibes?|kibes?|tapiocas?|beijus?|padarias?|seven boyss?|bauducco bolos?|mini paos?|hot dogs?|pao sirios?|pao arabes?|pitas?|folhado[a-z]*|massa folhadas?|massa pizzas?)([^a-z]|$)', 'Pães e padaria'),
  ('supermercado', 1, 21, '(^|[^a-z])(molho[a-z]*|ketchups?|catchups?|maionese[a-z]*|mostarda[a-z]*|extrato de tomates?|polpa de tomates?|massa de tomates?|passatas?|azeitona[a-z]*|palmito[a-z]*|milho verdes?|ervilhas?|atums?|sardinha[a-z]*|conserva[a-z]*|picless?|enlatad[a-z]*|seleta[a-z]*|leite de cocos?|coco ralados?|shoyus?|vinagre[a-z]*|tahines?|pasta de amendoims?|geleia[a-z]*|compota[a-z]*|doce em caldas?|tomate pelados?|tomate secos?|pimenta em conservas?|cogumelo em conservas?|molho de pimentas?|tabascos?|barbecues?|pates?|pates?|sopa[a-z]*|caldo[a-z]*|cream cheeses?|creme de ricotas?|ajis?|chimichurris?|pestos?|pate des?|sardelas?|anchova[a-z]*|salmao em latas?|tunas?|cebolinha em conservas?|pepino em conservas?|tempero verdes?)([^a-z]|$)', 'Molhos e conservas'),
  ('supermercado', 1, 22, '(^|[^a-z])(sal grossos?|sal refinados?|tempero[a-z]*|pimentas?|oregano[a-z]*|coloraus?|cominhos?|currys?|louros?|noz moscadas?|canela[a-z]*|cravos?|alho em pos?|acafraos?|paprica[a-z]*|bicarbonatos?|lemon peppers?|flor de sals?|manjericao secos?|ervas finass?|ervas[a-z]*|cheiro verde secos?|alecrims?|tomilhos?|salvias?|hortela secas?|cebola em pos?|pimenta do reinos?|sal rosas?|sal marinhos?|sal lights?|meio sals?|condimento[a-z]*|especiaria[a-z]*|noz\-moscadas?|gengibre em pos?|azedinhos?|fermento biologicos?|gelatina em po sem sabors?|goma xantanas?)([^a-z]|$)', 'Temperos e condimentos'),
  ('supermercado', 1, 23, '(^|[^a-z])(sorvete[a-z]*|picole[a-z]*|acais?|pizza[a-z]*|lasanha[a-z]*|nuggetss?|empanado[a-z]*|congelad[a-z]*|polpa[a-z]*|hamburguer congelados?|batata palitos?|batata fritas?|steaks?|strogonoffs?|prato prontos?|refeicao prontas?|marmita congeladas?|espetinho[a-z]*|kibe congelados?|pao de queijo congelados?|bolinha de queijos?|mini pizzas?|vegetais congeladoss?|legumes congeladoss?|brocolis congelados?|mix de legumess?|torta congeladas?|sorveterias?|nestle sorvetes?|napolitanos?|milkshakes?|frutas vermelhass?|fruta congeladas?|cubos de gelos?|gelos?)([^a-z]|$)', 'Sorvetes e congelados'),
  ('supermercado', 1, 24, '(^|[^a-z])(chas?|chass?|achocolat[a-z]*|mate[a-z]*|erva\-mates?|erva mates?|chimarraos?|cappuccinos?|capuccinos?|camomilas?|boldos?|hortelas?|erva doces?|erva\-doces?|infusao[a-z]*|cha gelados?|matte leaos?|chocolate em pos?|chocolate quentes?|cacau em pos?|cacau[a-z]*|milos?)([^a-z]|$)', 'Chás, mates e achocolatados'),
  ('supermercado', 1, 25, '(^|[^a-z])(cafe[a-z]*|capsula[a-z]*|cafeinas?|expressos?|espressos?|nespressos?|dolce gustos?|tres coracoess?|3 coracoess?|caboclos?|peles?|cafe soluvels?|soluvels?|soluvels?|cafe soluvels?|torrado e moidos?|torrados?|moidos?|cafe em graoss?)([^a-z]|$)', 'Café'),
  ('supermercado', 1, 26, '(^|[^a-z])(suco[a-z]*|nectar[a-z]*|refresco[a-z]*|clights?|kapos?|del valles?|maguarys?|adess?|bebida mistas?|bebida de sojas?|bebida vegetals?|leite vegetals?|leite de aveias?|leite de amendoas?|leite de sojas?|agua de cocos?|agua cocos?|kero cocos?|ducocos?|sococos?|pro sojas?|maratas?|maratas?|sufreshs?|tials?|freshs?|limonada[a-z]*|laranjadas?|xarope de groselhas?|groselhas?|bebida de frutass?|bebida lacteas?)([^a-z]|$)', 'Sucos e refrescos'),
  ('supermercado', 1, 27, '(^|[^a-z])(refrigerante[a-z]*|coca\-colas?|guaranas?|schweppess?|tonicas?|sodas?|energetico[a-z]*|red bulls?|isotonico[a-z]*|h2ohs?|ginger ales?|agua tonicas?|sukitas?|kuats?|dollys?|antarctica guaranas?|pepsi blacks?|mini refris?|tubainas?|cream sodas?|refris?|teems?|fyss?|cha gelados?)([^a-z]|$)', 'Refrigerantes e energéticos'),
  ('supermercado', 1, 28, '(^|[^a-z])(agua minerals?|agua com gass?|agua sem gass?|aguas?|agua purificadas?|agua potavels?|agua alcalinas?|garrafao aguas?|agua saborizadas?|agua de mesas?|indaias?|lindoyas?|pureza vitals?|cristalinas?|schin aguas?|agua perriers?|perriers?|san pellegrinos?|evians?|ouro finos?|aquas?)([^a-z]|$)', 'Água'),
  ('supermercado', 1, 29, '(^|[^a-z])(cerveja[a-z]*|chopps?|chopes?|stella artoiss?|long necks?|lagers?|pilsens?|ipas?|eisenbahns?|devassas?|spatens?|beckss?|becks?|sem alcools?|malzbiers?|cervejarias?|colorados?|badens?|petras?|sol cervejas?|proibidas?|patagonias?|goose islands?|cervas?)([^a-z]|$)', 'Cervejas'),
  ('supermercado', 1, 30, '(^|[^a-z])(vinho[a-z]*|espumante[a-z]*|champagne[a-z]*|vodka[a-z]*|whisky[a-z]*|uisques?|cachaca[a-z]*|licor[a-z]*|tequila[a-z]*|conhaque[a-z]*|sakes?|camparis?|aperols?|cooler[a-z]*|vermutes?|smirnoffs?|tanquerays?|ypiocas?|pitus?|velho barreiros?|jack danielss?|johnnies?|jim beams?|bacardis?|absoluts?|jose cuervos?|proseccos?|sidras?|cidras?|saques?|martinis?|cinzanos?|drinks?|capirinhas?|caipirinhas?|batida[a-z]*|cuba libres?|catuabas?|jurupingas?|xaropes alcoolicoss?)([^a-z]|$)', 'Vinhos e destilados'),
  ('supermercado', 1, 31, '(^|[^a-z])(iogurte[a-z]*|yogurte[a-z]*|danoninhos?|petit suisses?|kefirs?|coalhada[a-z]*|activias?|yakults?|leite fermentados?|chambinhos?|nestle iogurtes?|ninho soleils?|gregos?|skyrs?|bebida lactea fermentadas?|iogs?|ioghurts?|molico iogurtes?|frutaps?|chamytos?|corpuss?)([^a-z]|$)', 'Iogurtes e fermentados'),
  ('supermercado', 1, 32, '(^|[^a-z])(queijo[a-z]*|mussarela[a-z]*|mucarela[a-z]*|parmesaos?|ricotas?|requeijao[a-z]*|catupirys?|provolones?|gorgonzolas?|coalhos?|cottages?|minas frescals?|minas padraos?|queijo minass?|queijo pratos?|prato fatiados?|lanche fatiados?|queijo ralados?|ralados?|sao vicentes?|quatro queijoss?|ementals?|gruyeres?|bries?|camemberts?|burratas?|stracchinos?|queijo sulcos?|cheddars?|pecorinos?|reinos?|edams?|goudas?|jarlsbergs?|mozzarellas?|muzzarelas?|mucarelas?|queijo cuias?|cuias?|nata de queijos?|tilsits?|natas?|tambos?)([^a-z]|$)', 'Queijos e requeijão'),
  ('supermercado', 1, 33, '(^|[^a-z])(manteiga[a-z]*|margarina[a-z]*|creme vegetals?|manteiga de garrafas?|aviacaos?|president manteigas?|itambe manteigas?|ghees?|creme de manteigas?)([^a-z]|$)', 'Manteiga e margarina'),
  ('supermercado', 1, 34, '(^|[^a-z])(leite[a-z]*|creme de leites?|leite em pos?|leite uhts?|leite integrals?|leite desnatados?|leite semis?|leite semidesnatados?|leite sem lactoses?|zero lactoses?|ninhos?|molicos?|nestle leites?|leite pasteurizados?|leite tipos?|creme de leite frescos?|chantillys?|chantilis?|nata frescas?|leite longa vidas?|longa vidas?|leite zeros?)([^a-z]|$)', 'Leite e creme de leite'),
  ('supermercado', 1, 35, '(^|[^a-z])(ovos?|ovoss?|ovo de codornas?|ovos de codornas?|ovos brancoss?|ovos vermelhoss?|ovos caipiras?|ovos organicoss?|ovo caipiras?|ovo brancos?|ovo vermelhos?|cartela de ovoss?|duzia de ovoss?|bandeja de ovoss?|ovos mantiqueiras?|mantiqueiras?)([^a-z]|$)', 'Ovos'),
  ('supermercado', 1, 36, '(^|[^a-z])(presunto[a-z]*|mortadela[a-z]*|salsicha[a-z]*|linguica[a-z]*|calabresa[a-z]*|bacons?|salame[a-z]*|peito de perus?|apresuntado[a-z]*|blanquets?|copas?|paios?|hamburguer[a-z]*|almondega[a-z]*|lombinhos?|tenders?|kasslers?|fiambres?|salaminhos?|pepperonis?|presunto cozidos?|defumado[a-z]*|peru defumados?|peito de peru defumados?|lombo canadenses?|jerked beefs?|carne de sols?|charques?|carne secas?|toucinhos?|torresmos?|linguicas?|mortadellas?|frioss?|fatiado de perus?|peito perus?|chouricos?|chouricos?|morcelas?|bolognas?|bolonhas?|sobrepaletas?|coppas?|specks?|prosciuttos?|parmas?|pate de figados?)([^a-z]|$)', 'Frios e embutidos'),
  ('supermercado', 1, 37, '(^|[^a-z])(suin[a-z]*|porcos?|pernils?|bisteca[a-z]*|lombo[a-z]*|costelinha[a-z]*|panceta[a-z]*|joelhos?|pe de porcos?|carne suinas?|file suinos?|copa lombos?|paleta suinas?|costela suinas?|barrigas?|rabo suinos?|orelhas?|carres?|carres?|tulipas?|lombo suinos?|bisteca suinas?|carne de porcos?)([^a-z]|$)', 'Carnes suínas'),
  ('supermercado', 1, 38, '(^|[^a-z])(frango[a-z]*|galinha[a-z]*|perus?|coxa[a-z]*|sobrecoxa[a-z]*|asa[a-z]*|peito de frangos?|file de peitos?|chesters?|patos?|codorna[a-z]*|frango inteiros?|frango congelados?|coxinha da asas?|tulipas?|moelas?|coracao de frangos?|figado de frangos?|frango a passarinhos?|peito de perus?|carne de frangos?|file de frangos?|peito sem ossos?|peito com ossos?|coxa e sobrecoxas?|peru natals?|aves?|avess?)([^a-z]|$)', 'Aves'),
  ('supermercado', 1, 39, '(^|[^a-z])(carne[a-z]*|bovin[a-z]*|alcatra[a-z]*|picanha[a-z]*|contra files?|contrafiles?|patinhos?|acems?|coxao[a-z]*|fraldinhas?|costela[a-z]*|maminhas?|cupims?|lagartos?|musculos?|paletas?|file mignons?|bife[a-z]*|moidas?|carne moidas?|ossobucos?|rabos?|miolo da paletas?|carne de gados?|capa de files?|rumps?|entrecots?|entrecotes?|anchos?|chorizos?|tomahawks?|prime ribs?|t\-bones?|flat irons?|denvers?|vazios?|raias?|peixinhos?|lagarto redondos?|cox moles?|cox duros?|coxao moles?|coxao duros?|file de costelas?|costela mingas?|ponta de agulhas?|agulhas?|pescocos?|pescocos?|dianteiros?|traseiros?|acems?|bois?|vacas?|novilhos?|vitelas?|gados?|miolos?|ponta de peitos?|peito bovinos?|buchos?|dobradinhas?|mocotos?|mocotos?|figados?|coracaos?|linguas?)([^a-z]|$)', 'Carnes bovinas'),
  ('supermercado', 1, 40, '(^|[^a-z])(peixe[a-z]*|tilapia[a-z]*|salmaos?|bacalhau[a-z]*|camarao[a-z]*|merluza[a-z]*|pescada[a-z]*|tambaquis?|pintados?|surubims?|file de peixes?|lula[a-z]*|polvo[a-z]*|mexilhao[a-z]*|siris?|caranguejo[a-z]*|sardinha frescas?|trairas?|robalos?|dourados?|cacaos?|cacaos?|atum frescos?|file de tilapias?|file de tilapias?|pacus?|pirarucus?|tucunares?|tucunares?|badejos?|linguados?|pargos?|namorados?|garoupas?|vermelhos?|anchovas?|cavalas?|corvinas?|sororocas?|ostrass?|ostras?|marisco[a-z]*|frutos do mars?|lagosta[a-z]*|vieiras?|caranguejos?|surimis?|kanis?|kanikamas?|bacalhau salgados?)([^a-z]|$)', 'Peixes e frutos do mar'),
  ('supermercado', 1, 41, '(^|[^a-z])(banana[a-z]*|macas?|macass?|laranja[a-z]*|limaos?|limoess?|mamao[a-z]*|manga[a-z]*|abacaxi[a-z]*|melancia[a-z]*|melao[a-z]*|uva[a-z]*|morango[a-z]*|peras?|perass?|goiaba[a-z]*|kiwi[a-z]*|abacate[a-z]*|maracuja[a-z]*|tangerina[a-z]*|mexerica[a-z]*|ponkans?|caqui[a-z]*|ameixa[a-z]*|pessego[a-z]*|nectarina[a-z]*|cereja[a-z]*|cocos?|acerola[a-z]*|cajus?|figo[a-z]*|fruta[a-z]*|limas?|jabuticaba[a-z]*|pitaya[a-z]*|romas?|framboesa[a-z]*|mirtilo[a-z]*|tamarindo[a-z]*|limao sicilianos?|limao tahitis?|banana pratas?|banana nanicas?|banana macas?|banana da terras?|jacas?|graviolas?|cupuacus?|tucumas?|bacuris?|pequis?|umbus?|seriguelas?|carambolas?|atemoias?|pinhas?|physaliss?|lichias?|rambutans?|amora[a-z]*|cranberrys?|groselha frescas?|uva passa frescas?|uva verdes?|uva roxas?|uva rubis?|uva thompsons?|uva niagaras?|melao amarelos?|melao pele de sapos?|melao cantaloupes?|mamao papayas?|mamao formosas?|manga palmers?|manga tommys?|manga espadas?|laranja peras?|laranja limas?|laranja bahias?|laranja kinkans?)([^a-z]|$)', 'Frutas'),
  ('supermercado', 1, 42, '(^|[^a-z])(batata[a-z]*|mandioca[a-z]*|aipims?|macaxeiras?|inhames?|batata doces?|mandioquinhas?|baroas?|batata inglesas?|batata asterixs?|batata bolinhas?|batata baroas?|batata yacons?|yacons?|taiobas?|beterrabas?|cenouras?|nabos?|rabanetes?|gengibres?|curcumas?|acafrao da terras?|acafrao da terras?|inhame roxos?|mandioca descascadas?|mandioca congeladas?|mandioca fritas?|aipim descascados?|aipim cozidos?)([^a-z]|$)', 'Batata, mandioca e raízes'),
  ('supermercado', 1, 43, '(^|[^a-z])(tomate[a-z]*|cebola[a-z]*|alhos?|alface[a-z]*|pepino[a-z]*|pimentao[a-z]*|abobora[a-z]*|abobrinha[a-z]*|berinjela[a-z]*|brocoliss?|couve[a-z]*|repolho[a-z]*|chuchu[a-z]*|rucula[a-z]*|agriao[a-z]*|espinafre[a-z]*|salsas?|cebolinhas?|coentros?|cheiro verdes?|hortelas?|manjericaos?|vagem[a-z]*|quiabo[a-z]*|jilos?|maxixes?|aipos?|alho poros?|acelga[a-z]*|escarola[a-z]*|almeirao[a-z]*|cogumelo[a-z]*|champignon[a-z]*|shimejis?|salada[a-z]*|legume[a-z]*|verdura[a-z]*|hortalica[a-z]*|ervilha frescas?|milho verde frescos?|milhos?|pimenta frescas?|pimenta dedo de mocas?|pimenta malaguetas?|pimenta biquinhos?|tomate cerejas?|tomate italianos?|tomate saladas?|tomate caquis?|tomate sweet grapes?|cebola roxas?|cebola brancas?|alho nacionals?|alho importados?|alho descascados?|alho em cabecas?|alho\-poros?|alho poros?|palmito pupunhas?|palmito frescos?|pupunhas?|ora pro nobiss?|mostarda folhas?|broto[a-z]*|germens?|tofus?|edamames?|aspargo[a-z]*|alcachofra[a-z]*|endivias?|radicchios?|funchos?|erva doce frescas?|salsaos?|molho des?|bandeja des?|mix de folhass?|mix saladas?|kit saladas?|kit sopas?|kit feijoadas?|temperos frescoss?|tempero frescos?)([^a-z]|$)', 'Verduras e legumes'),
  ('supermercado', 1, 44, '(^|[^a-z])(arroz[a-z]*|feijaos?|feijoess?|lentilha[a-z]*|grao de bicos?|grao de bicos?|ervilha secas?|soja[a-z]*|canjica[a-z]*|milho de pipocas?|milho de canjicas?|milho para pipocas?|fava[a-z]*|feijao pretos?|feijao cariocas?|feijao fradinhos?|feijao brancos?|feijao verdes?|feijao de cordas?|feijaos?|tio joaos?|kicaldos?|prato finos?|broto legals?|urbanos?|pops?|namorado arrozs?|arroz integrals?|arroz parboilizados?|arroz brancos?|arroz agulhinhas?|arroz arborios?|arroz basmatis?|arroz negros?|arroz vermelhos?|arroz selvagems?|arroz jasmims?|arroz japoness?|arroz catetos?)([^a-z]|$)', 'Arroz e feijão'),
  ('supermercado', 1, 45, '(^|[^a-z])(farinha[a-z]*|fubas?|polvilho[a-z]*|amidos?|maizenas?|tapiocas?|trigo[a-z]*|fermento[a-z]*|mistura para bolos?|mistura paras?|farofa[a-z]*|farinha de roscas?|pankos?|goma de tapiocas?|massa para bolos?|mix paras?|pre misturas?|premisturas?|farinha de mandiocas?|farinha de milhos?|flocaos?|fubas?|semolinas?|semolas?|semolas?|polentas?|canjiquinhas?|creme de milhos?|creme de arrozs?|farinha de arrozs?|farinha de aveias?|farinha de amendoas?|farinha de cocos?|farinha de bananas?|farinha integrals?|farinha de roscas?|farinha lacteas?|dona bentas?|anacondas?|renata farinhas?|pasta americanas?|cobertura em pos?|bolo prontos?|bolo misturas?)([^a-z]|$)', 'Farinhas e misturas'),
  ('supermercado', 1, 46, '(^|[^a-z])(oleo[a-z]*|azeite[a-z]*|gordura[a-z]*|banhas?|oleo de sojas?|oleo de girassols?|oleo de milhos?|oleo de canolas?|oleo de cocos?|oleo de palmas?|oleo de gergelims?|oleo compostos?|spray de oleos?|oleo em sprays?|lizas?|soyas?|concordias?|cocineros?|andorinhas?|gallos?|borgess?|carbonells?|filippo berios?|oliveira da serras?|azeite extra virgems?|azeite de olivas?|azeite de dendes?|dendes?|oleo de dendes?|gordura vegetals?|gordura de cocos?|banha de porcos?|sebos?|toucinhos?|ghees?|manteiga de karites?|manteiga de cacaus?|oleo de linhacas?|oleo de abacates?)([^a-z]|$)', 'Óleos e gorduras'),
  ('supermercado', 1, 47, '(^|[^a-z])(acucar[a-z]*|adocante[a-z]*|sucraloses?|stevias?|mels?|melados?|rapaduras?|sacarinas?|acucar cristals?|acucar refinados?|acucar demeraras?|acucar mascavos?|acucar de confeiteiros?|acucar de cocos?|acucar impalpavels?|acucar lights?|acucar organicos?|acucar liquidos?|xilitols?|eritritols?|xarope de bordos?|maples?|agaves?|glucoses?|glicoses?|caldo de canas?|garapas?|da barras?|zero cals?|zerocals?|assugrins?|hermesetass?|tal e quals?|nutri adocantes?)([^a-z]|$)', 'Açúcar e adoçantes'),
  ('supermercado', 1, 48, '(^|[^a-z])(qjo|qj|queij|muss|mussarel|req|requeij|qa)\.?([^a-z]|$)', 'Queijos e requeijão'),
  ('supermercado', 1, 49, '(^|[^a-z])(pres|presunt|salsich|lingc|linguic|calab|mort)\.?([^a-z]|$)', 'Frios e embutidos'),
  ('supermercado', 1, 50, '(^|[^a-z])(sorv|picol)\.?([^a-z]|$)', 'Sorvetes e congelados'),
  ('supermercado', 1, 51, '(^|[^a-z])(choc|chocol|bomb|torrone|queijadinha)\.?([^a-z]|$)', 'Doces e sobremesas'),
  ('supermercado', 1, 52, '(^|[^a-z])(bisc|biscoit|bolach)\.?([^a-z]|$)', 'Biscoitos e salgadinhos'),
  ('supermercado', 1, 53, '(^|[^a-z])(refrig|ref|refr)\.?([^a-z]|$)', 'Refrigerantes e energéticos'),
  ('supermercado', 1, 54, '(^|[^a-z])(marg|mant)\.?([^a-z]|$)', 'Manteiga e margarina'),
  ('supermercado', 1, 55, '(^|[^a-z])(iog|iogur|iod)\.?([^a-z]|$)', 'Iogurtes e fermentados'),
  ('supermercado', 1, 56, '(^|[^a-z])(mac|macarr)\.?([^a-z]|$)', 'Massas'),
  ('supermercado', 1, 57, '(^|[^a-z])(fgo|frg)\.?([^a-z]|$)', 'Aves'),
  ('supermercado', 1, 58, '(^|[^a-z])(leit)\.?([^a-z]|$)', 'Leite e creme de leite'),
  ('supermercado', 1, 59, '(^|[^a-z])(ag)\.?([^a-z]|$)', 'Água'),
  ('supermercado', 1, 60, '(^|[^a-z])(cerv)\.?([^a-z]|$)', 'Cervejas'),
  ('supermercado', 1, 61, '(^|[^a-z])(po|frances|panetone|papao)\.?([^a-z]|$)', 'Pães e padaria'),
  ('supermercado', 1, 62, '(^|[^a-z])(pitaia)\.?([^a-z]|$)', 'Frutas'),
  ('supermercado', 1, 63, '(^|[^a-z])(vegetais)\.?([^a-z]|$)', 'Verduras e legumes');

-- ── NCM: 4+ digitos mandam sobre o nome; capitulo (2) vira reserva ──────────────────────────────────────────────────────────────
INSERT INTO public.segment_category_map (segmento, ncm_prefix, category) VALUES
  ('supermercado', '0201', 'Carnes bovinas'),
  ('supermercado', '0202', 'Carnes bovinas'),
  ('supermercado', '0203', 'Carnes suínas'),
  ('supermercado', '0204', 'Carnes bovinas'),
  ('supermercado', '0206', 'Carnes bovinas'),
  ('supermercado', '0207', 'Aves'),
  ('supermercado', '0210', 'Frios e embutidos'),
  ('supermercado', '0302', 'Peixes e frutos do mar'),
  ('supermercado', '0303', 'Peixes e frutos do mar'),
  ('supermercado', '0304', 'Peixes e frutos do mar'),
  ('supermercado', '0305', 'Peixes e frutos do mar'),
  ('supermercado', '0306', 'Peixes e frutos do mar'),
  ('supermercado', '0307', 'Peixes e frutos do mar'),
  ('supermercado', '0401', 'Leite e creme de leite'),
  ('supermercado', '0402', 'Leite e creme de leite'),
  ('supermercado', '0403', 'Iogurtes e fermentados'),
  ('supermercado', '0404', 'Leite e creme de leite'),
  ('supermercado', '0405', 'Manteiga e margarina'),
  ('supermercado', '0406', 'Queijos e requeijão'),
  ('supermercado', '0407', 'Ovos'),
  ('supermercado', '0408', 'Ovos'),
  ('supermercado', '0409', 'Açúcar e adoçantes'),
  ('supermercado', '0701', 'Batata, mandioca e raízes'),
  ('supermercado', '0702', 'Verduras e legumes'),
  ('supermercado', '0703', 'Verduras e legumes'),
  ('supermercado', '0704', 'Verduras e legumes'),
  ('supermercado', '0705', 'Verduras e legumes'),
  ('supermercado', '0706', 'Batata, mandioca e raízes'),
  ('supermercado', '0707', 'Verduras e legumes'),
  ('supermercado', '0708', 'Verduras e legumes'),
  ('supermercado', '0709', 'Verduras e legumes'),
  ('supermercado', '0710', 'Sorvetes e congelados'),
  ('supermercado', '0711', 'Molhos e conservas'),
  ('supermercado', '0712', 'Molhos e conservas'),
  ('supermercado', '0713', 'Arroz e feijão'),
  ('supermercado', '0714', 'Batata, mandioca e raízes'),
  ('supermercado', '0801', 'Biscoitos e salgadinhos'),
  ('supermercado', '0802', 'Biscoitos e salgadinhos'),
  ('supermercado', '0803', 'Frutas'),
  ('supermercado', '0804', 'Frutas'),
  ('supermercado', '0805', 'Frutas'),
  ('supermercado', '0806', 'Frutas'),
  ('supermercado', '0807', 'Frutas'),
  ('supermercado', '0808', 'Frutas'),
  ('supermercado', '0809', 'Frutas'),
  ('supermercado', '0810', 'Frutas'),
  ('supermercado', '0811', 'Sorvetes e congelados'),
  ('supermercado', '0813', 'Biscoitos e salgadinhos'),
  ('supermercado', '0901', 'Café'),
  ('supermercado', '0902', 'Chás, mates e achocolatados'),
  ('supermercado', '0903', 'Chás, mates e achocolatados'),
  ('supermercado', '0904', 'Temperos e condimentos'),
  ('supermercado', '0905', 'Temperos e condimentos'),
  ('supermercado', '0906', 'Temperos e condimentos'),
  ('supermercado', '0907', 'Temperos e condimentos'),
  ('supermercado', '0908', 'Temperos e condimentos'),
  ('supermercado', '0909', 'Temperos e condimentos'),
  ('supermercado', '0910', 'Temperos e condimentos'),
  ('supermercado', '1006', 'Arroz e feijão'),
  ('supermercado', '1101', 'Farinhas e misturas'),
  ('supermercado', '1102', 'Farinhas e misturas'),
  ('supermercado', '1103', 'Farinhas e misturas'),
  ('supermercado', '1108', 'Farinhas e misturas'),
  ('supermercado', '1507', 'Óleos e gorduras'),
  ('supermercado', '1508', 'Óleos e gorduras'),
  ('supermercado', '1509', 'Óleos e gorduras'),
  ('supermercado', '1510', 'Óleos e gorduras'),
  ('supermercado', '1511', 'Óleos e gorduras'),
  ('supermercado', '1512', 'Óleos e gorduras'),
  ('supermercado', '1513', 'Óleos e gorduras'),
  ('supermercado', '1514', 'Óleos e gorduras'),
  ('supermercado', '1515', 'Óleos e gorduras'),
  ('supermercado', '1516', 'Óleos e gorduras'),
  ('supermercado', '1517', 'Manteiga e margarina'),
  ('supermercado', '1601', 'Frios e embutidos'),
  ('supermercado', '1602', 'Frios e embutidos'),
  ('supermercado', '1604', 'Molhos e conservas'),
  ('supermercado', '1605', 'Molhos e conservas'),
  ('supermercado', '1701', 'Açúcar e adoçantes'),
  ('supermercado', '1704', 'Doces e sobremesas'),
  ('supermercado', '1805', 'Doces e sobremesas'),
  ('supermercado', '1806', 'Doces e sobremesas'),
  ('supermercado', '1902', 'Massas'),
  ('supermercado', '1903', 'Farinhas e misturas'),
  ('supermercado', '1904', 'Cereais e granolas'),
  ('supermercado', '2001', 'Molhos e conservas'),
  ('supermercado', '2002', 'Molhos e conservas'),
  ('supermercado', '2003', 'Molhos e conservas'),
  ('supermercado', '2004', 'Molhos e conservas'),
  ('supermercado', '2005', 'Molhos e conservas'),
  ('supermercado', '2006', 'Molhos e conservas'),
  ('supermercado', '2007', 'Molhos e conservas'),
  ('supermercado', '2008', 'Molhos e conservas'),
  ('supermercado', '2009', 'Sucos e refrescos'),
  ('supermercado', '2101', 'Café'),
  ('supermercado', '2102', 'Farinhas e misturas'),
  ('supermercado', '2103', 'Molhos e conservas'),
  ('supermercado', '2104', 'Molhos e conservas'),
  ('supermercado', '2105', 'Sorvetes e congelados'),
  ('supermercado', '2201', 'Água'),
  ('supermercado', '2202', 'Refrigerantes e energéticos'),
  ('supermercado', '2203', 'Cervejas'),
  ('supermercado', '2204', 'Vinhos e destilados'),
  ('supermercado', '2205', 'Vinhos e destilados'),
  ('supermercado', '2206', 'Vinhos e destilados'),
  ('supermercado', '2207', 'Vinhos e destilados'),
  ('supermercado', '2208', 'Vinhos e destilados'),
  ('supermercado', '2209', 'Molhos e conservas'),
  ('supermercado', '2309', 'Pet'),
  ('supermercado', '2501', 'Temperos e condimentos'),
  ('supermercado', '3004', 'Saúde e farmácia'),
  ('supermercado', '3304', 'Corpo e banho'),
  ('supermercado', '3305', 'Cabelos'),
  ('supermercado', '3306', 'Higiene oral'),
  ('supermercado', '3307', 'Corpo e banho'),
  ('supermercado', '3808', 'Limpeza da casa'),
  ('supermercado', '3923', 'Papel e descartáveis'),
  ('supermercado', '3924', 'Utilidades domésticas'),
  ('supermercado', '4818', 'Papel e descartáveis'),
  ('supermercado', '9619', 'Fraldas e absorventes'),
  ('supermercado', '02', 'Carnes bovinas'),
  ('supermercado', '03', 'Peixes e frutos do mar'),
  ('supermercado', '04', 'Leite e creme de leite'),
  ('supermercado', '06', 'Utilidades domésticas'),
  ('supermercado', '07', 'Verduras e legumes'),
  ('supermercado', '08', 'Frutas'),
  ('supermercado', '09', 'Temperos e condimentos'),
  ('supermercado', '10', 'Arroz e feijão'),
  ('supermercado', '11', 'Farinhas e misturas'),
  ('supermercado', '12', 'Farinhas e misturas'),
  ('supermercado', '15', 'Óleos e gorduras'),
  ('supermercado', '16', 'Frios e embutidos'),
  ('supermercado', '17', 'Açúcar e adoçantes'),
  ('supermercado', '18', 'Doces e sobremesas'),
  ('supermercado', '19', 'Pães e padaria'),
  ('supermercado', '20', 'Molhos e conservas'),
  ('supermercado', '21', 'Molhos e conservas'),
  ('supermercado', '22', 'Refrigerantes e energéticos'),
  ('supermercado', '23', 'Pet'),
  ('supermercado', '25', 'Temperos e condimentos'),
  ('supermercado', '28', 'Limpeza da casa'),
  ('supermercado', '33', 'Corpo e banho'),
  ('supermercado', '34', 'Limpeza da casa'),
  ('supermercado', '38', 'Limpeza da casa'),
  ('supermercado', '39', 'Utilidades domésticas'),
  ('supermercado', '48', 'Papel e descartáveis'),
  ('supermercado', '56', 'Utilidades domésticas'),
  ('supermercado', '68', 'Limpeza da casa'),
  ('supermercado', '73', 'Utilidades domésticas'),
  ('supermercado', '76', 'Utilidades domésticas'),
  ('supermercado', '96', 'Corpo e banho')
ON CONFLICT (segmento, ncm_prefix) DO UPDATE SET category = EXCLUDED.category;

-- ── categoria de um item ──────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.segment_category(p_segmento text, p_ncm text, p_nome text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH n AS (SELECT regexp_replace(coalesce(p_ncm, ''), '[^0-9]', '', 'g') AS d, public.spending_name_key(p_nome) AS nm)
  SELECT coalesce(
    -- 1. escolha do proprio usuario para este item
    (SELECT o.category FROM public.spending_item_overrides o, n WHERE o.user_id = auth.uid() AND o.name_key = n.nm),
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

-- ── a fila "perguntar": itens que nenhuma regra reconheceu (so as notas do proprio usuario) ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_unclassified_items(p_year integer, p_segmento text DEFAULT 'supermercado', p_limit integer DEFAULT 60)
RETURNS TABLE (name_key text, exemplo text, n_itens integer, gasto numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.spending_name_key(p.nome_produto), min(p.nome_produto), count(*)::int, round(sum(p.valor_total_item)::numeric, 2)
    FROM public.nfe_product_prices p
    JOIN public.nfe_imports i ON i.id = p.nfe_import_id AND i.user_id = auth.uid() AND i.status = 'imported'
   WHERE auth.uid() IS NOT NULL AND p.user_id = auth.uid() AND p.valor_total_item > 0 AND p.segmento = p_segmento
     AND extract(year FROM p.data_emissao AT TIME ZONE 'America/Sao_Paulo') = p_year
     AND public.segment_category(p_segmento, p.ncm, p.nome_produto) = 'Outros'
   GROUP BY 1
   ORDER BY 4 DESC
   LIMIT greatest(1, least(coalesce(p_limit, 60), 200));
$$;

-- ── categorias disponiveis para escolher (as do sistema + as que o proprio usuario criou) ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_categories(p_segmento text DEFAULT 'supermercado')
RETURNS TABLE (category text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT c FROM (
    SELECT category AS c FROM public.segment_keyword_rules WHERE segmento IN (p_segmento, 'supermercado')
    UNION SELECT category FROM public.segment_category_map WHERE segmento IN (p_segmento, 'supermercado')
    UNION SELECT category FROM public.spending_item_overrides WHERE user_id = auth.uid()
  ) x WHERE c <> 'Outros' ORDER BY c;
$$;

-- ── gravar / desfazer a escolha do usuario ────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_item_category(p_name_key text, p_category text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'login necessario'; END IF;
  IF p_name_key IS NULL OR btrim(p_name_key) = '' THEN RAISE EXCEPTION 'item invalido'; END IF;
  IF p_category IS NULL OR char_length(btrim(p_category)) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'categoria deve ter de 2 a 60 caracteres'; END IF;
  INSERT INTO public.spending_item_overrides (user_id, name_key, category)
  VALUES (auth.uid(), public.spending_name_key(p_name_key), btrim(p_category))
  ON CONFLICT (user_id, name_key) DO UPDATE SET category = EXCLUDED.category;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_item_category(p_name_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  DELETE FROM public.spending_item_overrides WHERE user_id = auth.uid() AND name_key = public.spending_name_key(p_name_key);
$$;

REVOKE ALL ON FUNCTION public.my_unclassified_items(integer, text, integer), public.my_categories(text),
  public.set_item_category(text, text), public.clear_item_category(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_unclassified_items(integer, text, integer), public.my_categories(text),
  public.set_item_category(text, text), public.clear_item_category(text) TO authenticated;
