-- Redes irmas com precos COPIADOS: mantem 1 rede por site e desativa as outras.
--
-- Achado (05/12, fila do backlog 'redes regionais duplicadas'): a varredura consulta o site da rede sem enviar regiao (CEP/canal),
-- entao recebe o preco padrao da vitrine e o grava sob TODOS os ids que apontam para o mesmo host. Medido em producao nos produtos
-- em comum dos ultimos 10 dias: 100% de preco e URL identicos em
--   * Muffato (chain-muffato) = Super Muffato MT = Super Muffato PE        (55 produtos)
--   * Super Nosso DF (chain-supernosso-df) = Super Nosso ES (chain-super-nosso-es) (45 produtos)
--   * GBarbosa (chain-gbarbosa-ba) = Cencosud Brasil (chain-cencosud)         (42 produtos)
-- Efeito: medias, rankings, cesta e variacao geografica contavam a mesma loja 2-3 vezes e mostravam diferenca regional inexistente.
--
-- Decisao do dono do projeto: manter 1 por site e apagar as copias.
--   Mantidas:   chain-muffato, chain-supernosso-df (a que catalog-discovery e price-scan-by-category ja usam), chain-gbarbosa-ba.
--   Desativadas: chain-super-muffato-mt, chain-super-muffato-pe, chain-super-nosso-es, chain-cencosud.
-- As funcoes de varredura so leem redes com enabled = true, entao nao precisam de novo deploy.
--
-- Apaga so dados DERIVADOS da varredura dessas 4 redes (copias). Preserva: supermarket_chains (cadastro), chain_store_configs,
-- chain_scan_preferences (preferencia de usuario), scan_chain_results e catalog_discovery_runs (logs de auditoria).
-- Para ter preco regional de verdade no futuro e preciso a varredura enviar a regiao da loja (VTEX regionId/CEP); ate la,
-- NAO reativar estas redes, senao as copias voltam.
--
-- ACCEPTANCE: select refresh_cesta_basica_prices(); depois nenhuma linha de cesta_basica_chain_prices para as 4 redes;
--             select id, enabled from supermarket_chains where id in (...4 redes...)  -> enabled = false.
-- ROLLBACK:   update supermarket_chains set enabled = true where id in (...); as copias apagadas NAO voltam (eram duplicatas;
--             a proxima varredura regrava, com o mesmo preco da rede mantida).

DO $$
DECLARE
  v_ids text[] := ARRAY['chain-super-muffato-mt','chain-super-muffato-pe','chain-super-nosso-es','chain-cencosud'];
BEGIN
  UPDATE public.supermarket_chains SET enabled = false, updated_at = now() WHERE id = ANY (v_ids);

  DELETE FROM public.chain_prices           WHERE chain_id = ANY (v_ids);
  DELETE FROM public.chain_price_history    WHERE chain_id = ANY (v_ids);
  DELETE FROM public.catalog_prices         WHERE chain_id = ANY (v_ids);
  DELETE FROM public.catalog_price_history  WHERE chain_id = ANY (v_ids);
  DELETE FROM public.catalog_item_listings  WHERE chain_id = ANY (v_ids);
  DELETE FROM public.product_ean_map        WHERE chain_id = ANY (v_ids);
  DELETE FROM public.cesta_basica_chain_prices WHERE chain_id = ANY (v_ids);
  DELETE FROM public.anomaly_detections     WHERE chain_id::text = ANY (v_ids);
END $$;
