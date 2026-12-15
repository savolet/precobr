-- Acceptance tests: ponte do catálogo real (DADOS FICTÍCIOS). T2 aqui; T3+ acrescentam seções.
-- Rodar via runner que envolve: BEGIN; <migrações da ponte>; <este arquivo>; ROLLBACK;
-- (este arquivo NÃO tem BEGIN/COMMIT). Falha levanta "FAIL n: ...".
CREATE OR REPLACE FUNCTION pg_temp.assert(p_ok BOOLEAN, p_n TEXT, p_msg TEXT) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL %: %', p_n, p_msg; END IF;
  RAISE NOTICE 'PASS %: %', p_n, p_msg; END $$;

-- EAN-13 fictício válido (prefixo 789) a partir de 9 dígitos
CREATE OR REPLACE FUNCTION pg_temp.ean(p_seq INT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE b TEXT := '789' || lpad(p_seq::text, 9, '0'); s INT := 0; i INT;
BEGIN
  FOR i IN 1..12 LOOP s := s + substr(b,i,1)::int * CASE WHEN i % 2 = 1 THEN 1 ELSE 3 END; END LOOP;
  RETURN b || ((10 - s % 10) % 10);
END $$;

-- ===== T2 =====
-- 2.1 categoria por regra
DO $$ BEGIN
  PERFORM pg_temp.assert(catalog_item_category('Arroz Branco Tipo 1 Fictício 5kg','mercearia')='Grãos e Cereais','2.1a','arroz → Grãos e Cereais');
  PERFORM pg_temp.assert(catalog_item_category('Biscoito Wafer Chocolate Fictício 100g','mercearia')='Biscoitos e Bolachas','2.1b','wafer → Biscoitos (antes de Cereais/Massas)');
  PERFORM pg_temp.assert(catalog_item_category('Presunto Cozido Fatiado Fictício 200g','laticinios_frios')='Frios e Embutidos','2.1c','presunto → Frios (prioridade sobre Laticínios)');
  PERFORM pg_temp.assert(catalog_item_category('Queijo Mussarela Fictício 150g','laticinios_frios')='Laticínios','2.1d','queijo → Laticínios');
  PERFORM pg_temp.assert(catalog_item_category('Café Torrado e Moído Fictício 500g','mercearia')='Café e Chá','2.1e','café → Café e Chá');
  PERFORM pg_temp.assert(catalog_item_category('Chaleira Fictícia','mercearia')<>'Café e Chá','2.1f','"chá" só como palavra inteira (chaleira não casa)');
  PERFORM pg_temp.assert(catalog_item_category('Sabonete Fictício 90g','limpeza')='Higiene Pessoal','2.1g','sabonete no grupo limpeza → Higiene Pessoal');
  PERFORM pg_temp.assert(catalog_item_category('Detergente Fictício 500ml','limpeza')='Limpeza','2.1h','sem regra → nome legível do grupo');
  PERFORM pg_temp.assert(catalog_item_category('Refrigerante Fictício 2l','bebidas')='Bebidas','2.1i','bebidas → Bebidas');
  PERFORM pg_temp.assert(catalog_item_category('Qualquer','grupo_inexistente')='Outros','2.1j','grupo desconhecido → Outros');
END $$;

-- 2.2 regra com regex inválida não derruba a função
INSERT INTO catalog_category_rules (grupo, padrao, categoria, prioridade) VALUES ('bebidas','([','Quebrada',1);
DO $$ BEGIN
  PERFORM pg_temp.assert(catalog_item_category('Suco Fictício','bebidas')='Bebidas','2.2','regex inválida é ignorada');
END $$;

-- 2.3 vínculo legacy_product_id é único (usa 2 produtos reais só para a FK; tudo é revertido)
DO $$
DECLARE p1 TEXT; p2 TEXT; failed BOOLEAN := false;
BEGIN
  SELECT id INTO p1 FROM products WHERE id NOT IN (SELECT legacy_product_id FROM catalog_items WHERE legacy_product_id IS NOT NULL) ORDER BY id LIMIT 1;
  SELECT id INTO p2 FROM products WHERE id NOT IN (SELECT legacy_product_id FROM catalog_items WHERE legacy_product_id IS NOT NULL) ORDER BY id OFFSET 1 LIMIT 1;
  INSERT INTO catalog_items (ean, name, active, legacy_product_id) VALUES (pg_temp.ean(900000001),'TESTE A',false,p1);
  INSERT INTO catalog_items (ean, name, active, legacy_product_id) VALUES (pg_temp.ean(900000002),'TESTE B',false,p2);
  PERFORM pg_temp.assert(true,'2.3a','dois itens com produtos diferentes são aceitos');
  BEGIN
    INSERT INTO catalog_items (ean, name, active, legacy_product_id) VALUES (pg_temp.ean(900000003),'TESTE C',false,p1);
  EXCEPTION WHEN unique_violation THEN failed := true; END;
  PERFORM pg_temp.assert(failed,'2.3b','segundo item para o MESMO produto é recusado');
  INSERT INTO catalog_items (ean, name, active) VALUES (pg_temp.ean(900000004),'TESTE D',false),(pg_temp.ean(900000005),'TESTE E',false);
  PERFORM pg_temp.assert(true,'2.3c','vários itens sem vínculo (NULL) continuam permitidos');
END $$;

-- 2.4 índice único de chain_prices continua presente (a ponte depende dele)
DO $$ BEGIN
  PERFORM pg_temp.assert(EXISTS(SELECT 1 FROM pg_indexes WHERE indexname='uq_chain_prices_product_chain'),'2.4','uq_chain_prices_product_chain existe');
END $$;

-- ===== T2b =====
DO $$ BEGIN
  PERFORM pg_temp.assert(catalog_item_category('Chocolate ao Leite Fictício 90g','mercearia')='Doces e Chocolates','2b.1','chocolate → Doces e Chocolates');
  PERFORM pg_temp.assert(catalog_item_category('Salgadinho Fictício Queijo 90g','mercearia')='Snacks e Salgadinhos','2b.2','salgadinho → Snacks');
  PERFORM pg_temp.assert(catalog_item_category('Capeletti Fictício Carne 400g','laticinios_frios')='Massas','2b.3','capeletti → Massas (antes de Laticínios)');
  PERFORM pg_temp.assert(catalog_item_category('Bebida Láctea Fictícia Morango 200ml','laticinios_frios')='Laticínios','2b.4','bebida láctea → Laticínios');
  PERFORM pg_temp.assert(catalog_item_category('Mort Fictícia Frango 400g','laticinios_frios')='Frios e Embutidos','2b.5','mort → Frios e Embutidos');
  PERFORM pg_temp.assert(catalog_item_category('Fermento Biológico Fictício 10g','mercearia')='Farinhas','2b.6','fermento → Farinhas');
  PERFORM pg_temp.assert(catalog_item_category('Biscoito Recheado Chocolate Fictício','mercearia')='Biscoitos e Bolachas','2b.7','biscoito de chocolate continua Biscoitos (prioridade 20 < 45)');
END $$;

-- ===== T2c =====
DO $$ BEGIN
  PERFORM pg_temp.assert(catalog_item_category('Achocolatado em Pó Fictício 400g','mercearia')='Café e Chá','2c.1','achocolatado não vira Doces');
  PERFORM pg_temp.assert(catalog_item_category('Chocolate Meio Amargo Fictício 80g','mercearia')='Doces e Chocolates','2c.2','chocolate continua Doces');
END $$;

-- ===== T3 (fusão por EAN e criação de produtos) =====
-- 3.1 funções de tamanho/rótulo
DO $$ BEGIN
  PERFORM pg_temp.assert(catalog_size_key(1,'kg')=catalog_text_size_key('1000g'),'3.1a','1kg = 1000g');
  PERFORM pg_temp.assert(catalog_size_key(900,'ml')=catalog_text_size_key('900ml'),'3.1b','900ml = 900ml');
  PERFORM pg_temp.assert(catalog_text_size_key('1L')=catalog_size_key(1000,'ml'),'3.1c','1L = 1000ml');
  PERFORM pg_temp.assert(catalog_size_key(85,'g')<>catalog_size_key(75,'g'),'3.1d','85g <> 75g');
  PERFORM pg_temp.assert(catalog_unit_label(1000,'g')='1kg' AND catalog_unit_label(900,'ml')='900ml' AND catalog_unit_label(2000,'ml')='2L' AND catalog_unit_label(12,'un')='12un' AND catalog_unit_label(1.5,'kg')='1.5kg','3.1e','rótulos 1kg/900ml/2L/12un/1.5kg');
  PERFORM pg_temp.assert(catalog_norm('Hellmann''s ÇÃO')='hellmannscao','3.1f','marca normalizada');
END $$;

-- 3.2 fusão: cenário fictício
INSERT INTO products (id, name, brand, unit) VALUES
 ('TESTE-P1','Ketchup 397g','Heinz','397g'),        -- vence o empate (mais leituras)
 ('TESTE-P2','Maionese 500g','Hellmanns','500g'),   -- marca com apóstrofo no item: deve ligar
 ('TESTE-P3','Macarrão 85g','Nissin','85g'),        -- item de 75g: tamanho diferente → recusa
 ('TESTE-P4','Açúcar 1kg','Caravelas','1kg'),       -- item de outra marca com poucas leituras → recusa
 ('TESTE-P5','Leite 1L','Marca Alfa','1L');         -- item sem leituras: não liga
INSERT INTO catalog_items (id, ean, name, brand, size_value, size_unit, category_group, active) VALUES
 (990001, pg_temp.ean(910000001),'Ketchup Tradicional Heinz 397g','Heinz',397,'g','mercearia',true),
 (990002, pg_temp.ean(910000002),'Ketchup Picante Heinz 397g','Heinz',397,'g','mercearia',true),
 (990003, pg_temp.ean(910000003),'Maionese Tradicional Hellmann''s 500g','Hellmann''s',500,'g','mercearia',true),
 (990004, pg_temp.ean(910000004),'Macarrão Instantâneo Nissin 75g','Nissin',75,'g','mercearia',true),
 (990005, pg_temp.ean(910000005),'Açúcar Cristal Colombo 1kg','Colombo',1,'kg','mercearia',true),
 (990006, pg_temp.ean(910000006),'Leite Integral Alfa 1l','Alfa',1,'l','laticinios_frios',true);
-- leituras: P1 viu o item 990001 100x e o 990002 30x; P2→990003 50x; P3→990004 40x; P4→990005 5x
INSERT INTO chain_price_history (chain_id, product_id, price, ean, scanned_at)
SELECT 'chain-zaffari', x.p, 5, x.e, now() - ((g * 10 + x.i) || ' minutes')::interval
  FROM (VALUES ('TESTE-P1',pg_temp.ean(910000001),100,1),('TESTE-P1',pg_temp.ean(910000002),30,2),('TESTE-P2',pg_temp.ean(910000003),50,3),
               ('TESTE-P3',pg_temp.ean(910000004),40,4),('TESTE-P4',pg_temp.ean(910000005),5,5)) x(p,e,k,i),
       generate_series(1, x.k) g;

DO $$
DECLARE n_lig int; BEGIN
  -- dry-run não grava
  PERFORM * FROM catalog_link_legacy(false);
  PERFORM pg_temp.assert((SELECT count(*) FROM catalog_items WHERE legacy_product_id LIKE 'TESTE-%')=0,'3.2a','dry-run não grava vínculos');
  PERFORM pg_temp.assert((SELECT name FROM products WHERE id='TESTE-P1')='Ketchup 397g','3.2b','dry-run não altera produto');
  PERFORM pg_temp.assert((SELECT decision FROM catalog_link_legacy(false) WHERE product_id='TESTE-P1' AND item_id=990001)='ligado','3.2c','P1 ↔ item com mais leituras');
  PERFORM pg_temp.assert((SELECT decision FROM catalog_link_legacy(false) WHERE product_id='TESTE-P1' AND item_id=990002)='perdeu_empate','3.2d','P1 ↔ item com menos leituras perde o empate');
  PERFORM pg_temp.assert((SELECT decision FROM catalog_link_legacy(false) WHERE product_id='TESTE-P2')='ligado','3.2e','marca com apóstrofo liga');
  PERFORM pg_temp.assert((SELECT reason FROM catalog_link_legacy(false) WHERE product_id='TESTE-P3')='tamanho diferente','3.2f','85g x 75g recusado');
  PERFORM pg_temp.assert((SELECT reason FROM catalog_link_legacy(false) WHERE product_id='TESTE-P4')='marca incoerente com poucas leituras','3.2g','marca trocada com 5 leituras recusada');
  PERFORM pg_temp.assert(NOT EXISTS(SELECT 1 FROM catalog_link_legacy(false) WHERE product_id='TESTE-P5'),'3.2h','produto sem leituras não aparece');
  -- aplica
  PERFORM * FROM catalog_link_legacy(true);
  PERFORM pg_temp.assert((SELECT legacy_product_id FROM catalog_items WHERE id=990001)='TESTE-P1' AND (SELECT legacy_product_id FROM catalog_items WHERE id=990002) IS NULL,'3.2i','vínculo gravado só no vencedor');
  PERFORM pg_temp.assert((SELECT name||'|'||ean||'|'||unit||'|'||category FROM products WHERE id='TESTE-P1')='Ketchup Tradicional Heinz 397g|'||pg_temp.ean(910000001)||'|397g|Molhos e Temperos','3.2j','produto passa a ter dados do item real');
  PERFORM pg_temp.assert((SELECT name FROM products WHERE id='TESTE-P3')='Macarrão 85g','3.2k','produto recusado não muda');
  PERFORM pg_temp.assert((SELECT count(*) FROM catalog_link_report WHERE product_id LIKE 'TESTE-%')>=5,'3.2l','relatório gravado');
  -- idempotência: 2ª execução não liga nada de novo nem muda o vencedor
  PERFORM pg_temp.assert((SELECT count(*) FROM catalog_link_legacy(true) WHERE decision='ligado' AND product_id LIKE 'TESTE-%')=0,'3.2m','reexecução não liga de novo');
END $$;

-- 3.2n EAN inventado do produto antigo igual ao EAN real de OUTRA marca (mesmo tamanho): não pode ligar
INSERT INTO products (id, name, brand, unit, ean) VALUES ('TESTE-P6','Achocolatado 400g','Marca Beta','400g', pg_temp.ean(910000007));
INSERT INTO catalog_items (id, ean, name, brand, size_value, size_unit, category_group, active) VALUES
 (990007, pg_temp.ean(910000007),'Leite Condensado Gama 400g','Gama',400,'g','mercearia',true);
DO $$ BEGIN
  PERFORM pg_temp.assert((SELECT decision FROM catalog_link_legacy(false) WHERE product_id='TESTE-P6')='recusado','3.2n','coincidência de EAN inventado com marca diferente é recusada');
END $$;

-- 3.2o item SEM marca não pode anular a checagem de marca (substring vazia casava com tudo)
INSERT INTO products (id, name, brand, unit) VALUES ('TESTE-P7','Sal 1kg','Marca Delta','1kg');
INSERT INTO catalog_items (id, ean, name, brand, size_value, size_unit, category_group, active) VALUES
 (990008, pg_temp.ean(910000008),'Sal Refinado Epsilon 1kg',NULL,1,'kg','mercearia',true);
INSERT INTO chain_price_history (chain_id, product_id, price, ean, scanned_at)
SELECT 'chain-zaffari','TESTE-P7',3,pg_temp.ean(910000008), now() - (g||' hours')::interval FROM generate_series(1,5) g;
DO $$ BEGIN
  PERFORM pg_temp.assert((SELECT decision FROM catalog_link_legacy(false) WHERE product_id='TESTE-P7')='recusado','3.2o','marca nula no item + poucas leituras = recusado');
END $$;

-- 3.3 criação de produtos para itens sem vínculo
DO $$
DECLARE n1 int; n2 int; BEGIN
  n1 := catalog_create_products();
  PERFORM pg_temp.assert((SELECT product_status::text FROM products WHERE id='cat-990006')='tracked','3.3a','item novo ganha produto tracked');
  PERFORM pg_temp.assert((SELECT unit||'|'||category FROM products WHERE id='cat-990006')='1L|Laticínios','3.3b','unidade 1L e categoria do item');
  PERFORM pg_temp.assert((SELECT legacy_product_id FROM catalog_items WHERE id=990006)='cat-990006','3.3c','vínculo gravado');
  PERFORM pg_temp.assert((SELECT legacy_product_id FROM catalog_items WHERE id=990004)='cat-990004','3.3d','item cuja fusão foi recusada também ganha produto novo');
  n2 := catalog_create_products();
  PERFORM pg_temp.assert(n2=0,'3.3e','2ª execução não cria nada');
  PERFORM pg_temp.assert((SELECT count(*) FROM catalog_items WHERE active AND legacy_product_id IS NULL)=0,'3.3f','nenhum item ativo fica sem produto');
END $$;
