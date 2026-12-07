-- Mapeia o Carrefour (CNPJ raiz 45543915, Carrefour Comercio e Industria Ltda) para os precos de nota fiscal.
--
-- Achado (07/12): 1 nota modelo 55 do emitente "SJC - CRFO SAO" (Sao Jose dos Campos/SP) estava sem rede.
-- As demais raizes sem rede sao lojas independentes (sem chain_id no projeto) e ficam de fora de proposito.
-- chain-carrefour ja existe.
-- ACCEPTANCE: select chain_id from nfe_rede_map where cnpj_root = '45543915'; -> chain-carrefour
-- ROLLBACK:   delete from nfe_rede_map where cnpj_root = '45543915'; select refresh_cesta_nfe_prices();

INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id) VALUES
  ('45543915', 'Carrefour', 'chain-carrefour')
ON CONFLICT (cnpj_root) DO NOTHING;

SELECT public.refresh_cesta_nfe_prices();
