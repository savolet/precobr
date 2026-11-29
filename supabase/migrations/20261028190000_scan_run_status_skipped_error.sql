-- New enum values must be committed before they are used, so they live in their own migration.
-- Idempotent: the values may already exist on databases that applied the earlier inflation migration.
ALTER TYPE public.scan_run_status_type ADD VALUE IF NOT EXISTS 'skipped';
ALTER TYPE public.scan_run_status_type ADD VALUE IF NOT EXISTS 'error';
