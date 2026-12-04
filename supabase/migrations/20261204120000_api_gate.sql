-- Trava de chaves e limites da API pública (/api/v1/*).
--
-- Antes: as rotas eram abertas e sem limite; a tela de planos criava chaves que nada verificava.
-- Agora: cada pedido passa por public.api_gate(), chamada pelo servidor Next:
--   * COM chave (cabeçalho x-api-key ou Authorization: Bearer pbr_...): confere o hash (SHA-256) da chave ativa e não
--     expirada; aplica rate_limit_per_min e requests_per_month do plano; registra o uso em api_usage_log;
--     atualiza requests_this_month / last_used_at. Chave inválida/revogada -> 401. Acima do limite -> 429.
--   * SEM chave: continua funcionando, com limite baixo de 60 pedidos/hora por IP (o servidor envia só um HASH do IP;
--     o IP em claro nunca chega ao banco — LGPD/minimização).
-- Os contadores ficam em api_rate_counters (janela por minuto, hora e mês) e são apagados por um cron diário.
--
-- Observações:
--   * api_gate é executável pelo anon DE PROPÓSITO (o servidor usa a chave pública); ela só incrementa contadores e
--     nunca devolve dados de chaves de terceiros. Foi adicionada à lista de exceções do guardrail anon_definer_unchecked.
--   * A lista api_plans.features NÃO é aplicada: todas as rotas atuais continuam liberadas para qualquer chave.
--
-- ACCEPTANCE:
--   select api_gate(null, repeat('a',64), 'products');   -- {"allowed": true, "tier": "anonymous", "limit": 60, ...}
-- ROLLBACK:
--   select cron.unschedule('api-gate-cleanup');
--   drop function public.api_gate(text, text, text); drop function public.api_gate_cleanup();
--   drop table public.api_rate_counters;

CREATE TABLE IF NOT EXISTS public.api_rate_counters (
  bucket       text        NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer     NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

CREATE INDEX IF NOT EXISTS idx_api_rate_counters_window ON public.api_rate_counters (window_start);

ALTER TABLE public.api_rate_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_counters FROM anon, authenticated;
-- (sem policies: só as funções SECURITY DEFINER abaixo mexem na tabela)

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
