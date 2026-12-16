-- products.scan_count dos itens cat-% era 0 ("0 varreduras" na ficha do produto). O contador legado vem de incremento da varredura
-- antiga e não é derivável do histórico (verificado em 16/12: 42 constante vs 45 dias/63-83 leituras no histórico). Para cat-% passa a
-- guardar os DIAS DISTINTOS com preço coletado (chain_price_history); a ficha mostra "Dias com preço coletado" para esses itens.
-- Estende refresh_catalog_product_aggregates(). ROLLBACK: update products set scan_count = 0 where id like 'cat-%'.
CREATE OR REPLACE FUNCTION public.refresh_catalog_scan_days()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '5min'
AS $$
DECLARE v_n int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'apenas admin pode recalcular';
  END IF;
  WITH d AS (
    SELECT product_id, count(DISTINCT (scanned_at AT TIME ZONE 'UTC')::date)::int AS days
      FROM public.chain_price_history WHERE product_id LIKE 'cat-%' AND price > 0 GROUP BY product_id
  )
  UPDATE public.products p SET scan_count = d.days
    FROM d WHERE p.id = d.product_id AND p.scan_count IS DISTINCT FROM d.days;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('refreshed', true, 'products_changed', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_catalog_scan_days() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_catalog_scan_days() TO authenticated;

SELECT cron.unschedule('catalog-scan-days') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-scan-days');
SELECT cron.schedule('catalog-scan-days', '52 17 * * *', $c$
  with r as (select public.refresh_catalog_scan_days() as res)
  insert into public.cron_job_log (job, result) select 'catalog_scan_days', res from r;
$c$);
