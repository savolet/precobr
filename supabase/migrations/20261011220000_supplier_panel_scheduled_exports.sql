-- ============================================================
-- v2.1 Painel para Fornecedores + v2.2 Exportação Agendada
-- ============================================================

-- ── 0. Drop dependent objects first (safe re-run) ────────────
DROP TABLE IF EXISTS public.export_logs CASCADE;
DROP TABLE IF EXISTS public.scheduled_exports CASCADE;
DROP TABLE IF EXISTS public.supplier_products CASCADE;

DROP TYPE IF EXISTS public.export_log_status CASCADE;
DROP TYPE IF EXISTS public.export_status CASCADE;
DROP TYPE IF EXISTS public.export_frequency CASCADE;
DROP TYPE IF EXISTS public.export_format CASCADE;

-- ── 1. Supplier products table ────────────────────────────────
CREATE TABLE public.supplier_products (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  product_id    TEXT NOT NULL,
  brand         TEXT,
  category      TEXT,
  ean           TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_supplier_products_user_id
  ON public.supplier_products(user_id);

CREATE INDEX idx_supplier_products_product_id
  ON public.supplier_products(product_id);

-- ── 2. Scheduled exports table ────────────────────────────────
CREATE TYPE public.export_format AS ENUM ('csv', 'pdf');
CREATE TYPE public.export_frequency AS ENUM ('daily', 'weekly', 'monthly');
CREATE TYPE public.export_status AS ENUM ('active', 'paused', 'error');

CREATE TABLE public.scheduled_exports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  report_type    TEXT NOT NULL,
  format         public.export_format NOT NULL DEFAULT 'pdf',
  frequency      public.export_frequency NOT NULL DEFAULT 'weekly',
  day_of_week    SMALLINT CHECK (day_of_week BETWEEN 0 AND 6),
  day_of_month   SMALLINT CHECK (day_of_month BETWEEN 1 AND 28),
  hour_of_day    SMALLINT NOT NULL DEFAULT 8 CHECK (hour_of_day BETWEEN 0 AND 23),
  recipients     TEXT[] NOT NULL DEFAULT '{}',
  export_status  public.export_status NOT NULL DEFAULT 'active',
  last_sent_at   TIMESTAMPTZ,
  next_send_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_scheduled_exports_user_id
  ON public.scheduled_exports(user_id);

CREATE INDEX idx_scheduled_exports_status
  ON public.scheduled_exports(export_status);

CREATE INDEX idx_scheduled_exports_next_send
  ON public.scheduled_exports(next_send_at)
  WHERE export_status = 'active';

-- ── 3. Export logs table ──────────────────────────────────────
CREATE TYPE public.export_log_status AS ENUM ('success', 'failed');

CREATE TABLE public.export_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id      UUID REFERENCES public.scheduled_exports(id) ON DELETE CASCADE,
  user_id          UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  sent_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  format           public.export_format NOT NULL,
  recipients_count SMALLINT NOT NULL DEFAULT 0,
  log_status       public.export_log_status NOT NULL DEFAULT 'success',
  error_message    TEXT,
  file_size_bytes  BIGINT
);

CREATE INDEX idx_export_logs_schedule_id
  ON public.export_logs(schedule_id);

CREATE INDEX idx_export_logs_user_id
  ON public.export_logs(user_id);

CREATE INDEX idx_export_logs_sent_at
  ON public.export_logs(sent_at DESC);

-- ── 4. Updated_at trigger function ───────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at_supplier()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_supplier_products_updated_at ON public.supplier_products;
CREATE TRIGGER trg_supplier_products_updated_at
  BEFORE UPDATE ON public.supplier_products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_supplier();

DROP TRIGGER IF EXISTS trg_scheduled_exports_updated_at ON public.scheduled_exports;
CREATE TRIGGER trg_scheduled_exports_updated_at
  BEFORE UPDATE ON public.scheduled_exports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_supplier();

-- ── 5. Enable RLS ─────────────────────────────────────────────
ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_logs ENABLE ROW LEVEL SECURITY;

-- ── 6. RLS Policies ───────────────────────────────────────────
CREATE POLICY "users_manage_own_supplier_products"
  ON public.supplier_products
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users_manage_own_scheduled_exports"
  ON public.scheduled_exports
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users_view_own_export_logs"
  ON public.export_logs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "service_insert_export_logs"
  ON public.export_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());
