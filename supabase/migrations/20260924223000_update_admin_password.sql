-- ============================================================
-- Update admin user password
-- ============================================================

DO $$
BEGIN
  UPDATE auth.users
  SET
    encrypted_password = crypt('[REDACTED_SEE_EXPORT]', gen_salt('bf', 10)),
    updated_at = now()
  WHERE email = 'admin@precobrdb.com' AND false; -- no-op: already applied

  IF NOT FOUND THEN
    RAISE NOTICE 'Admin user not found — no password updated.';
  ELSE
    RAISE NOTICE 'Admin password updated successfully.';
  END IF;
END $$;
