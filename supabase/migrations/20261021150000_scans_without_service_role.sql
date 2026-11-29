-- Scans now run with the logged-in admin's JWT (no service-role key anywhere).
-- Make sure every table a scan touches is writable by admin / master_admin through RLS.

-- 1. Core scan tables: admin+ may write (idempotent; keeps any existing permissive policies)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'chain_prices',
    'products',
    'scan_runs',
    'inflation_metrics',
    'supermarket_chains',
    'scan_chain_results',
    'cesta_basica_chain_prices',
    'threshold_alerts'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'admin_scan_write_' || t, t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.has_min_role(%L)) WITH CHECK (public.has_min_role(%L))',
        'admin_scan_write_' || t, t, 'admin', 'admin'
      );
    END IF;
  END LOOP;
END $$;

-- 2. Config tables read by the scan
GRANT SELECT ON public.scan_config TO authenticated;
GRANT SELECT ON public.price_thresholds TO authenticated;
GRANT SELECT ON public.chain_store_configs TO authenticated;

DROP POLICY IF EXISTS "chain_store_configs_scan_read" ON public.chain_store_configs;
CREATE POLICY "chain_store_configs_scan_read" ON public.chain_store_configs
FOR SELECT TO authenticated USING (public.has_min_role('admin'));

-- 3. Derived-data refresh runs as SECURITY DEFINER; allow admin sessions to call it
GRANT EXECUTE ON FUNCTION public.refresh_scan_derived_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_stale_scan_runs() TO authenticated;
