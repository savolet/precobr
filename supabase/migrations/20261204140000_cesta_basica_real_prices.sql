-- Cesta Básica com preços REAIS.
--
-- Problema (verificado em 04/12): as 273 linhas de cesta_basica_chain_prices eram seed de 04/09 (21 redes x 13 itens), nunca
-- atualizadas. A varredura só gravava para 5 redes e com ids curtos ('carrefour') que não casam com os da tabela
-- ('chain-carrefour'): 0 linhas novas. Telas, /api/v1/basket, planejador e cesta otimizada serviam o seed como real.
--
-- O que esta migração faz:
--   * refresh_cesta_basica_prices(): recalcula a tabela a partir de chain_prices (preços reais das últimas 10 dias):
--       - casa produtos do catálogo a cada item com regras de nome estritas (sem integral, parboilizado, light etc.);
--       - NORMALIZA o tamanho: kg e L por unidade; café por 500 g, óleo por 900 ml, manteiga por 200 g (mesma base do seed);
--       - preço da rede = MEDIANA dos produtos casados; descarta valores fora de 0,4x a 2,5x da mediana entre redes;
--       - price_prev_month = mediana de 25 a 35 dias atrás no histórico, só se existir e ficar entre 0,7x e 1,43x do preço atual
--         (variações maiores são ruído de casamento de produto; senão NULL);
--       - price_prev_year = NULL (não há como medir: o histórico real tem ~35 dias).
--     Só 8 dos 13 itens existem no catálogo (arroz, feijão, farinha, açúcar, óleo, manteiga, leite, café). Banana, batata,
--     carne, pão francês e tomate NÃO são coletados: ficam sem linhas (as telas mostram "—").
--     Segurança: se o cálculo render menos de 20 linhas, NÃO apaga nada (retorna skipped).
--   * cron 'refresh-cesta-basica' diário às 19:10 UTC (depois do recálculo das 18:50), com log em cron_job_log.
--
-- ACCEPTANCE: select refresh_cesta_basica_prices();  -> {"rows": N>=20, ...}; select count(*), max(scanned_at) from cesta_basica_chain_prices;
-- ROLLBACK:   select cron.unschedule('refresh-cesta-basica'); drop function public.refresh_cesta_basica_prices();
--             (os valores antigos eram o seed de supabase/migrations/20260905180000_seed_cesta_basica.sql)

CREATE OR REPLACE FUNCTION public.refresh_cesta_basica_prices()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE
  v_rows    integer;
  v_deleted integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular a cesta básica';
  END IF;

  CREATE TEMP TABLE tmp_cesta ON COMMIT DROP AS
  -- BEGIN-QUERY
  WITH rules(item, rx, excl, basis) AS (VALUES
    ('cb-arroz',    '^arroz (tipo 1|branco)|^arroz agulhinha', 'integral|parboiliz|arb[oó]reo|japon|cateto|negro|vermelho|sach|pronto|risoto|bolinho|biscoito|doce', 'kg'),
    ('cb-feijao',   '^feij[aã]o carioca', 'sach|pronto|tropeiro|feijoada|caldo|enlatado|lata', 'kg'),
    ('cb-farinha',  '^farinha de trigo', 'integral|especial para|pizza|sach|mistura|bolo|rosca', 'kg'),
    ('cb-acucar',   '^a[cç][uú]car (cristal|refinado)', 'mascavo|demerara|confeit|impalp|light|ado[cç]ante|org[aâ]nico|baun|cubo|sach', 'kg'),
    ('cb-oleo',     '^[oó]leo de soja', 'girassol|milho|canola|composto|spray|azeite', 'ml900'),
    ('cb-manteiga', '^manteiga com sal', 'amendoim|cacau|margarina|garrafa|ghee|castanha|vegetal|sem sal', 'g200'),
    ('cb-leite',    '^leite (integral|uht integral|longa vida integral)', 'condensado|creme|p[oó]|desnat|semi|coco|aveia|soja|am[eê]ndoa|zero|lactose|fermentado|achocolat|f[oó]rmula', 'L'),
    ('cb-cafe',     '^caf[eé] (torrado|em p[oó]|mo[ií]do)', 'capsula|c[aá]psula|sol[uú]vel|descafe|espresso|cappuccino|pronto|bebida|gr[aã]o|instant', 'g500')
  ),
  obs AS (
    SELECT r.item, r.basis, cp.chain_id, cp.price, cp.scanned_at, 'cur'::text AS src, p.unit
      FROM rules r
      JOIN public.products p ON lower(p.name) ~ r.rx AND NOT (lower(p.name) ~ r.excl)
      JOIN public.chain_prices cp ON cp.product_id = p.id
     WHERE cp.in_stock AND cp.price > 0
       AND cp.url ~* '^https?://[^/]+/.+'
       AND cp.scanned_at >= now() - interval '10 days'
    UNION ALL
    SELECT r.item, r.basis, h.chain_id, h.price, h.scanned_at, 'prev'::text, p.unit
      FROM rules r
      JOIN public.products p ON lower(p.name) ~ r.rx AND NOT (lower(p.name) ~ r.excl)
      JOIN public.chain_price_history h ON h.product_id = p.id
     WHERE h.in_stock AND h.price > 0
       AND h.scanned_at BETWEEN now() - interval '35 days' AND now() - interval '25 days'
  ),
  parsed AS (
    SELECT o.*,
           replace((regexp_match(lower(coalesce(o.unit, '')), '^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml)$'))[1], ',', '.')::numeric AS num,
           (regexp_match(lower(coalesce(o.unit, '')), '^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml)$'))[2] AS u
      FROM obs o
  ),
  norm AS (
    SELECT item, chain_id, src, scanned_at,
           CASE
             WHEN basis = 'kg'    AND u = 'kg' THEN price / num
             WHEN basis = 'kg'    AND u = 'g'  THEN price / (num / 1000)
             WHEN basis = 'L'     AND u = 'l'  THEN price / num
             WHEN basis = 'L'     AND u = 'ml' THEN price / (num / 1000)
             WHEN basis = 'ml900' AND u = 'ml' THEN price / num * 900
             WHEN basis = 'ml900' AND u = 'l'  THEN price / (num * 1000) * 900
             WHEN basis = 'g500'  AND u = 'g'  THEN price / num * 500
             WHEN basis = 'g500'  AND u = 'kg' THEN price / (num * 1000) * 500
             WHEN basis = 'g200'  AND u = 'g'  THEN price / num * 200
             WHEN basis = 'g200'  AND u = 'kg' THEN price / (num * 1000) * 200
           END AS pr
      FROM parsed
     WHERE num > 0
  ),
  cur AS (
    SELECT item, chain_id,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY pr))::numeric AS med,
           max(scanned_at) AS last_at
      FROM norm WHERE src = 'cur' AND pr IS NOT NULL GROUP BY item, chain_id
  ),
  ref AS (
    SELECT item, (percentile_cont(0.5) WITHIN GROUP (ORDER BY med))::numeric AS ref_med FROM cur GROUP BY item
  ),
  cur_ok AS (
    SELECT c.* FROM cur c JOIN ref r USING (item)
     WHERE c.med BETWEEN 0.4 * r.ref_med AND 2.5 * r.ref_med
  ),
  prev AS (
    SELECT item, chain_id, (percentile_cont(0.5) WITHIN GROUP (ORDER BY pr))::numeric AS med
      FROM norm WHERE src = 'prev' AND pr IS NOT NULL GROUP BY item, chain_id
  )
  SELECT c.item AS item_id, c.chain_id,
         round(c.med, 2) AS price,
         CASE WHEN p.med BETWEEN 0.7 * c.med AND 1.43 * c.med THEN round(p.med, 2) END AS price_prev_month,
         c.last_at AS scanned_at
    FROM cur_ok c
    LEFT JOIN prev p ON p.item = c.item AND p.chain_id = c.chain_id
    JOIN public.cesta_basica_items i ON i.id = c.item
    JOIN public.supermarket_chains s ON s.id = c.chain_id
  -- END-QUERY
  ;

  SELECT count(*) INTO v_rows FROM tmp_cesta;
  IF v_rows < 20 THEN
    RETURN jsonb_build_object('refreshed', false, 'reason', 'poucos dados reais (' || v_rows || ' linhas); tabela mantida');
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
$$;

REVOKE ALL ON FUNCTION public.refresh_cesta_basica_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_cesta_basica_prices() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-cesta-basica') THEN
    PERFORM cron.unschedule('refresh-cesta-basica');
  END IF;
  PERFORM cron.schedule(
    'refresh-cesta-basica',
    '10 19 * * *',
    $cron$
    set statement_timeout = '5min';
    with r as (select public.refresh_cesta_basica_prices() as res)
    insert into public.cron_job_log (job, result)
    select 'refresh_cesta_basica_prices', res from r;
    $cron$
  );
END;
$$;
