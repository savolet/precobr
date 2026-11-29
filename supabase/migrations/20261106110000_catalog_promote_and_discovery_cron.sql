-- ACCEPTANCE:
--   SELECT count(*) FROM cron.job WHERE jobname LIKE 'catalog-discovery-chunk-%';  -> 16
--   SELECT public.catalog_promote(4);  -> number of active items (0 until discovery has run)

-- PART 1 - promotion function (never deletes; run from the SQL editor)
CREATE OR REPLACE FUNCTION public.catalog_promote(p_min_chains int DEFAULT 4)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $function$
BEGIN
  UPDATE catalog_items ci
     SET source_chain_count = coalesce(
       (SELECT count(*) FROM catalog_item_listings l WHERE l.catalog_item_id = ci.id), 0);

  UPDATE catalog_items
     SET active = (source_chain_count >= p_min_chains
                   AND category_group IS NOT NULL
                   AND gs1_valid(ean));

  RETURN (SELECT count(*) FROM catalog_items WHERE active);
END;
$function$;

REVOKE ALL ON FUNCTION public.catalog_promote(int) FROM PUBLIC, anon, authenticated;

-- PART 2 - 16 pg_cron jobs (Mon/Wed/Fri, UTC, starting 07:00)
DO $do$
DECLARE
  n int;
  v_name text;
BEGIN
  FOR n IN 0..15 LOOP
    v_name := 'catalog-discovery-chunk-' || n;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = v_name) THEN
      PERFORM cron.unschedule(v_name);
    END IF;
  END LOOP;

  FOR n IN 0..15 LOOP
    v_name := 'catalog-discovery-chunk-' || n;
    PERFORM cron.schedule(
      v_name,
      ((n % 4) * 15)::text || ' ' || (7 + (n / 4))::text || ' * * 1,3,5',
      'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/catalog-discovery'', '
        || 'headers := public.scan_cron_headers(), '
        || 'body := ''{"source":"cron","chunk":' || n::text || '}''::jsonb);'
    );
  END LOOP;
END
$do$;
