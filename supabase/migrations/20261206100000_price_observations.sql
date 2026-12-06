-- Inflacao por rede, etapa 1: TABELA UNICA DE OBSERVACOES de preco (coleta nos sites + notas fiscais), com a serie inteira.
--
-- Contexto (06/12): cesta_basica_chain_prices e cesta_basica_nfe_prices guardam so o ULTIMO preco (janela de 180 dias) e nao servem para
-- medir variacao. Indice de inflacao exige o MESMO produto observado em datas diferentes. Esta tabela guarda uma observacao por
-- (fonte, rede, produto, unidade, dia); as etapas seguintes (funcoes de indice, tela) leem daqui.
--
-- Regras:
--  * source 'coleta': mediana do dia (America/Sao_Paulo) de chain_price_history/chain_prices (em estoque, preco > 0).
--    product_key = 'prod:<products.id>' (os EANs do catalogo coletado sao sinteticos, nao servem de chave).
--  * source 'nfe': preco unitario da nota (vUnCom; o desconto vale so no total, decisao do dono) agregado por mediana no dia.
--    product_key = 'ean:<gtin>' quando ha GTIN valido (8-14 digitos, nao zerado), senao 'cod:<codigo da loja>' (estavel dentro da rede).
--    Rede = nfe_rede_map.chain_id quando mapeada, senao 'nfe:<cnpj raiz>'. So notas importadas por usuarios de confianca
--    (master_admin/admin/analyst, ativos), como em refresh_cesta_nfe_prices().
--  * unidade faz parte da chave: o mesmo codigo vendido por UN e por KG nao se compara.
--
-- LGPD: a tabela NAO tem user_id nem referencia a nota; ainda assim "loja + dia + produtos" pode reconstruir uma compra, entao so
-- admin le as linhas (RLS). O publico enxergara apenas indices agregados (etapas seguintes).
--
-- ACCEPTANCE: select refresh_price_observations(); -> linhas de 'coleta' e 'nfe'; select source, count(*) from price_observations group by 1;
-- ROLLBACK:   select cron.unschedule('refresh-price-observations'); drop function public.refresh_price_observations();
--             drop table public.price_observations;

CREATE TABLE IF NOT EXISTS public.price_observations (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text    NOT NULL CHECK (source IN ('coleta', 'nfe')),
  chain_key    text    NOT NULL,
  product_key  text    NOT NULL,
  ean          text,
  unidade      text    NOT NULL DEFAULT '',
  price        numeric(12,4) NOT NULL CHECK (price > 0),
  observed_on  date    NOT NULL,
  n_amostras   integer NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, chain_key, product_key, unidade, observed_on)
);

CREATE INDEX IF NOT EXISTS price_observations_source_day_idx ON public.price_observations (source, observed_on);
CREATE INDEX IF NOT EXISTS price_observations_series_idx ON public.price_observations (source, chain_key, product_key, unidade, observed_on);

ALTER TABLE public.price_observations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_read_price_observations ON public.price_observations;
CREATE POLICY admin_read_price_observations ON public.price_observations FOR SELECT TO authenticated
  USING (public.has_min_role('admin'));
-- sem politica de escrita: so a funcao SECURITY DEFINER (e service_role) grava.

CREATE OR REPLACE FUNCTION public.refresh_price_observations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_coleta integer;
  v_nfe    integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular as observacoes de preco';
  END IF;

  -- ── coleta nos sites: mediana do dia por rede e produto ──────────────────────────────────────────────────────────────
  WITH raw AS (
    SELECT chain_id, product_id, price, scanned_at FROM public.chain_price_history WHERE in_stock AND price > 0
    UNION
    SELECT chain_id, product_id, price, scanned_at FROM public.chain_prices WHERE in_stock AND price > 0
  ),
  daily AS (
    SELECT r.chain_id, r.product_id, (r.scanned_at AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
           (percentile_disc(0.5) WITHIN GROUP (ORDER BY r.price))::numeric AS price, count(*)::int AS n
      FROM raw r
     GROUP BY 1, 2, 3
  ),
  ins AS (
    INSERT INTO public.price_observations (source, chain_key, product_key, ean, unidade, price, observed_on, n_amostras)
    SELECT 'coleta', d.chain_id, 'prod:' || d.product_id, NULL, coalesce(lower(p.unit), ''), d.price, d.dia, d.n
      FROM daily d
      JOIN public.products p ON p.id = d.product_id
    ON CONFLICT (source, chain_key, product_key, unidade, observed_on)
    DO UPDATE SET price = EXCLUDED.price, n_amostras = EXCLUDED.n_amostras, updated_at = now()
    RETURNING 1
  )
  SELECT count(*) INTO v_coleta FROM ins;

  -- ── notas fiscais: preco unitario da nota, mediana do dia por rede e produto ─────────────────────────────────────────
  WITH src AS (
    SELECT coalesce(m.chain_id, 'nfe:' || left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8)) AS chain_key,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN 'ean:' || p.ean_gtin
                ELSE 'cod:' || coalesce(nullif(p.codigo_produto, ''), md5(lower(p.nome_produto))) END AS product_key,
           CASE WHEN p.ean_gtin ~ '^[0-9]{8,14}$' AND p.ean_gtin !~ '^0+$' THEN p.ean_gtin END AS ean,
           lower(coalesce(p.unidade, '')) AS unidade,
           p.preco_unitario AS price,
           (p.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      FROM public.nfe_product_prices p
      JOIN public.user_profiles up ON up.id = p.user_id AND up.is_active
                                  AND up.role::text IN ('master_admin', 'admin', 'analyst')
      LEFT JOIN public.nfe_rede_map m ON m.cnpj_root = left(regexp_replace(p.emitente_cnpj, '[^0-9]', '', 'g'), 8)
     WHERE p.preco_unitario > 0 AND p.data_emissao IS NOT NULL
  ),
  daily AS (
    SELECT chain_key, product_key, max(ean) AS ean, unidade, dia,
           (percentile_disc(0.5) WITHIN GROUP (ORDER BY price))::numeric AS price, count(*)::int AS n
      FROM src
     GROUP BY chain_key, product_key, unidade, dia
  ),
  ins AS (
    INSERT INTO public.price_observations (source, chain_key, product_key, ean, unidade, price, observed_on, n_amostras)
    SELECT 'nfe', chain_key, product_key, ean, unidade, price, dia, n FROM daily
    ON CONFLICT (source, chain_key, product_key, unidade, observed_on)
    DO UPDATE SET price = EXCLUDED.price, ean = EXCLUDED.ean, n_amostras = EXCLUDED.n_amostras, updated_at = now()
    RETURNING 1
  )
  SELECT count(*) INTO v_nfe FROM ins;

  RETURN jsonb_build_object(
    'coleta_upserts', v_coleta,
    'nfe_upserts', v_nfe,
    'total', (SELECT count(*) FROM public.price_observations)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_price_observations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_price_observations() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-price-observations') THEN
    PERFORM cron.unschedule('refresh-price-observations');
  END IF;
  PERFORM cron.schedule(
    'refresh-price-observations',
    '30 19 * * *',
    $cron$
    set statement_timeout = '5min';
    with r as (select public.refresh_price_observations() as res)
    insert into public.cron_job_log (job, result)
    select 'refresh_price_observations', res from r;
    $cron$
  );
END;
$$;
