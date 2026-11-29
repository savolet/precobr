-- Add accept_new_subscribers flag to scan_config
-- Default: false (closed) — admin must explicitly open registration

ALTER TABLE public.scan_config
ADD COLUMN IF NOT EXISTS accept_new_subscribers BOOLEAN NOT NULL DEFAULT false;

-- Ensure the single config row exists with the flag set to false
INSERT INTO public.scan_config (id, accept_new_subscribers)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;
