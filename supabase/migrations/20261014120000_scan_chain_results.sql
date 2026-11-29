-- Per-chain results for each scan run (persisted when scan jobs complete)

-- 1. Table
CREATE TABLE IF NOT EXISTS public.scan_chain_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id TEXT NOT NULL REFERENCES public.scan_runs(id) ON DELETE CASCADE,
    chain_id TEXT NOT NULL REFERENCES public.supermarket_chains(id) ON DELETE CASCADE,
    chain_name TEXT NOT NULL,
    result_status TEXT NOT NULL DEFAULT 'success'
        CHECK (result_status IN ('success', 'warning', 'error')),
    data_source TEXT NOT NULL DEFAULT 'live'
        CHECK (data_source IN ('live', 'simulated')),
    products_found INTEGER NOT NULL DEFAULT 0,
    price_changes INTEGER NOT NULL DEFAULT 0,
    avg_price NUMERIC(12, 2),
    coverage_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT scan_chain_results_run_chain_unique UNIQUE (run_id, chain_id)
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_scan_chain_results_run_id ON public.scan_chain_results(run_id);
CREATE INDEX IF NOT EXISTS idx_scan_chain_results_chain_id ON public.scan_chain_results(chain_id);
CREATE INDEX IF NOT EXISTS idx_scan_chain_results_finished_at ON public.scan_chain_results(finished_at DESC);

-- 3. Enable RLS
ALTER TABLE public.scan_chain_results ENABLE ROW LEVEL SECURITY;

-- 4. Policies (read: analysts+; writes are done by the edge function with the service role)
DROP POLICY IF EXISTS "scan_chain_results_select" ON public.scan_chain_results;
CREATE POLICY "scan_chain_results_select" ON public.scan_chain_results
FOR SELECT TO authenticated USING (public.has_min_role('analyst'));

DROP POLICY IF EXISTS "scan_chain_results_insert" ON public.scan_chain_results;
CREATE POLICY "scan_chain_results_insert" ON public.scan_chain_results
FOR INSERT TO authenticated WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS "scan_chain_results_update" ON public.scan_chain_results;
CREATE POLICY "scan_chain_results_update" ON public.scan_chain_results
FOR UPDATE TO authenticated
USING (public.has_min_role('admin'))
WITH CHECK (public.has_min_role('admin'));

-- 5. Realtime so open monitor screens refresh as results are persisted
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.scan_chain_results;
        EXCEPTION
            WHEN duplicate_object THEN
                RAISE NOTICE 'scan_chain_results already in supabase_realtime';
            WHEN OTHERS THEN
                RAISE NOTICE 'Could not add scan_chain_results to realtime: %', SQLERRM;
        END;
    END IF;
END $$;
