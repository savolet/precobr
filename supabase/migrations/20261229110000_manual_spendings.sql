-- Gastos no Pix e em dinheiro (lançamento manual ou extrato OFX/CSV lido no navegador), com checagem de duplicidade antes de aceitar.
-- Pedido do dono (29/12/2026): varrer o mês corrente, o anterior e o posterior; valor igual + nome muito semelhante => indicar, e ele decide.
-- LGPD: só data, valor, descrição JÁ higienizada no navegador (sem CPF/CNPJ/telefone/e-mail) e categoria. O arquivo do extrato nunca é enviado.
-- Cada pessoa vê e grava só os PRÓPRIOS lançamentos (RLS). Recusa por duplicata fica gravada (status 'duplicata') para o mesmo extrato não perguntar de novo.
-- ROLLBACK: drop function public.my_dup_pool(date, date), public.suggest_spending_categories(text[]); drop table public.manual_spendings;

CREATE TABLE IF NOT EXISTS public.manual_spendings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  data_gasto  date NOT NULL,
  valor       numeric(12,2) NOT NULL CHECK (valor > 0),
  descricao   text NOT NULL CHECK (char_length(btrim(descricao)) BETWEEN 2 AND 120),
  metodo      text NOT NULL CHECK (metodo IN ('pix', 'dinheiro', 'outro')),
  categoria   text CHECK (categoria IS NULL OR char_length(btrim(categoria)) BETWEEN 2 AND 60),
  fonte       text NOT NULL DEFAULT 'manual' CHECK (fonte IN ('manual', 'extrato')),
  ref_externa text,                                  -- id do banco (FITID) ou hash estável: o mesmo extrato não entra duas vezes
  status      text NOT NULL DEFAULT 'aceito' CHECK (status IN ('aceito', 'duplicata')),
  par_com     text,                                  -- com o que o usuário decidiu que era duplicata (texto livre, só para auditoria)
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_manual_spendings_ref ON public.manual_spendings (user_id, ref_externa) WHERE ref_externa IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_manual_spendings_user_data ON public.manual_spendings (user_id, data_gasto);

ALTER TABLE public.manual_spendings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_manual_spendings ON public.manual_spendings;
CREATE POLICY own_manual_spendings ON public.manual_spendings FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manual_spendings TO authenticated;

-- ── com o que comparar: notas fiscais importadas + lançamentos já aceitos, na janela pedida (só do próprio usuário) ──────────────
CREATE OR REPLACE FUNCTION public.my_dup_pool(p_from date, p_to date)
RETURNS TABLE (id text, data date, valor numeric, nome text, origem text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT i.id::text, (i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date, i.valor_total::numeric,
         coalesce(nullif(i.emitente_fantasia, ''), nullif(i.emitente_nome, ''), 'Nota fiscal'), 'nota'
    FROM public.nfe_imports i
   WHERE auth.uid() IS NOT NULL AND i.user_id = auth.uid() AND i.status = 'imported' AND i.valor_total > 0
     AND (i.data_emissao AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_from AND p_to
  UNION ALL
  SELECT m.id::text, m.data_gasto, m.valor, m.descricao, 'lancamento'
    FROM public.manual_spendings m
   WHERE auth.uid() IS NOT NULL AND m.user_id = auth.uid() AND m.status = 'aceito'
     AND m.data_gasto BETWEEN p_from AND p_to;
$$;

-- ── categoria sugerida pelo nome (mesmas regras dos itens das notas); o que não casar volta 'Outros' ──────────────────────────────
CREATE OR REPLACE FUNCTION public.suggest_spending_categories(p_nomes text[])
RETURNS TABLE (nome text, categoria text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT n, public.segment_category('supermercado', '', n)
    FROM unnest(p_nomes[1:300]) AS n
   WHERE auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.my_dup_pool(date, date), public.suggest_spending_categories(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_dup_pool(date, date), public.suggest_spending_categories(text[]) TO authenticated;
