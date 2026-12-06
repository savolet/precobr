-- Banana na cesta por nota fiscal: calculo pelos DOIS tipos de venda, peso (kg) e unidade/duzia (dz).
--
-- Pedido do dono (06/12): "banana, calcule pelos 2 tipos peso e unidade se der". O item da cesta e por duzia (7,5 dz), mas as notas
-- vendem banana por kg. NAO ha conversao kg<->duzia (nao invento peso medio): cada tipo e calculado com o que a nota diz.
--  * basis 'kg': itens vendidos em KG, preco por kg (limite plausivel 2 a 30);
--  * basis 'dz': itens vendidos em DZ/duzia (preco como esta) ou por UN (preco x 12 = duzia), limite plausivel 3 a 40 por duzia.
-- Estado em 06/12: todas as notas de banana sao por KG (Coop 6,94; Pao de Acucar 5,29; Tauste 6,98); nenhuma por unidade/duzia, entao a
-- linha 'dz' aparece sozinha quando houver nota. A coluna price_kg guarda o preco da base (por kg ou por duzia, conforme basis).
-- A tabela ganha basis na chave primaria; as linhas existentes ficam 'kg'. Demais regras iguais a 20261205140000.
--
-- ACCEPTANCE: select refresh_cesta_nfe_prices(); -> cb-banana com basis kg para Coop, Pao de Acucar e Tauste.
-- ROLLBACK:   reaplicar a funcao de 20261205140000; alter table drop column basis (apos remover linhas dz) e recriar a PK (item_id, cnpj_root).

ALTER TABLE public.cesta_basica_nfe_prices ADD COLUMN IF NOT EXISTS basis text NOT NULL DEFAULT 'kg' CHECK (basis IN ('kg', 'dz'));
ALTER TABLE public.cesta_basica_nfe_prices DROP CONSTRAINT IF EXISTS cesta_basica_nfe_prices_pkey;
ALTER TABLE public.cesta_basica_nfe_prices ADD PRIMARY KEY (item_id, cnpj_root, basis);

CREATE OR REPLACE FUNCTION public.refresh_cesta_nfe_prices()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '2min'
AS $$
DECLARE
  v_rows integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular os precos de nota fiscal';
  END IF;

  CREATE TEMP TABLE tmp_nfe_cesta ON COMMIT DROP AS
  WITH rules(item, basis, rx, excl, lo, hi) AS (VALUES
    ('cb-carne',  'kg', 'm[uú]sculo',                                   'hamburg|lingui|salsich|presunt|empanad|temper|caldo|nobre',                                      15::numeric, 200::numeric),
    ('cb-batata', 'kg', 'batata',                                       'palha|frit|doce|congel|chips|salgad|pur[eê]|snack|biscoit|bolinho|pizza',                         1,           30),
    ('cb-tomate', 'kg', 'tomate',                                       'molho|extrato|pelado|seco|polpa|catchup|ketchup|passata|cereja|sach|enlat|lata|ma[cç]o|suco|past|sopa|pizza|conserva|temper', 1, 40),
    ('cb-pao',    'kg', 'franc[eê]s|p[aã]o de sal|p[aã]ozinho',          'bisnag|hot ?dog|hamburg|forma|queijo|frango|molho|mostarda|batata|fritas|torrada|doce|integral|congel|mini|pacote|recheado|brioche|presunt', 5, 60),
    ('cb-banana', 'kg', 'banana',                                       'chips|passa|doce|bolo|gelo|barra|ma[cç]a|bombom|sorvete|iogurte|vitamina|suco|cereal|aveia|biscoit|geleia|gelatina', 2, 30),
    ('cb-banana', 'dz', 'banana',                                       'chips|passa|doce|bolo|gelo|barra|ma[cç]a|bombom|sorvete|iogurte|vitamina|suco|cereal|aveia|biscoit|geleia|gelatina', 3, 40)
  ),
  src AS (
    SELECT r.item, r.basis,
           left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) AS cnpj_root,
           CASE WHEN r.basis = 'kg' AND upper(coalesce(p.unidade, '')) IN ('KG', 'KGS') THEN p.preco_unitario
                WHEN r.basis = 'dz' AND upper(coalesce(p.unidade, '')) IN ('DZ', 'DZA', 'DUZIA', 'DÚZIA') THEN p.preco_unitario
                WHEN r.basis = 'dz' AND upper(coalesce(p.unidade, '')) IN ('UN', 'UND', 'UNID', 'UNIDADE', 'PC') THEN p.preco_unitario * 12
           END AS pr,
           r.lo, r.hi,
           p.nfe_import_id,
           p.data_emissao::date AS dia
      FROM public.nfe_product_prices p
      JOIN public.user_profiles up ON up.id = p.user_id AND up.is_active
                                  AND up.role::text IN ('master_admin', 'admin', 'analyst')
      JOIN rules r ON lower(p.nome_produto) ~ r.rx AND lower(p.nome_produto) !~ r.excl
     WHERE p.preco_unitario > 0
       AND p.data_emissao >= now() - interval '180 days'
  )
  SELECT s.item AS item_id, s.cnpj_root, s.basis,
         round((percentile_disc(0.5) WITHIN GROUP (ORDER BY s.pr))::numeric, 2) AS price_kg,
         count(*)::int AS n_itens,
         count(DISTINCT s.nfe_import_id)::int AS n_notas,
         max(s.dia) AS data_ref
    FROM src s
    JOIN public.nfe_rede_map m ON m.cnpj_root = s.cnpj_root
   WHERE s.pr BETWEEN s.lo AND s.hi
   GROUP BY s.item, s.basis, s.cnpj_root;

  SELECT count(*) INTO v_rows FROM tmp_nfe_cesta;

  DELETE FROM public.cesta_basica_nfe_prices;
  INSERT INTO public.cesta_basica_nfe_prices (item_id, cnpj_root, basis, price_kg, n_itens, n_notas, data_ref)
  SELECT item_id, cnpj_root, basis, price_kg, n_itens, n_notas, data_ref FROM tmp_nfe_cesta;

  RETURN jsonb_build_object(
    'rows', v_rows,
    'redes', (SELECT count(DISTINCT cnpj_root) FROM tmp_nfe_cesta),
    'itens', (SELECT count(DISTINCT item_id) FROM tmp_nfe_cesta)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_cesta_nfe_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_cesta_nfe_prices() TO authenticated;

