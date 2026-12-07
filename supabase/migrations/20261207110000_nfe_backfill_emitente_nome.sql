-- Notas importadas: completa o nome do emitente e mapeia o Assai (conferencia da carga de 07/12).
--
-- (1) PDFs da tela de consulta importados ANTES da correcao do nome (commit c74ac23) ficaram com emitente 'CNPJ <14 digitos>'. Para cada raiz de CNPJ
--     que tem alguma nota com nome real (XML ou PDF novo), copia esse nome para as notas e itens com nome 'CNPJ ...'. Raiz sem nenhuma nota nomeada
--     fica como esta. So altera o campo de exibicao emitente_nome; chave, CNPJ, valores e itens nao mudam.
-- (2) Sendas Distribuidora (CNPJ raiz 06057223) e o Assai: entra em nfe_rede_map -> chain-assai, para os precos por kg e o indice por rede.
--     Os demais emitentes sem mapa sao mercadinhos locais (Villa Simpatia, Kami, Piratininga, Quitanda Maringa, SJC): ficam sem mapa e aparecem pelo nome.
--
-- ACCEPTANCE: select count(*) from nfe_imports where emitente_nome ~ '^CNPJ'; -> cai de 11 para as raizes sem nome real (1 a 2).
-- ROLLBACK:   nao ha (so melhora o texto de exibicao); delete from nfe_rede_map where cnpj_root='06057223' remove o mapa.

INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id) VALUES ('06057223', 'Assaí', 'chain-assai')
ON CONFLICT (cnpj_root) DO NOTHING;

WITH nomes AS (
  SELECT left(regexp_replace(emitente_cnpj, '[^0-9]', '', 'g'), 8) AS raiz,
         max(emitente_nome) FILTER (WHERE emitente_nome IS NOT NULL AND emitente_nome !~ '^CNPJ') AS nome
    FROM public.nfe_imports GROUP BY 1
)
UPDATE public.nfe_imports i SET emitente_nome = n.nome
  FROM nomes n
 WHERE n.raiz = left(regexp_replace(i.emitente_cnpj, '[^0-9]', '', 'g'), 8)
   AND n.nome IS NOT NULL AND (i.emitente_nome IS NULL OR i.emitente_nome ~ '^CNPJ');

UPDATE public.nfe_product_prices p SET emitente_nome = i.emitente_nome
  FROM public.nfe_imports i
 WHERE i.id = p.nfe_import_id AND i.emitente_nome !~ '^CNPJ' AND (p.emitente_nome IS NULL OR p.emitente_nome ~ '^CNPJ');
