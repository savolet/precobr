-- Round 7: IBGE IPCA monthly variation vs our same-item price variation.
--
-- Source (public, read-only): IBGE SIDRA table 7060 (IPCA, national), v63 = monthly variation %, v66 = weight %,
-- classification c315 (groups / subitems). Item codes below come from that real API response, not invented.
--
-- Design (nothing leaves the database, no service-role key, no edge function):
--   ibge_sync_start()  -> pg_net GET to SIDRA, remembers the request id
--   ibge_sync_finish() -> reads the stored response and upserts ibge_ipca_monthly
--   pg_cron runs start 12:00 / finish 12:05 UTC on days 11-20 (IPCA is released around the 10th; upserts are idempotent)
--
-- Our variation (get_ibge_variation_comparison): geometric mean of price ratios of the SAME chain + SAME
-- store_item_key ('ean:...'), last price of the month / last price before the month (or first price inside the
-- month when there is none before it). Pairs spanning < 14 days and moves above 50% are ignored. A result needs
-- >= 20 pairs from >= 3 chains, otherwise it is reported as 'sem_dados_suficientes'. If the average span is
-- < 25 days it is flagged 'janela_parcial': it is NOT a full IBGE reference month.
-- The item mapping is by product NAME only (IBGE specifications are not available) and starts as 'proposed':
-- only 'confirmed' rows are used.
--
-- ACCEPTANCE
--   SELECT count(*) FROM public.ibge_item_map;                                   -> 18
--   SELECT public.ibge_sync_start();  (wait ~1 min)  SELECT public.ibge_sync_finish();  -> {"ok":true,...}
--   SELECT count(*) FROM public.ibge_ipca_monthly;                               -> > 1000
-- ROLLBACK
--   SELECT cron.unschedule('ibge-ipca-sync-start'); SELECT cron.unschedule('ibge-ipca-sync-finish');
--   DROP FUNCTION IF EXISTS public.get_ibge_variation_comparison(date);
--   DROP FUNCTION IF EXISTS public.ibge_sync_finish(); DROP FUNCTION IF EXISTS public.ibge_sync_start();
--   DROP TABLE IF EXISTS public.ibge_sync_state, public.ibge_item_map, public.ibge_ipca_monthly;

-- 1. Tables ------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ibge_ipca_monthly (
  item_code     text        NOT NULL,
  item_name     text        NOT NULL,
  month         date        NOT NULL,
  variation_pct numeric,
  weight_pct    numeric,
  fetched_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_code, month),
  CONSTRAINT ibge_ipca_monthly_month_first_day CHECK (month = date_trunc('month', month)::date)
);

CREATE TABLE IF NOT EXISTS public.ibge_item_map (
  ibge_code    text PRIMARY KEY,
  ibge_name    text NOT NULL,
  name_pattern text NOT NULL,
  status       text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'rejected')),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ibge_sync_state (
  id           integer PRIMARY KEY CHECK (id = 1),
  request_id   bigint,
  requested_at timestamptz,
  last_result  jsonb
);

-- 2. RLS ---------------------------------------------------------------------------------------------
ALTER TABLE public.ibge_ipca_monthly ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibge_item_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibge_sync_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ibge_ipca_monthly, public.ibge_item_map, public.ibge_sync_state FROM anon, authenticated;
GRANT SELECT ON public.ibge_ipca_monthly, public.ibge_item_map TO authenticated;
GRANT UPDATE (status, updated_at) ON public.ibge_item_map TO authenticated;

DROP POLICY IF EXISTS ibge_ipca_monthly_read ON public.ibge_ipca_monthly;
CREATE POLICY ibge_ipca_monthly_read ON public.ibge_ipca_monthly FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS ibge_item_map_read ON public.ibge_item_map;
CREATE POLICY ibge_item_map_read ON public.ibge_item_map FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS ibge_item_map_admin_update ON public.ibge_item_map;
CREATE POLICY ibge_item_map_admin_update ON public.ibge_item_map FOR UPDATE TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

-- 3. Mapping proposals (codes from the real SIDRA response; name patterns tested against the catalogue) -
INSERT INTO public.ibge_item_map (ibge_code, ibge_name, name_pattern) VALUES
  ('1101002', 'Arroz',             '^arroz'),
  ('1101052', 'Feijão - preto',    '^feij[aã]o preto'),
  ('1101053', 'Feijão - fradinho', '^feij[aã]o fradinho'),
  ('1101073', 'Feijão - carioca',  '^feij[aã]o carioca'),
  ('1102006', 'Macarrão',          '^macarr[aã]o(?!.*instant)'),
  ('1102012', 'Farinha de trigo',  '^farinha de trigo'),
  ('1104003', 'Açúcar refinado',   '^a[cç][uú]car refinado'),
  ('1104004', 'Açúcar cristal',    '^a[cç][uú]car cristal'),
  ('1110044', 'Ovo de galinha',    '^ovos?(?!.*codorna)( |$)'),
  ('1111004', 'Leite longa vida',  '^leite (integral|desnatado|semidesnatado).*uht|^leite uht'),
  ('1111008', 'Leite condensado',  '^leite condensado'),
  ('1111009', 'Leite em pó',       '^leite em p[oó]'),
  ('1113013', 'Óleo de soja',      '^[oó]leo de soja'),
  ('1113040', 'Margarina',         '^margarina'),
  ('1114022', 'Café moído',        '^caf[eé] (torrado|mo[ií]do|tradicional|extra)'),
  ('2104008', 'Detergente',        '^detergente'),
  ('2104009', 'Sabão em pó',       '^sab[aã]o em p[oó]'),
  ('6301017', 'Papel higiênico',   '^papel higi[eê]nico')
ON CONFLICT (ibge_code) DO NOTHING;

-- 4. Sync (database only) ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ibge_sync_start()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id bigint;
BEGIN
  SELECT net.http_get(
    url := 'https://apisidra.ibge.gov.br/values/t/7060/n1/all/v/63,66/p/last%203/c315/all/h/n',
    timeout_milliseconds := 60000
  ) INTO v_id;

  INSERT INTO public.ibge_sync_state (id, request_id, requested_at)
  VALUES (1, v_id, now())
  ON CONFLICT (id) DO UPDATE SET request_id = EXCLUDED.request_id, requested_at = EXCLUDED.requested_at;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ibge_sync_finish()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id     bigint;
  v_status integer;
  v_body   text;
  v_err    text;
  v_rows   integer;
  v_result jsonb;
BEGIN
  SELECT request_id INTO v_id FROM public.ibge_sync_state WHERE id = 1;
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_request');
  END IF;

  SELECT r.status_code, r.content, r.error_msg INTO v_status, v_body, v_err
  FROM net._http_response r WHERE r.id = v_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'response_not_ready', 'request_id', v_id);
  END IF;
  IF v_status IS DISTINCT FROM 200 OR v_body IS NULL THEN
    v_result := jsonb_build_object('ok', false, 'reason', 'http_error', 'status', v_status, 'error', v_err);
    UPDATE public.ibge_sync_state SET last_result = v_result WHERE id = 1;
    RETURN v_result;
  END IF;

  WITH raw AS (
    SELECT e->>'D4N' AS n, e->>'D3C' AS ym, e->>'D2C' AS var, e->>'V' AS v
    FROM jsonb_array_elements(v_body::jsonb) e
  ),
  parsed AS (
    SELECT CASE WHEN n ~ '^[0-9]+\.' THEN split_part(n, '.', 1) ELSE '0' END AS code,
           regexp_replace(n, '^[0-9]+\.', '') AS name,
           to_date(ym || '01', 'YYYYMMDD') AS month,
           max(CASE WHEN var = '63' AND v ~ '^-?[0-9]+(\.[0-9]+)?$' THEN v::numeric END) AS vp,
           max(CASE WHEN var = '66' AND v ~ '^-?[0-9]+(\.[0-9]+)?$' THEN v::numeric END) AS w
    FROM raw
    WHERE ym ~ '^[0-9]{6}$'
    GROUP BY 1, 2, 3
  )
  INSERT INTO public.ibge_ipca_monthly (item_code, item_name, month, variation_pct, weight_pct, fetched_at)
  SELECT code, name, month, vp, w, now() FROM parsed
  ON CONFLICT (item_code, month) DO UPDATE
    SET item_name = EXCLUDED.item_name,
        variation_pct = EXCLUDED.variation_pct,
        weight_pct = EXCLUDED.weight_pct,
        fetched_at = EXCLUDED.fetched_at;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  v_result := jsonb_build_object('ok', true, 'rows', v_rows,
    'latest_month', (SELECT max(month) FROM public.ibge_ipca_monthly));
  UPDATE public.ibge_sync_state SET last_result = v_result WHERE id = 1;
  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ibge_sync_start() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ibge_sync_finish() FROM PUBLIC, anon, authenticated;

-- 5. Comparison RPC ----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_ibge_variation_comparison(p_month date)
RETURNS TABLE (
  ibge_code           text,
  ibge_name           text,
  mapping_status      text,
  ibge_variation_pct  numeric,
  ibge_weight_pct     numeric,
  our_variation_pct   numeric,
  pairs               integer,
  chains              integer,
  items               integer,
  avg_span_days       numeric,
  status              text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH ms AS (SELECT date_trunc('month', p_month)::date AS d),
  maps AS (SELECT * FROM public.ibge_item_map WHERE status = 'confirmed'),
  obs AS (
    SELECT mp.ibge_code, h.chain_id, h.store_item_key, h.price, h.scanned_at
    FROM maps mp
    JOIN public.products p ON p.name ~* mp.name_pattern
    JOIN public.chain_price_history h ON h.product_id = p.id
    WHERE h.store_item_key LIKE 'ean:%'
      AND h.price > 0
      AND h.scanned_at <  (SELECT d FROM ms) + interval '1 month'
      AND h.scanned_at >= (SELECT d FROM ms) - interval '1 month'
  ),
  prev AS (
    SELECT DISTINCT ON (ibge_code, chain_id, store_item_key)
           ibge_code, chain_id, store_item_key, price AS p0, scanned_at AS t0
    FROM obs WHERE scanned_at < (SELECT d FROM ms)
    ORDER BY ibge_code, chain_id, store_item_key, scanned_at DESC
  ),
  first_in AS (
    SELECT DISTINCT ON (ibge_code, chain_id, store_item_key)
           ibge_code, chain_id, store_item_key, price AS f0, scanned_at AS ft
    FROM obs WHERE scanned_at >= (SELECT d FROM ms)
    ORDER BY ibge_code, chain_id, store_item_key, scanned_at ASC
  ),
  last_in AS (
    SELECT DISTINCT ON (ibge_code, chain_id, store_item_key)
           ibge_code, chain_id, store_item_key, price AS p1, scanned_at AS t1
    FROM obs WHERE scanned_at >= (SELECT d FROM ms)
    ORDER BY ibge_code, chain_id, store_item_key, scanned_at DESC
  ),
  base AS (
    SELECT ibge_code, chain_id, store_item_key, COALESCE(p0, f0) AS b0, COALESCE(t0, ft) AS bt
    FROM prev FULL JOIN first_in USING (ibge_code, chain_id, store_item_key)
  ),
  pr AS (
    SELECT b.ibge_code, b.chain_id, b.store_item_key,
           l.p1 / b.b0 AS ratio,
           extract(epoch FROM l.t1 - b.bt) / 86400 AS span
    FROM base b JOIN last_in l USING (ibge_code, chain_id, store_item_key)
    WHERE l.t1 - b.bt >= interval '14 days'
      AND abs(l.p1 / b.b0 - 1) <= 0.5
  ),
  agg AS (
    SELECT ibge_code, count(*)::integer AS n, count(DISTINCT chain_id)::integer AS c,
           count(DISTINCT store_item_key)::integer AS i, round(avg(span)::numeric, 1) AS span,
           round(((exp(avg(ln(ratio))) - 1) * 100)::numeric, 2) AS var
    FROM pr GROUP BY ibge_code
  )
  SELECT mp.ibge_code, mp.ibge_name, mp.status,
         im.variation_pct, im.weight_pct,
         CASE WHEN a.n >= 20 AND a.c >= 3 THEN a.var END,
         COALESCE(a.n, 0), COALESCE(a.c, 0), COALESCE(a.i, 0), a.span,
         CASE
           WHEN im.variation_pct IS NULL THEN 'sem_dado_ibge'
           WHEN a.n IS NULL OR a.n < 20 OR a.c < 3 THEN 'sem_dados_suficientes'
           WHEN a.span < 25 THEN 'janela_parcial'
           ELSE 'ok'
         END
  FROM maps mp
  LEFT JOIN public.ibge_ipca_monthly im ON im.item_code = mp.ibge_code AND im.month = (SELECT d FROM ms)
  LEFT JOIN agg a ON a.ibge_code = mp.ibge_code
  ORDER BY im.weight_pct DESC NULLS LAST, mp.ibge_name;
$$;

GRANT EXECUTE ON FUNCTION public.get_ibge_variation_comparison(date) TO authenticated;

-- 6. Schedule (re-schedulable by name) ---------------------------------------------------------------
SELECT cron.schedule('ibge-ipca-sync-start',  '0 12 11-20 * *', 'select public.ibge_sync_start();');
SELECT cron.schedule('ibge-ipca-sync-finish', '5 12 11-20 * *', 'select public.ibge_sync_finish();');

NOTIFY pgrst, 'reload schema';
