-- Mapeia mais duas redes (CNPJ raiz de 8 digitos) para os precos por kg de nota fiscal da cesta.
--
-- Achado (05/12): notas importadas pelo dono do projeto de CIA BRASILEIRA DE DISTRIBUICAO (Pao de Acucar, CNPJ raiz 47508411) e de
-- TENDA ATACADO (CNPJ raiz 01157555). Previa em leitura: pao frances do Pao de Acucar = R$ 22,90/kg (2 notas, 24/11/2026).
-- A Tenda tem itens em kg, mas nenhum dos 4 itens da cesta (carne musculo, batata, tomate, pao) -> segue sem linha ate haver nota.
--
-- Depende de 20261205140000_cesta_precos_nota_fiscal.sql (tabela nfe_rede_map). chain-gpa e chain-tenda ja existem.
-- ACCEPTANCE: select refresh_cesta_nfe_prices(); -> cb-pao do Pao de Acucar = 22.90.
-- ROLLBACK:   delete from nfe_rede_map where cnpj_root in ('47508411','01157555'); select refresh_cesta_nfe_prices();

INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id) VALUES
  ('47508411', 'Pão de Açúcar', 'chain-gpa'),
  ('01157555', 'Tenda Atacado', 'chain-tenda')
ON CONFLICT (cnpj_root) DO NOTHING;
