-- Security: scan_runs was writable by anyone holding the public anon key.
--   * policy public_write_scan_runs (FOR ALL TO public USING true WITH CHECK true) let any visitor insert/update/delete.
--   * anon also held INSERT/UPDATE/DELETE grants.
-- After this migration: anon can only SELECT (policy public_read_scan_runs, unchanged); writes need an authenticated
-- session that passes admin_scan_write_scan_runs (has_min_role('admin'); the cron scanner service user is an admin).
--
-- ACCEPTANCE
--   SELECT policyname FROM pg_policies WHERE tablename='scan_runs';                -> no public_write_scan_runs
--   SELECT privilege_type FROM information_schema.role_table_grants
--     WHERE table_name='scan_runs' AND grantee='anon';                              -> SELECT only
-- ROLLBACK
--   CREATE POLICY "public_write_scan_runs" ON public.scan_runs FOR ALL TO public USING (true) WITH CHECK (true);
--   GRANT INSERT, UPDATE, DELETE ON public.scan_runs TO anon;

DROP POLICY IF EXISTS "public_write_scan_runs" ON public.scan_runs;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.scan_runs FROM anon;
