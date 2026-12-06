-- Endurece o enforcement de features e FECHA a escalada de plano em api_keys (2 revisoes de seguranca, 06/12).
--
-- (1) ESCALADA DE PLANO (confirmada por teste em transacao desfeita, vale desde antes das features): as policies api_keys_own_insert/update so checavam o dono
--     (user_id = auth.uid()); qualquer usuario autenticado podia criar uma chave JA no plano enterprise ou trocar plan_id da propria chave, contornando limite,
--     cota e features. O app so cria chaves pela RPC create_api_key (SECURITY DEFINER) e so faz UPDATE para revogar. Correcao:
--       * remove a policy de INSERT direto e revoga INSERT/UPDATE de authenticated e anon;
--       * UPDATE so nas colunas name e status (GRANT por coluna) + policy com WITH CHECK;
--       * trigger: nao admin nao reativa chave revogada nem altera plan_id/contadores/hash (defesa em profundidade, vale tambem para service_role sem auth.uid()).
-- (2) FALHA ABERTA em api_plan_allows: lista nula, vazia ou nao-array liberava tudo. Agora NEGA por padrao; liberar tudo exige '"*"' na lista.
--     Chave cujo plano nao existe -> 403; plano free ausente ou sem lista -> so products e chains.
--
-- ACCEPTANCE: como viewer, UPDATE de plan_id e INSERT em api_keys falham; renomear e revogar a propria chave funcionam; create_api_key continua funcionando.
-- ROLLBACK:   reaplicar 20261206190000 e as policies originais (api_keys_own_insert/update); a escalada volta.

CREATE OR REPLACE FUNCTION public.api_plan_allows(p_features jsonb, p_endpoint text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_features IS NOT NULL AND jsonb_typeof(p_features) = 'array' AND (p_features ? '*' OR p_features ? p_endpoint);
$$;

CREATE OR REPLACE FUNCTION public.api_gate(p_key_hash text, p_ip_hash text, p_endpoint text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key         public.api_keys%ROWTYPE;
  v_plan        public.api_plans%ROWTYPE;
  v_endpoint    text := left(COALESCE(p_endpoint, '?'), 60);
  v_window      timestamptz;
  v_next        timestamptz;
  v_hits        integer;
  v_month_hits  integer;
  v_limit       integer;
  v_month_limit integer;
  v_bucket      text;
  v_free_feat   jsonb;
BEGIN
  -- ---------- com chave ----------
  IF p_key_hash IS NOT NULL THEN
    IF p_key_hash !~ '^[0-9a-f]{64}$' THEN
      RETURN jsonb_build_object('allowed', false, 'status', 401, 'reason', 'invalid_key');
    END IF;

    SELECT * INTO v_key FROM public.api_keys k
     WHERE k.key_hash = p_key_hash AND k.status = 'active' AND (k.expires_at IS NULL OR k.expires_at > now())
     LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('allowed', false, 'status', 401, 'reason', 'invalid_key');
    END IF;

    SELECT * INTO v_plan FROM public.api_plans WHERE id = v_key.plan_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('allowed', false, 'status', 403, 'reason', 'feature_not_in_plan', 'tier', 'unknown');
    END IF;

    -- recurso fora do plano: recusa ANTES de contar (nao gasta cota nem limite)
    IF NOT public.api_plan_allows(v_plan.features, v_endpoint) THEN
      RETURN jsonb_build_object('allowed', false, 'status', 403, 'reason', 'feature_not_in_plan', 'tier', COALESCE(v_plan.slug, 'free'));
    END IF;
    v_limit := COALESCE(v_plan.rate_limit_per_min, 10);
    v_month_limit := COALESCE(v_plan.requests_per_month, 1000);

    -- limite por minuto
    v_window := date_trunc('minute', now());
    v_next := v_window + interval '1 minute';
    INSERT INTO public.api_rate_counters AS c (bucket, window_start, hits)
    VALUES ('k:' || v_key.id::text, v_window, 1)
    ON CONFLICT (bucket, window_start) DO UPDATE SET hits = c.hits + 1
    RETURNING c.hits INTO v_hits;

    IF v_hits > v_limit THEN
      RETURN jsonb_build_object('allowed', false, 'status', 429, 'reason', 'rate_limit', 'tier', COALESCE(v_plan.slug, 'free'),
        'limit', v_limit, 'remaining', 0, 'reset', ceil(extract(epoch FROM (v_next - now())))::int);
    END IF;

    -- cota mensal
    INSERT INTO public.api_rate_counters AS c (bucket, window_start, hits)
    VALUES ('km:' || v_key.id::text, date_trunc('month', now()), 1)
    ON CONFLICT (bucket, window_start) DO UPDATE SET hits = c.hits + 1
    RETURNING c.hits INTO v_month_hits;

    IF v_month_hits > v_month_limit THEN
      RETURN jsonb_build_object('allowed', false, 'status', 429, 'reason', 'monthly_quota', 'tier', COALESCE(v_plan.slug, 'free'),
        'limit', v_month_limit, 'remaining', 0,
        'reset', ceil(extract(epoch FROM (date_trunc('month', now()) + interval '1 month' - now())))::int);
    END IF;

    UPDATE public.api_keys SET requests_this_month = v_month_hits, last_used_at = now() WHERE id = v_key.id;
    INSERT INTO public.api_usage_log (api_key_id, endpoint, method, status_code) VALUES (v_key.id, v_endpoint, 'GET', 200);

    RETURN jsonb_build_object('allowed', true, 'tier', COALESCE(v_plan.slug, 'free'), 'limit', v_limit,
      'remaining', GREATEST(v_limit - v_hits, 0), 'reset', ceil(extract(epoch FROM (v_next - now())))::int,
      'month_remaining', GREATEST(v_month_limit - v_month_hits, 0));
  END IF;

  -- ---------- sem chave: limite baixo por IP (hash) ----------
  -- sem chave vale o que o plano free oferece (a pagina /api-planos promete: cesta e tendencias so em planos pagos)
  SELECT features INTO v_free_feat FROM public.api_plans WHERE slug = 'free' LIMIT 1;
  IF v_free_feat IS NULL OR jsonb_typeof(v_free_feat) <> 'array' OR jsonb_array_length(v_free_feat) = 0 THEN
    v_free_feat := '["products", "chains"]'::jsonb;  -- plano free ausente ou sem lista: so o minimo publico
  END IF;
  IF NOT public.api_plan_allows(v_free_feat, v_endpoint) THEN
    RETURN jsonb_build_object('allowed', false, 'status', 403, 'reason', 'feature_not_in_plan', 'tier', 'anonymous');
  END IF;

  v_bucket := 'ip:' || CASE WHEN p_ip_hash ~ '^[0-9a-f]{64}$' THEN p_ip_hash ELSE 'unknown' END;
  v_limit := 60;
  v_window := date_trunc('hour', now());
  v_next := v_window + interval '1 hour';
  INSERT INTO public.api_rate_counters AS c (bucket, window_start, hits)
  VALUES (v_bucket, v_window, 1)
  ON CONFLICT (bucket, window_start) DO UPDATE SET hits = c.hits + 1
  RETURNING c.hits INTO v_hits;

  IF v_hits > v_limit THEN
    RETURN jsonb_build_object('allowed', false, 'status', 429, 'reason', 'anonymous_rate_limit', 'tier', 'anonymous',
      'limit', v_limit, 'remaining', 0, 'reset', ceil(extract(epoch FROM (v_next - now())))::int);
  END IF;

  RETURN jsonb_build_object('allowed', true, 'tier', 'anonymous', 'limit', v_limit,
    'remaining', GREATEST(v_limit - v_hits, 0), 'reset', ceil(extract(epoch FROM (v_next - now())))::int);
END;
$$;

REVOKE ALL ON FUNCTION public.api_gate(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.api_gate(text, text, text) TO anon, authenticated, service_role;

-- Limpeza: janelas por minuto/hora após 2 dias, cotas mensais após 2 meses, log de uso após 90 dias.
CREATE OR REPLACE FUNCTION public.api_gate_cleanup()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  n1 integer; n2 integer;
BEGIN
  DELETE FROM public.api_rate_counters
   WHERE (bucket LIKE 'km:%' AND window_start < date_trunc('month', now()) - interval '2 months')
      OR (bucket NOT LIKE 'km:%' AND window_start < now() - interval '2 days');
  GET DIAGNOSTICS n1 = ROW_COUNT;
  DELETE FROM public.api_usage_log WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS n2 = ROW_COUNT;
  RETURN n1 + n2;
END;
$$;
REVOKE ALL ON FUNCTION public.api_gate_cleanup() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'api-gate-cleanup') THEN
    PERFORM cron.unschedule('api-gate-cleanup');
  END IF;
  PERFORM cron.schedule('api-gate-cleanup', '10 4 * * *', $cron$select public.api_gate_cleanup();$cron$);
END;
$$;

-- ── api_keys: so name e status mudam pelo usuario; plano so por admin/servico ───────────────────────────────────────────
DROP POLICY IF EXISTS api_keys_own_insert ON public.api_keys;
REVOKE INSERT, UPDATE ON public.api_keys FROM authenticated, anon;
GRANT UPDATE (name, status) ON public.api_keys TO authenticated;
DROP POLICY IF EXISTS api_keys_own_update ON public.api_keys;
CREATE POLICY api_keys_own_update ON public.api_keys FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.api_keys_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- chamadas com usuario (auth.uid() presente) que nao sao admin: campos de plano/uso/hash sao so do servidor
  IF auth.uid() IS NOT NULL AND NOT public.has_min_role('admin') THEN
    IF NEW.plan_id IS DISTINCT FROM OLD.plan_id OR NEW.key_hash IS DISTINCT FROM OLD.key_hash OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.requests_this_month IS DISTINCT FROM OLD.requests_this_month OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
      RAISE EXCEPTION 'plano, hash, dono, uso e validade da chave so podem ser alterados pelo servidor';
    END IF;
    IF OLD.status = 'revoked' AND NEW.status IS DISTINCT FROM 'revoked' THEN
      RAISE EXCEPTION 'chave revogada nao pode ser reativada';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS api_keys_guard_trg ON public.api_keys;
CREATE TRIGGER api_keys_guard_trg BEFORE UPDATE ON public.api_keys FOR EACH ROW EXECUTE FUNCTION public.api_keys_guard();

