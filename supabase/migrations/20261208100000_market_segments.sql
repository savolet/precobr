-- Segmentos de mercado extensiveis (supermercado, farmacia, ...) para as notas fiscais importadas, com regras de classificacao
-- por nome do emitente e por NCM dos itens. Protecoes de privacidade usam as flags sensivel/compartilhavel (nunca o id do segmento).
-- Notas existentes ficam supermercado / legado (DEFAULT das colunas novas).
--
-- ACCEPTANCE: supabase db query --remote --yes -f supabase/tests/segments_acceptance.sql (secao T1)
-- ROLLBACK:   drop table segment_item_rules, segment_name_rules; alter table nfe_rede_map drop column segmento; alter table nfe_imports drop column segmento, drop column segmento_origem; drop table market_segments;

CREATE TABLE IF NOT EXISTS public.market_segments (
  id             text PRIMARY KEY,
  nome           text NOT NULL,
  ordem          int  NOT NULL DEFAULT 100,
  ativo          bool NOT NULL DEFAULT true,
  sensivel       bool NOT NULL DEFAULT false,
  compartilhavel bool NOT NULL DEFAULT false
);

INSERT INTO public.market_segments (id, nome, ordem, ativo, sensivel, compartilhavel) VALUES
  ('supermercado', 'Supermercado', 10,  true, false, true),
  ('farmacia',     'Farmácia',     20,  true, true,  false),
  ('outros',       'Outros',       999, true, false, false)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.nfe_imports
  ADD COLUMN IF NOT EXISTS segmento text NOT NULL DEFAULT 'supermercado' REFERENCES public.market_segments(id),
  ADD COLUMN IF NOT EXISTS segmento_origem text NOT NULL DEFAULT 'legado'
    CHECK (segmento_origem IN ('rede','nome','itens','usuario','legado','padrao'));

ALTER TABLE public.nfe_rede_map
  ADD COLUMN IF NOT EXISTS segmento text NOT NULL DEFAULT 'supermercado' REFERENCES public.market_segments(id);

CREATE TABLE IF NOT EXISTS public.segment_name_rules (
  id         bigserial PRIMARY KEY,
  segmento   text NOT NULL REFERENCES public.market_segments(id),
  pattern    text NOT NULL,
  prioridade int  NOT NULL DEFAULT 100
);
CREATE UNIQUE INDEX IF NOT EXISTS segment_name_rules_segmento_pattern_key
  ON public.segment_name_rules (segmento, pattern);

INSERT INTO public.segment_name_rules (segmento, pattern, prioridade) VALUES
  ('farmacia',     'drog|farm|panvel|pague ?menos|pacheco|raia|drogasil|nissei|venancio', 10),
  ('supermercado', 'supermerc|hipermerc|atacad|mercad|hortifruti|sacolao|emporio',        20)
ON CONFLICT (segmento, pattern) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.segment_item_rules (
  segmento   text NOT NULL REFERENCES public.market_segments(id),
  ncm_prefix text NOT NULL CHECK (ncm_prefix ~ '^[0-9]{2,8}$'),
  decisivo   bool NOT NULL DEFAULT false,
  PRIMARY KEY (segmento, ncm_prefix)
);

INSERT INTO public.segment_item_rules (segmento, ncm_prefix, decisivo) VALUES
  ('farmacia', '3003', true), ('farmacia', '3004', true), ('farmacia', '3005', true), ('farmacia', '3006', true),
  ('farmacia', '3304', false), ('farmacia', '3305', false), ('farmacia', '3306', false), ('farmacia', '3307', false),
  ('farmacia', '9619', false),
  ('supermercado', '02', true), ('supermercado', '03', true), ('supermercado', '04', true), ('supermercado', '07', true),
  ('supermercado', '08', true), ('supermercado', '09', true), ('supermercado', '10', true), ('supermercado', '11', true),
  ('supermercado', '15', true), ('supermercado', '16', true), ('supermercado', '17', true), ('supermercado', '18', true),
  ('supermercado', '19', true), ('supermercado', '20', true), ('supermercado', '21', true), ('supermercado', '22', true)
ON CONFLICT (segmento, ncm_prefix) DO NOTHING;

-- RLS: leitura publica, escrita so admin
ALTER TABLE public.market_segments    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segment_name_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segment_item_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_market_segments ON public.market_segments;
CREATE POLICY public_read_market_segments ON public.market_segments FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_market_segments ON public.market_segments;
CREATE POLICY admin_write_market_segments ON public.market_segments FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS public_read_segment_name_rules ON public.segment_name_rules;
CREATE POLICY public_read_segment_name_rules ON public.segment_name_rules FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_segment_name_rules ON public.segment_name_rules;
CREATE POLICY admin_write_segment_name_rules ON public.segment_name_rules FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));

DROP POLICY IF EXISTS public_read_segment_item_rules ON public.segment_item_rules;
CREATE POLICY public_read_segment_item_rules ON public.segment_item_rules FOR SELECT USING (true);
DROP POLICY IF EXISTS admin_write_segment_item_rules ON public.segment_item_rules;
CREATE POLICY admin_write_segment_item_rules ON public.segment_item_rules FOR ALL TO authenticated
  USING (public.has_min_role('admin')) WITH CHECK (public.has_min_role('admin'));
