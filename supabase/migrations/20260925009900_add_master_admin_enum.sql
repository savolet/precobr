-- Add master_admin value to app_role enum
-- Must be in a separate migration (committed before use)
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'master_admin';
