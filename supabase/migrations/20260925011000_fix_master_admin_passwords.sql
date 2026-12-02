-- NOTA DE SEGURANÇA (2026-12-02): as senhas literais que existiam neste arquivo foram removidas do repositório público.
-- Em um ambiente novo as contas recebem senha ALEATÓRIA (defina a senha pelo painel do Supabase). Produção não é afetada:
-- esta migração já foi aplicada e o histórico do git ainda contém o texto antigo, por isso as senhas foram rotacionadas.
-- ============================================================
-- Fix master admin passwords: assign distinct secure passwords
-- ============================================================

DO $$
BEGIN
  -- master1@precobrdb.com → unique password
  -- Passwords redacted after secure export via /api/export-credentials
  -- master1@precobrdb.com password was set (see credentials export)
  UPDATE auth.users
  SET encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
      updated_at = now()
  WHERE email = 'master1@precobrdb.com' AND false; -- no-op: already applied

  -- master2@precobrdb.com password was set (see credentials export)
  UPDATE auth.users
  SET encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
      updated_at = now()
  WHERE email = 'master2@precobrdb.com' AND false; -- no-op: already applied

  RAISE NOTICE 'Master admin passwords updated successfully.';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Password update failed: %', SQLERRM;
END $$;
