-- Cesta basica: precos POR KG vindos de notas fiscais (NF-e/NFC-e importadas em /importar-nfe).
--
-- Contexto (05/12): carne, batata, tomate e pao frances nao existem no catalogo coletado pelas varreduras (so 8 dos 13 itens),
-- e as varreduras do Tauste/Assai/Pao de Acucar nao funcionam (robots.txt / API 404). Decisao do dono do projeto: usar o preco por kg
-- das notas fiscais que ele mesmo importa. Banana fica de fora: o item da cesta e por duzia e nao ha conversao dz<->kg definida.
--
-- Por que TABELA SEPARADA (e nao linhas em cesta_basica_chain_prices): a tela compara redes so nos itens que TODAS tem e exige >= 4
-- itens por rede (src/lib/cestaComparison.ts). Linhas de nota com 2-4 itens por rede nao entrariam na comparacao e poderiam derrubar
-- redes validas da comparacao; API v1, planejador e cesta otimizada tambem leem aquela tabela. Aqui o dado fica isolado, rotulado
-- como "preco de nota fiscal" e exibido num bloco proprio da tela.
--
-- Regras:
--  * rede identificada pelo CNPJ RAIZ (8 digitos) do emitente -> nfe_rede_map (vale para qualquer filial);
--  * so itens com unidade KG; casamento por nome (regex estrita por item) e limites de preco plausivel por kg;
--  * preco = mediana DISCRETA (percentile_disc, sempre um preco real) dos ultimos 180 dias;
--  * so notas importadas por usuarios de confianca (master_admin/admin/analyst, ativos): dado publico nao pode ser envenenado por
--    nota inventada de usuario comum;
--  * guarda no maximo: item, rede, preco/kg, n de itens, n de notas e data da nota mais recente. NENHUM dado pessoal, user_id ou produto.
--
-- ACCEPTANCE: select refresh_cesta_nfe_prices(); -> rows >= 1; select * from cesta_basica_nfe_prices;
-- ROLLBACK:   select cron.unschedule('refresh-cesta-nfe'); drop function public.refresh_cesta_nfe_prices();
--             drop table public.cesta_basica_nfe_prices; drop table public.nfe_rede_map;

CREATE TABLE IF NOT EXISTS public.nfe_rede_map (
  cnpj_root  text PRIMARY KEY CHECK (cnpj_root ~ '^[0-9]{8}$'),
  rede_nome  text NOT NULL,
  chain_id   text REFERENCES public.supermarket_chains(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.nfe_rede_map (cnpj_root, rede_nome, chain_id) VALUES
  ('65897910', 'Tauste', 'chain-tauste'),
  ('57508426', 'Coop',   NULL)
ON CONFLICT (cnpj_root) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.cesta_basica_nfe_prices (
  item_id       text NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  cnpj_root     text NOT NULL REFERENCES public.nfe_rede_map(cnpj_root) ON DELETE CASCADE,
  price_kg      numeric(10,2) NOT NULL CHECK (price_kg > 0),
  n_itens       integer NOT NULL,
  n_notas       integer NOT NULL,
  data_ref      date NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, cnpj_root)
);

ALTER TABLE public.nfe_rede_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cesta_basica_nfe_prices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_nfe_rede_map ON public.nfe_rede_map;
CREATE POLICY public_read_nfe_rede_map ON public.nfe_rede_map FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_nfe_rede_map ON public.nfe_rede_map;
CREATE POLICY admin_write_nfe_rede_map ON public.nfe_rede_map FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS public_read_cesta_nfe_prices ON public.cesta_basica_nfe_prices;
CREATE POLICY public_read_cesta_nfe_prices ON public.cesta_basica_nfe_prices FOR SELECT USING (true);
-- sem politica de escrita: so a funcao SECURITY DEFINER (e service_role) grava.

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
  WITH rules(item, rx, excl, lo, hi) AS (VALUES
    ('cb-carne',  'm[uú]sculo',                                   'hamburg|lingui|salsich|presunt|empanad|temper|caldo|nobre',                                      15::numeric, 200::numeric),
    ('cb-batata', 'batata',                                       'palha|frit|doce|congel|chips|salgad|pur[eê]|snack|biscoit|bolinho|pizza',                         1,           30),
    ('cb-tomate', 'tomate',                                       'molho|extrato|pelado|seco|polpa|catchup|ketchup|passata|cereja|sach|enlat|lata|ma[cç]o|suco|past|sopa|pizza|conserva|temper', 1, 40),
    ('cb-pao',    'franc[eê]s|p[aã]o de sal|p[aã]ozinho',          'bisnag|hot ?dog|hamburg|forma|queijo|frango|molho|mostarda|batata|fritas|torrada|doce|integral|congel|mini|pacote|recheado|brioche|presunt', 5, 60)
  ),
  src AS (
    SELECT r.item,
           left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8) AS cnpj_root,
           p.preco_unitario AS pr,
           p.nfe_import_id,
           p.data_emissao::date AS dia
      FROM public.nfe_product_prices p
      JOIN public.user_profiles up ON up.id = p.user_id AND up.is_active
                                  AND up.role::text IN ('master_admin', 'admin', 'analyst')
      JOIN rules r ON lower(p.nome_produto) ~ r.rx AND lower(p.nome_produto) !~ r.excl
     WHERE upper(coalesce(p.unidade, '')) IN ('KG', 'KGS')
       AND p.preco_unitario BETWEEN r.lo AND r.hi
       AND p.data_emissao >= now() - interval '180 days'
  )
  SELECT s.item AS item_id, s.cnpj_root,
         round((percentile_disc(0.5) WITHIN GROUP (ORDER BY s.pr))::numeric, 2) AS price_kg,
         count(*)::int AS n_itens,
         count(DISTINCT s.nfe_import_id)::int AS n_notas,
         max(s.dia) AS data_ref
    FROM src s
    JOIN public.nfe_rede_map m ON m.cnpj_root = s.cnpj_root
   GROUP BY s.item, s.cnpj_root;

  SELECT count(*) INTO v_rows FROM tmp_nfe_cesta;

  DELETE FROM public.cesta_basica_nfe_prices;
  INSERT INTO public.cesta_basica_nfe_prices (item_id, cnpj_root, price_kg, n_itens, n_notas, data_ref)
  SELECT item_id, cnpj_root, price_kg, n_itens, n_notas, data_ref FROM tmp_nfe_cesta;

  RETURN jsonb_build_object(
    'rows', v_rows,
    'redes', (SELECT count(DISTINCT cnpj_root) FROM tmp_nfe_cesta),
    'itens', (SELECT count(DISTINCT item_id) FROM tmp_nfe_cesta)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_cesta_nfe_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_cesta_nfe_prices() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-cesta-nfe') THEN
    PERFORM cron.unschedule('refresh-cesta-nfe');
  END IF;
  PERFORM cron.schedule(
    'refresh-cesta-nfe',
    '20 19 * * *',
    $cron$
    set statement_timeout = '2min';
    with r as (select public.refresh_cesta_nfe_prices() as res)
    insert into public.cron_job_log (job, result)
    select 'refresh_cesta_nfe_prices', res from r;
    $cron$
  );
END;
$$;
