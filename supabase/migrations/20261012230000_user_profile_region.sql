-- Add region column to user_profiles for multi-tenant role/region isolation
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS region TEXT DEFAULT NULL;

-- Index for fast role+region lookups
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_region ON public.user_profiles(region);
