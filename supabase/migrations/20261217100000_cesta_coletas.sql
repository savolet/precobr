-- Cesta básica com os 13 itens: coleta dedicada diária (edge function cesta-basket-scan) + refresh que lê dela.
--
-- Problema (17/12): a cesta só lia ~148 produtos legados (72 com preço recente) e a descoberta de catálogo lê no máx. 250 produtos
-- por categoria e EXCLUI hortifruti/carne/padaria: cada rede aparecia com 5-8 dos 13 itens (o Zaffari vende 18 arroz brancos e
-- 31 leites integrais online, mas o catálogo tinha 4 arroz e nenhum leite integral). A coleta dedicada busca cada item por texto
-- em cada rede e grava o MENOR preço normalizado do item especificado (kg, L, café 500 g, óleo 900 ml, manteiga 200 g; frescos só
-- quando vendidos por kg). Banana fica de fora: o item da cesta é por dúzia e não há conversão dz<->kg definida.
--
-- Variação mensal: a série nova começa na primeira coleta; price_prev_month sai de coletas de 25 a 35 dias atrás (mesmo método) e
-- fica NULL até existir esse histórico (nunca compara com o método antigo). price_prev_year segue NULL.
-- Sem coleta recente (4 dias) a tabela é MANTIDA como está (não zera).
-- ROLLBACK: select cron.unschedule('cesta-scan-chunk-'||n) para n=0..3; recriar refresh_cesta_basica_prices() da migração
-- 20261215160000_cesta_ignora_cat.sql; drop function ingest_cesta_coletas(jsonb); drop table cesta_basica_coletas.

CREATE TABLE IF NOT EXISTS public.cesta_basica_coletas (
  id           bigserial PRIMARY KEY,
  item_id      text NOT NULL REFERENCES public.cesta_basica_items(id) ON DELETE CASCADE,
  chain_id     text NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
  collected_on date NOT NULL,
  price        numeric(10,2) NOT NULL CHECK (price > 0 AND price < 1000),
  n_products   integer NOT NULL DEFAULT 1 CHECK (n_products >= 1),
  sample       text[] NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, chain_id, collected_on)
);
CREATE INDEX IF NOT EXISTS idx_cesta_coletas_data ON public.cesta_basica_coletas (collected_on DESC);

ALTER TABLE public.cesta_basica_coletas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cesta_coletas_read ON public.cesta_basica_coletas;
CREATE POLICY cesta_coletas_read ON public.cesta_basica_coletas FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.cesta_basica_coletas FROM PUBLIC, anon;
GRANT SELECT ON public.cesta_basica_coletas TO authenticated;
GRANT ALL ON public.cesta_basica_coletas TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.cesta_basica_coletas_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.ingest_cesta_coletas(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_received integer := coalesce(jsonb_array_length(p_rows), 0);
  v_written  integer;
  v_day      date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin (usuário de serviço) pode gravar coletas da cesta';
  END IF;
  IF v_received = 0 THEN
    RETURN jsonb_build_object('received', 0, 'written', 0);
  END IF;

  WITH x AS (
    SELECT * FROM jsonb_to_recordset(p_rows) AS t(item_id text, chain_id text, price numeric, n_products integer, sample jsonb)
  ), ins AS (
    INSERT INTO public.cesta_basica_coletas (item_id, chain_id, collected_on, price, n_products, sample)
    SELECT x.item_id, x.chain_id, v_day, round(x.price, 2), greatest(coalesce(x.n_products, 1), 1),
           coalesce(ARRAY(SELECT left(jsonb_array_elements_text(coalesce(x.sample, '[]'::jsonb)), 120)), '{}')
      FROM x
      JOIN public.cesta_basica_items i ON i.id = x.item_id
      JOIN public.supermarket_chains c ON c.id = x.chain_id
     WHERE x.price > 0 AND x.price < 1000
    ON CONFLICT (item_id, chain_id, collected_on)
    DO UPDATE SET price = EXCLUDED.price, n_products = EXCLUDED.n_products, sample = EXCLUDED.sample, created_at = now()
    RETURNING 1
  )
  SELECT count(*) INTO v_written FROM ins;

  RETURN jsonb_build_object('received', v_received, 'written', v_written, 'day', v_day);
END;
$fn$;
REVOKE ALL ON FUNCTION public.ingest_cesta_coletas(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ingest_cesta_coletas(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.refresh_cesta_basica_prices()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET statement_timeout TO '5min'
AS $function$
DECLARE
  v_rows    integer;
  v_deleted integer;
  v_today   date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular a cesta básica';
  END IF;

  CREATE TEMP TABLE tmp_cesta ON COMMIT DROP AS
  WITH last AS (
    -- coleta mais recente de cada item/rede, no máximo 4 dias atrás, só redes habilitadas
    SELECT DISTINCT ON (k.item_id, k.chain_id) k.item_id, k.chain_id, k.price, k.collected_on
      FROM public.cesta_basica_coletas k
      JOIN public.supermarket_chains s ON s.id = k.chain_id AND s.enabled
     WHERE k.collected_on >= v_today - 4
     ORDER BY k.item_id, k.chain_id, k.collected_on DESC
  ), ref AS (
    SELECT item_id, (percentile_cont(0.5) WITHIN GROUP (ORDER BY price))::numeric AS ref_med, count(*) AS n
      FROM last GROUP BY item_id
  ), ok AS (
    -- descarta valor fora de faixa contra a mediana entre redes (erro de cadastro/embalagem); exige >= 3 redes no item
    SELECT l.*
      FROM last l
      JOIN ref r USING (item_id)
     WHERE r.n >= 3
       AND l.price BETWEEN (CASE WHEN l.item_id IN ('cb-batata','cb-tomate','cb-pao','cb-carne') THEN 0.4 ELSE 0.5 END) * r.ref_med
                       AND (CASE WHEN l.item_id IN ('cb-batata','cb-tomate','cb-pao','cb-carne') THEN 2.5 ELSE 2.0 END) * r.ref_med
  ), prev AS (
    -- coleta do mesmo item/rede mais próxima de 30 dias atrás (janela 25-35), mesmo método
    SELECT DISTINCT ON (k.item_id, k.chain_id) k.item_id, k.chain_id, k.price
      FROM public.cesta_basica_coletas k
     WHERE k.collected_on BETWEEN v_today - 35 AND v_today - 25
     ORDER BY k.item_id, k.chain_id, abs(k.collected_on - (v_today - 30))
  )
  SELECT o.item_id, o.chain_id, round(o.price, 2) AS price,
         CASE WHEN p.price BETWEEN 0.7 * o.price AND 1.43 * o.price THEN round(p.price, 2) END AS price_prev_month,
         o.collected_on::timestamptz AS scanned_at
    FROM ok o
    LEFT JOIN prev p ON p.item_id = o.item_id AND p.chain_id = o.chain_id;

  SELECT count(*) INTO v_rows FROM tmp_cesta;
  IF v_rows < 20 THEN
    RETURN jsonb_build_object('refreshed', false, 'reason', 'poucas coletas recentes (' || v_rows || ' linhas); tabela mantida');
  END IF;

  DELETE FROM public.cesta_basica_chain_prices;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  INSERT INTO public.cesta_basica_chain_prices
         (item_id, chain_id, price, price_prev_month, price_prev_year, in_stock, scanned_at)
  SELECT item_id, chain_id, price, price_prev_month, NULL, true, scanned_at FROM tmp_cesta;

  RETURN jsonb_build_object(
    'refreshed', true,
    'rows', v_rows,
    'deleted_old_rows', v_deleted,
    'chains', (SELECT count(DISTINCT chain_id) FROM tmp_cesta),
    'items', (SELECT count(DISTINCT item_id) FROM tmp_cesta),
    'with_prev_month', (SELECT count(*) FROM tmp_cesta WHERE price_prev_month IS NOT NULL)
  );
END;
$function$;

-- Coleta diária, em 4 blocos de redes, depois da ponte (17:45 UTC) e antes do refresh da cesta (19:10 UTC)
DO $do$
DECLARE n integer;
BEGIN
  FOR n IN 0..3 LOOP
    PERFORM cron.unschedule('cesta-scan-chunk-' || n) WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cesta-scan-chunk-' || n);
    PERFORM cron.schedule(
      'cesta-scan-chunk-' || n,
      (n * 10)::text || ' 18 * * *',
      'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/cesta-basket-scan'', '
        || 'headers := public.scan_cron_headers(), '
        || 'body := ''{"source":"cron","chunk":' || n::text || '}''::jsonb);'
    );
  END LOOP;
END
$do$;
