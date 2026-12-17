-- IPCA "Detergente" = lava-louças líquido. O padrão antigo (^detergente) também pegava detergente em pó, tablete para
-- máquina de lavar louças e detergente sanitário, misturando itens que o IBGE não mede nesse subitem.
-- Testado em produção em 17/12/2026: o novo padrão casa só detergente líquido (Ypê, Limpol etc.).
-- A confirmação do mapeamento (status 'confirmed') continua sendo decisão do administrador na tela /comparacao-ibge.
update public.ibge_item_map
set name_pattern = '^detergente(?!.*(em p[oó]|sanit[aá]rio|m[aá]quina|tablete|lava[- ]lou[cç]as em|box|blindex|vaso|banheiro))',
    updated_at = now()
where ibge_name = 'Detergente';
