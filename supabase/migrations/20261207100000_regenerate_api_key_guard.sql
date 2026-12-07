-- regenerate_api_key: so chave ATIVA e nao expirada, e a validade e herdada (3a revisao do bloco api_keys, 07/12).
--
-- Achado (confirmado por teste em transacao desfeita como viewer): a funcao (SECURITY DEFINER) aceitava qualquer chave do dono, inclusive REVOGADA
-- (ex.: revogada pelo admin por abuso) ou EXPIRADA, e criava uma chave nova ATIVA sem copiar expires_at. Resultado: revogacao e expiracao eram
-- contornaveis por quem tivesse a chave antiga, e toda regeneracao tornava a chave eterna. O trigger api_keys_guard (20261206200000) nao cobre INSERT.
-- Correcao: exige status 'active' e (expires_at nulo ou futuro) na chave antiga e copia expires_at para a nova. O restante e igual a funcao anterior.
--
-- ACCEPTANCE: como dono, regenerar chave revogada ou expirada -> erro; regenerar chave ativa com validade -> nova chave com a MESMA validade.
-- ROLLBACK:   reaplicar a definicao anterior (20261018120000_backend_tables_api_exports_backups.sql), que reabre a brecha.

CREATE OR REPLACE FUNCTION public.regenerate_api_key(p_key_id uuid)
RETURNS TABLE(id uuid, plain_key text, key_prefix text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_old public.api_keys%ROWTYPE;
  v_raw TEXT;
  v_plain TEXT;
  v_prefix TEXT;
  v_new_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_old FROM public.api_keys k
  WHERE k.id = p_key_id AND k.user_id = auth.uid()
  LIMIT 1;

  IF v_old.id IS NULL THEN
    RAISE EXCEPTION 'API key not found';
  END IF;
  IF v_old.status <> 'active' THEN
    RAISE EXCEPTION 'Only an active key can be regenerated';
  END IF;
  IF v_old.expires_at IS NOT NULL AND v_old.expires_at <= now() THEN
    RAISE EXCEPTION 'An expired key cannot be regenerated';
  END IF;

  UPDATE public.api_keys SET status = 'revoked' WHERE api_keys.id = v_old.id;

  v_raw := replace(gen_random_uuid()::TEXT, '-', '') || replace(gen_random_uuid()::TEXT, '-', '');
  v_plain := 'pbr_live_sk_' || v_raw;
  v_prefix := left(v_plain, 16);

  INSERT INTO public.api_keys (user_id, plan_id, name, key_hash, key_prefix, status, expires_at)
  VALUES (
    v_old.user_id,
    v_old.plan_id,
    v_old.name,
    encode(digest(v_plain, 'sha256'), 'hex'),
    v_prefix,
    'active',
    v_old.expires_at
  )
  RETURNING api_keys.id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, v_plain, v_prefix;
END;
$function$;

REVOKE ALL ON FUNCTION public.regenerate_api_key(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_api_key(uuid) TO authenticated;
