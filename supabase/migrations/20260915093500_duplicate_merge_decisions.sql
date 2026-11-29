-- Migration: duplicate_merge_decisions
-- Stores analyst decisions (merge or dismiss) for duplicate product groups

CREATE TABLE IF NOT EXISTS public.duplicate_merge_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('merged', 'dismissed')),
  canonical_product_id TEXT,
  decided_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confidence INTEGER,
  match_reasons TEXT[],
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dup_merge_group_id ON public.duplicate_merge_decisions(group_id);
CREATE INDEX IF NOT EXISTS idx_dup_merge_decided_by ON public.duplicate_merge_decisions(decided_by);
CREATE INDEX IF NOT EXISTS idx_dup_merge_action ON public.duplicate_merge_decisions(action);
CREATE INDEX IF NOT EXISTS idx_dup_merge_decided_at ON public.duplicate_merge_decisions(decided_at DESC);

ALTER TABLE public.duplicate_merge_decisions ENABLE ROW LEVEL SECURITY;

-- Analysts and admins can read all decisions
DROP POLICY IF EXISTS "analysts_read_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_read_merge_decisions"
ON public.duplicate_merge_decisions
FOR SELECT
TO authenticated
USING (true);

-- Analysts and admins can insert decisions
DROP POLICY IF EXISTS "analysts_insert_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_insert_merge_decisions"
ON public.duplicate_merge_decisions
FOR INSERT
TO authenticated
WITH CHECK (decided_by = auth.uid());

-- Only the decision owner or admin can update
DROP POLICY IF EXISTS "analysts_update_own_merge_decisions" ON public.duplicate_merge_decisions;
CREATE POLICY "analysts_update_own_merge_decisions"
ON public.duplicate_merge_decisions
FOR UPDATE
TO authenticated
USING (decided_by = auth.uid())
WITH CHECK (decided_by = auth.uid());

-- DATA API GRANTS (required from Oct 30 2026)
GRANT SELECT ON public.duplicate_merge_decisions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.duplicate_merge_decisions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.duplicate_merge_decisions TO service_role;
