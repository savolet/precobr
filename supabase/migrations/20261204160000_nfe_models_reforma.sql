-- Importação de notas fiscais de consumo (NF-e 55, NFC-e 65, CF-e SAT 59; XML ou PDF) + reforma tributária a partir de 2027-01-01.
--
-- ALTERAÇÕES:
--   nfe_imports        + modelo, serie, origem ('xml'|'pdf'), autorizada, reforma_vigente, total_cbs/ibs/is
--   nfe_product_prices + valor_desconto, class_trib, cst_ibscbs, v_cbs/v_ibs/v_is, reforma_status
--   índice único (user_id, chave_nfe): a mesma nota não pode ser importada duas vezes pelo mesmo usuário
--   tax_reform_rates   alíquotas cadastradas pelo master admin, com vigência (NENHUMA alíquota é inserida aqui)
--
-- LGPD (minimização): NÃO são guardados CPF, nome ou qualquer dado do consumidor/destinatário das notas; apenas o emitente
-- (empresa) e os itens. Os dados são privados de cada usuário (políticas existentes users_manage_own_*; leitura de todas
-- as notas só para admin).
--
-- REFORMA: só notas emitidas a partir de 2027-01-01 têm total_cbs/ibs/is e v_cbs/v_ibs/v_is (calculados no cliente a partir
-- do XML ou de alíquotas cadastradas); antes disso ficam NULL e reforma_status = 'fora_vigencia'.
--
-- ACCEPTANCE: select column_name from information_schema.columns where table_name='nfe_imports' and column_name='modelo';
-- ROLLBACK:   drop table public.tax_reform_rates; drop index public.uq_nfe_imports_user_chave;
--             alter table public.nfe_imports drop column modelo, drop column serie, drop column origem, drop column autorizada,
--               drop column reforma_vigente, drop column total_cbs, drop column total_ibs, drop column total_is;
--             alter table public.nfe_product_prices drop column valor_desconto, drop column class_trib, drop column cst_ibscbs,
--               drop column v_cbs, drop column v_ibs, drop column v_is, drop column reforma_status;

ALTER TABLE public.nfe_imports
  ADD COLUMN IF NOT EXISTS modelo          text CHECK (modelo IS NULL OR modelo IN ('55', '65', '59')),
  ADD COLUMN IF NOT EXISTS serie           text,
  ADD COLUMN IF NOT EXISTS origem          text NOT NULL DEFAULT 'xml' CHECK (origem IN ('xml', 'pdf')),
  ADD COLUMN IF NOT EXISTS autorizada      boolean,
  ADD COLUMN IF NOT EXISTS reforma_vigente boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS total_cbs       numeric(14, 2),
  ADD COLUMN IF NOT EXISTS total_ibs       numeric(14, 2),
  ADD COLUMN IF NOT EXISTS total_is        numeric(14, 2);

ALTER TABLE public.nfe_product_prices
  ADD COLUMN IF NOT EXISTS valor_desconto  numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS class_trib      text,
  ADD COLUMN IF NOT EXISTS cst_ibscbs      text,
  ADD COLUMN IF NOT EXISTS v_cbs           numeric(14, 2),
  ADD COLUMN IF NOT EXISTS v_ibs           numeric(14, 2),
  ADD COLUMN IF NOT EXISTS v_is            numeric(14, 2),
  ADD COLUMN IF NOT EXISTS reforma_status  text
    CHECK (reforma_status IS NULL OR reforma_status IN ('fora_vigencia', 'declarado', 'estimado', 'sem_campos', 'sem_aliquota'));

COMMENT ON COLUMN public.nfe_product_prices.preco_unitario IS
  'Preço unitário efetivamente pago (após desconto do item) a partir de 04/12/2026; antes era o preço comercial (vUnCom).';

CREATE UNIQUE INDEX IF NOT EXISTS uq_nfe_imports_user_chave
  ON public.nfe_imports (user_id, chave_nfe)
  WHERE chave_nfe IS NOT NULL AND chave_nfe <> '';

-- ── Alíquotas da reforma (cadastro do master admin; leitura para qualquer usuário logado) ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tax_reform_rates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax         text NOT NULL CHECK (tax IN ('CBS', 'IBS', 'IS')),
  rate_pct    numeric(7, 4) NOT NULL CHECK (rate_pct >= 0 AND rate_pct <= 100),
  valid_from  date NOT NULL CHECK (valid_from >= DATE '2027-01-01'),
  valid_to    date,
  source      text NOT NULL CHECK (length(trim(source)) >= 5),   -- norma/resolução que fixa a alíquota (obrigatório)
  note        text CHECK (note IS NULL OR length(note) <= 500),
  created_by  uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

ALTER TABLE public.tax_reform_rates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_tax_rates" ON public.tax_reform_rates;
CREATE POLICY "authenticated_read_tax_rates" ON public.tax_reform_rates
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "master_write_tax_rates" ON public.tax_reform_rates;
CREATE POLICY "master_write_tax_rates" ON public.tax_reform_rates
  FOR ALL TO authenticated
  USING (public.has_min_role('master_admin'))
  WITH CHECK (public.has_min_role('master_admin'));

REVOKE ALL ON public.tax_reform_rates FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_reform_rates TO authenticated;
