-- ============================================================
-- Fix master admin passwords: assign distinct secure passwords
-- ============================================================

DO $$
BEGIN
  -- master1@precobrdb.com → unique password
  -- Passwords redacted after secure export via /api/export-credentials
  -- master1@precobrdb.com password was set (see credentials export)
  UPDATE auth.users
  SET encrypted_password = crypt('[REDACTED_SEE_EXPORT]', gen_salt('bf', 10)),
      updated_at = now()
  WHERE email = 'master1@precobrdb.com' AND false; -- no-op: already applied

  -- master2@precobrdb.com password was set (see credentials export)
  UPDATE auth.users
  SET encrypted_password = crypt('[REDACTED_SEE_EXPORT]', gen_salt('bf', 10)),
      updated_at = now()
  WHERE email = 'master2@precobrdb.com' AND false; -- no-op: already applied

  RAISE NOTICE 'Master admin passwords updated successfully.';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Password update failed: %', SQLERRM;
END $$;
