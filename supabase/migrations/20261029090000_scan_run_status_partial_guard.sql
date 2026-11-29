-- Third scan fix, step 1/2: enum guard (own file, committed BEFORE the migration that uses the values).
-- 'partial' already exists since the initial schema (running, completed, partial, failed);
-- 'skipped' and 'error' were added by 20261028190000. ADD VALUE IF NOT EXISTS keeps this idempotent
-- and guarantees the values exist before 20261029100000 (ALTER TYPE ... ADD VALUE cannot share a
-- transaction with the statements that use the new value).
ALTER TYPE public.scan_run_status_type ADD VALUE IF NOT EXISTS 'partial';
ALTER TYPE public.scan_run_status_type ADD VALUE IF NOT EXISTS 'skipped';
ALTER TYPE public.scan_run_status_type ADD VALUE IF NOT EXISTS 'error';
