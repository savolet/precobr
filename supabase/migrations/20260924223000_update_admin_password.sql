-- NOTA DE SEGURANÇA (2026-12-02): as senhas literais que existiam neste arquivo foram removidas do repositório público.
-- Em um ambiente novo as contas recebem senha ALEATÓRIA (defina a senha pelo painel do Supabase). Produção não é afetada:
-- esta migração já foi aplicada e o histórico do git ainda contém o texto antigo, por isso as senhas foram rotacionadas.
-- ============================================================
-- Update admin user password
-- ============================================================

DO $$
BEGIN
  UPDATE auth.users
  SET
    encrypted_password = crypt(encode(gen_random_bytes(18), 'hex'), gen_salt('bf', 10)),
    updated_at = now()
  WHERE email = 'admin@precobrdb.com' AND false; -- no-op: already applied

  IF NOT FOUND THEN
    RAISE NOTICE 'Admin user not found — no password updated.';
  ELSE
    RAISE NOTICE 'Admin password updated successfully.';
  END IF;
END $$;
