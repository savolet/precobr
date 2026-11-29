-- Optimization: Add indexes for dashboard query performance
-- Timestamp: 20260905220000

-- Index for chain_prices scanned_at (used heavily in fetchDashboardKPIs time-window queries)
CREATE INDEX IF NOT EXISTS idx_chain_prices_scanned_at
  ON public.chain_prices (scanned_at DESC);

-- Composite index for chain_prices product_id + scanned_at (used in window aggregations)
CREATE INDEX IF NOT EXISTS idx_chain_prices_product_scanned
  ON public.chain_prices (product_id, scanned_at DESC);

-- Index for products product_status filter (used in fetchDashboardKPIs)
CREATE INDEX IF NOT EXISTS idx_products_status
  ON public.products (product_status);

-- Index for products discovered_at (used for newProductsThisWeek count)
CREATE INDEX IF NOT EXISTS idx_products_discovered_at
  ON public.products (discovered_at DESC);

-- Index for inflation_metrics week_date (used for delta computation)
CREATE INDEX IF NOT EXISTS idx_inflation_metrics_week_date
  ON public.inflation_metrics (week_date DESC);

-- Index for threshold_alerts dismissed flag (used in fetchUndismissedAlertCount)
CREATE INDEX IF NOT EXISTS idx_threshold_alerts_dismissed
  ON public.threshold_alerts (dismissed)
  WHERE dismissed = false;

-- Index for threshold_alerts triggered_at (used in fetchThresholdAlerts ordering)
CREATE INDEX IF NOT EXISTS idx_threshold_alerts_triggered_at
  ON public.threshold_alerts (triggered_at DESC);

-- Index for audit_logs created_at (used in trilha-auditoria queries)
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);

-- Index for user_profiles role + is_active (used in notifyAdminsOfThresholdBreach)
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_active
  ON public.user_profiles (role, is_active);
