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
  SELECT id INTO p1 FROM products ORDER BY id LIMIT 1;
  SELECT id INTO p2 FROM products ORDER BY id OFFSET 1 LIMIT 1;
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
