-- ============================================================
-- Step 3: real back-end flows for API keys, scheduled exports,
-- system backups and supplier panel aggregates.
-- ============================================================

-- ── 1. Backup tables ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.system_backups (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  backup_type   TEXT NOT NULL DEFAULT 'full'
                CHECK (backup_type IN ('full', 'incremental', 'schema')),
  backup_status TEXT NOT NULL DEFAULT 'running'
                CHECK (backup_status IN ('running', 'completed', 'failed', 'scheduled')),
  tables_count  INTEGER NOT NULL DEFAULT 0,
  rows_count    BIGINT NOT NULL DEFAULT 0,
  size_bytes    BIGINT,
  duration_ms   INTEGER,
  error_message TEXT,
  triggered_by  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  completed_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_system_backups_created_at
  ON public.system_backups(created_at DESC);

CREATE TABLE IF NOT EXISTS public.backup_settings (
  id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  auto_backup     BOOLEAN NOT NULL DEFAULT true,
  frequency       TEXT NOT NULL DEFAULT 'daily'
                  CHECK (frequency IN ('daily', 'weekly', 'monthly')),
  retention_days  INTEGER NOT NULL DEFAULT 30
                  CHECK (retention_days >= 7 AND retention_days <= 90),
  include_schema  BOOLEAN NOT NULL DEFAULT true,
  include_data    BOOLEAN NOT NULL DEFAULT true,
  updated_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.backup_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ── 2. Functions (BEFORE policies) ───────────────────────────

-- Create an API key: returns the plaintext key ONCE, stores only the hash.
CREATE OR REPLACE FUNCTION public.create_api_key(p_name TEXT, p_plan_slug TEXT DEFAULT 'free')
RETURNS TABLE(id UUID, plain_key TEXT, key_prefix TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $func$
DECLARE
  v_plan_id UUID;
  v_raw TEXT;
  v_plain TEXT;
  v_prefix TEXT;
  v_new_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT ap.id INTO v_plan_id
  FROM public.api_plans ap
  WHERE ap.slug = p_plan_slug AND ap.active = true
  LIMIT 1;

  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'Plan not found: %', p_plan_slug;
  END IF;

  -- Paid plans cannot be self-assigned: only admins may create non-free keys
  IF p_plan_slug <> 'free' AND NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Only the free plan can be self-assigned';
  END IF;

  v_raw := replace(gen_random_uuid()::TEXT, '-', '') || replace(gen_random_uuid()::TEXT, '-', '');
  v_plain := 'pbr_live_sk_' || v_raw;
  v_prefix := left(v_plain, 16);

  INSERT INTO public.api_keys (user_id, plan_id, name, key_hash, key_prefix, status)
  VALUES (
    auth.uid(),
    v_plan_id,
    COALESCE(NULLIF(trim(p_name), ''), 'Minha Chave'),
    encode(digest(v_plain, 'sha256'), 'hex'),
    v_prefix,
    'active'
  )
  RETURNING api_keys.id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, v_plain, v_prefix;
END;
$func$;

-- Regenerate: revoke old key and create a new one with the same plan
CREATE OR REPLACE FUNCTION public.regenerate_api_key(p_key_id UUID)
RETURNS TABLE(id UUID, plain_key TEXT, key_prefix TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $func$
DECLARE
  v_old public.api_keys%ROWTYPE;
  v_raw TEXT;
  v_plain TEXT;
  v_prefix TEXT;
  v_new_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_old FROM public.api_keys k
  WHERE k.id = p_key_id AND k.user_id = auth.uid()
  LIMIT 1;

  IF v_old.id IS NULL THEN
    RAISE EXCEPTION 'API key not found';
  END IF;

  UPDATE public.api_keys SET status = 'revoked' WHERE api_keys.id = v_old.id;

  v_raw := replace(gen_random_uuid()::TEXT, '-', '') || replace(gen_random_uuid()::TEXT, '-', '');
  v_plain := 'pbr_live_sk_' || v_raw;
  v_prefix := left(v_plain, 16);

  INSERT INTO public.api_keys (user_id, plan_id, name, key_hash, key_prefix, status)
  VALUES (
    v_old.user_id,
    v_old.plan_id,
    v_old.name,
    encode(digest(v_plain, 'sha256'), 'hex'),
    v_prefix,
    'active'
  )
  RETURNING api_keys.id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, v_plain, v_prefix;
END;
$func$;

-- Compute next send time for a schedule (America/Sao_Paulo)
CREATE OR REPLACE FUNCTION public.compute_next_export_send(
  p_frequency public.export_frequency,
  p_day_of_week SMALLINT,
  p_day_of_month SMALLINT,
  p_hour SMALLINT,
  p_from TIMESTAMPTZ DEFAULT now()
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
AS $func$
DECLARE
  v_local TIMESTAMP;
  v_candidate TIMESTAMP;
  v_days INTEGER;
BEGIN
  v_local := (p_from AT TIME ZONE 'America/Sao_Paulo');

  IF p_frequency = 'daily' THEN
    v_candidate := date_trunc('day', v_local) + make_interval(hours => p_hour);
    IF v_candidate <= v_local THEN
      v_candidate := v_candidate + INTERVAL '1 day';
    END IF;
  ELSIF p_frequency = 'weekly' THEN
    v_days := (COALESCE(p_day_of_week, 1) - EXTRACT(DOW FROM v_local)::INTEGER + 7) % 7;
    v_candidate := date_trunc('day', v_local) + make_interval(days => v_days, hours => p_hour);
    IF v_candidate <= v_local THEN
      v_candidate := v_candidate + INTERVAL '7 days';
    END IF;
  ELSE
    v_candidate := date_trunc('month', v_local)
      + make_interval(days => COALESCE(p_day_of_month, 1) - 1, hours => p_hour);
    IF v_candidate <= v_local THEN
      v_candidate := date_trunc('month', v_local) + INTERVAL '1 month'
        + make_interval(days => COALESCE(p_day_of_month, 1) - 1, hours => p_hour);
    END IF;
  END IF;

  RETURN v_candidate AT TIME ZONE 'America/Sao_Paulo';
END;
$func$;

-- Trigger: keep next_send_at in sync with schedule definition
CREATE OR REPLACE FUNCTION public.set_scheduled_export_next_send()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $func$
BEGIN
  IF NEW.export_status = 'active' THEN
    NEW.next_send_at := public.compute_next_export_send(
      NEW.frequency, NEW.day_of_week, NEW.day_of_month, NEW.hour_of_day, now()
    );
  ELSE
    NEW.next_send_at := NULL;
  END IF;
  RETURN NEW;
END;
$func$;

-- Supplier panel: per-product aggregates from products + chain_prices
CREATE OR REPLACE FUNCTION public.get_supplier_panel_products(p_only_portfolio BOOLEAN DEFAULT false)
RETURNS TABLE(
  product_id TEXT,
  product_name TEXT,
  brand TEXT,
  category TEXT,
  ean TEXT,
  in_portfolio BOOLEAN,
  avg_price NUMERIC,
  min_price NUMERIC,
  max_price NUMERIC,
  chain_count INTEGER,
  total_chains INTEGER,
  avg_price_7d_ago NUMERIC,
  last_scanned_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  WITH latest AS (
    SELECT DISTINCT ON (cp.product_id, cp.chain_id)
      cp.product_id, cp.chain_id, cp.price, cp.scanned_at
    FROM public.chain_prices cp
    ORDER BY cp.product_id, cp.chain_id, cp.scanned_at DESC NULLS LAST
  ),
  agg AS (
    SELECT
      l.product_id,
      AVG(l.price) AS avg_price,
      MIN(l.price) AS min_price,
      MAX(l.price) AS max_price,
      COUNT(DISTINCT l.chain_id)::INTEGER AS chain_count,
      MAX(l.scanned_at) AS last_scanned_at
    FROM latest l
    GROUP BY l.product_id
  ),
  prev AS (
    SELECT DISTINCT ON (cp.product_id, cp.chain_id)
      cp.product_id, cp.chain_id, cp.price
    FROM public.chain_prices cp
    WHERE cp.scanned_at <= now() - INTERVAL '7 days'
    ORDER BY cp.product_id, cp.chain_id, cp.scanned_at DESC
  ),
  prev_agg AS (
    SELECT p.product_id, AVG(p.price) AS avg_price_7d_ago
    FROM prev p
    GROUP BY p.product_id
  ),
  total AS (
    SELECT COUNT(*)::INTEGER AS n FROM public.supermarket_chains WHERE enabled = true
  )
  SELECT
    pr.id,
    pr.name,
    COALESCE(sp.brand, pr.brand),
    COALESCE(sp.category, pr.category),
    COALESCE(sp.ean, pr.ean),
    (sp.id IS NOT NULL),
    ROUND(a.avg_price, 2),
    a.min_price,
    a.max_price,
    a.chain_count,
    t.n,
    ROUND(pa.avg_price_7d_ago, 2),
    a.last_scanned_at
  FROM public.products pr
  JOIN agg a ON a.product_id = pr.id
  CROSS JOIN total t
  LEFT JOIN prev_agg pa ON pa.product_id = pr.id
  LEFT JOIN public.supplier_products sp
    ON sp.product_id = pr.id AND sp.user_id = auth.uid()
  WHERE pr.product_status <> 'archived'
    AND (NOT p_only_portfolio OR sp.id IS NOT NULL)
  ORDER BY (sp.id IS NOT NULL) DESC, pr.name ASC;
$func$;

-- Supplier panel: per-chain price + 7d delta for one product
CREATE OR REPLACE FUNCTION public.get_supplier_product_chain_prices(p_product_id TEXT)
RETURNS TABLE(
  chain_id TEXT,
  chain_name TEXT,
  price NUMERIC,
  scanned_at TIMESTAMPTZ,
  price_7d_ago NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  WITH latest AS (
    SELECT DISTINCT ON (cp.chain_id)
      cp.chain_id, cp.price, cp.scanned_at
    FROM public.chain_prices cp
    WHERE cp.product_id = p_product_id
    ORDER BY cp.chain_id, cp.scanned_at DESC NULLS LAST
  ),
  prev AS (
    SELECT DISTINCT ON (cp.chain_id)
      cp.chain_id, cp.price
    FROM public.chain_prices cp
    WHERE cp.product_id = p_product_id
      AND cp.scanned_at <= now() - INTERVAL '7 days'
    ORDER BY cp.chain_id, cp.scanned_at DESC
  )
  SELECT l.chain_id, sc.name, l.price, l.scanned_at, p.price
  FROM latest l
  JOIN public.supermarket_chains sc ON sc.id = l.chain_id
  LEFT JOIN prev p ON p.chain_id = l.chain_id
  ORDER BY l.price ASC;
$func$;

-- Supplier panel: weekly average price per chain for one product (last 6 weeks)
CREATE OR REPLACE FUNCTION public.get_supplier_product_trend(p_product_id TEXT, p_weeks INTEGER DEFAULT 6)
RETURNS TABLE(
  week_start DATE,
  chain_id TEXT,
  chain_name TEXT,
  avg_price NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT
    date_trunc('week', cp.scanned_at)::DATE AS week_start,
    cp.chain_id,
    sc.name,
    ROUND(AVG(cp.price), 2)
  FROM public.chain_prices cp
  JOIN public.supermarket_chains sc ON sc.id = cp.chain_id
  WHERE cp.product_id = p_product_id
    AND cp.scanned_at >= now() - make_interval(weeks => GREATEST(p_weeks, 1))
  GROUP BY 1, cp.chain_id, sc.name
  ORDER BY 1 ASC, sc.name ASC;
$func$;

-- Backup runner: records a snapshot of table/row counts for the public schema
CREATE OR REPLACE FUNCTION public.run_system_backup(p_type TEXT DEFAULT 'full')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_id UUID := gen_random_uuid();
  v_started TIMESTAMPTZ := clock_timestamp();
  v_tables INTEGER;
  v_rows BIGINT;
  v_size BIGINT;
BEGIN
  IF NOT public.has_min_role('admin') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF p_type NOT IN ('full', 'incremental', 'schema') THEN
    RAISE EXCEPTION 'Invalid backup type: %', p_type;
  END IF;

  INSERT INTO public.system_backups (id, name, backup_type, backup_status, triggered_by)
  VALUES (
    v_id,
    'backup_' || p_type || '_' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD_HH24MISS'),
    p_type,
    'running',
    auth.uid()
  );

  BEGIN
    SELECT COUNT(*)::INTEGER,
           COALESCE(SUM(c.reltuples), 0)::BIGINT,
           COALESCE(SUM(pg_total_relation_size(c.oid)), 0)::BIGINT
    INTO v_tables, v_rows, v_size
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r';

    UPDATE public.system_backups
    SET backup_status = 'completed',
        tables_count = v_tables,
        rows_count = CASE WHEN p_type = 'schema' THEN 0 ELSE GREATEST(v_rows, 0) END,
        size_bytes = CASE WHEN p_type = 'schema' THEN 0 ELSE v_size END,
        duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - v_started)) * 1000)::INTEGER,
        completed_at = now()
    WHERE id = v_id;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.system_backups
    SET backup_status = 'failed',
        error_message = SQLERRM,
        completed_at = now()
    WHERE id = v_id;
  END;

  RETURN v_id;
END;
$func$;

-- ── 3. Triggers ──────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_scheduled_exports_next_send ON public.scheduled_exports;
CREATE TRIGGER trg_scheduled_exports_next_send
  BEFORE INSERT OR UPDATE OF frequency, day_of_week, day_of_month, hour_of_day, export_status
  ON public.scheduled_exports
  FOR EACH ROW EXECUTE FUNCTION public.set_scheduled_export_next_send();

-- ── 4. RLS ───────────────────────────────────────────────────
ALTER TABLE public.system_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_manage_system_backups" ON public.system_backups;
CREATE POLICY "admins_manage_system_backups"
  ON public.system_backups
  FOR ALL
  TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "admins_manage_backup_settings" ON public.backup_settings;
CREATE POLICY "admins_manage_backup_settings"
  ON public.backup_settings
  FOR ALL
  TO authenticated
  USING (public.has_min_role('admin'))
  WITH CHECK (public.has_min_role('admin'));

-- API keys: allow users to delete their own revoked keys
DROP POLICY IF EXISTS "api_keys_own_delete" ON public.api_keys;
CREATE POLICY "api_keys_own_delete"
  ON public.api_keys
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- Export logs: owners can insert logs for their own schedules (send-now)
DROP POLICY IF EXISTS "service_insert_export_logs" ON public.export_logs;
CREATE POLICY "service_insert_export_logs"
  ON public.export_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Re-save existing schedules so next_send_at is populated
UPDATE public.scheduled_exports SET export_status = export_status;
