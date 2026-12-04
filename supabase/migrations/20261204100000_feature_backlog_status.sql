-- Status das funcionalidades da tela /admin/backlog.
-- Antes o status vivia só na memória do navegador (clicar em "avançar" se perdia ao recarregar). Agora fica no banco.
-- A lista de funcionalidades (título, descrição, evidências) continua no código; esta tabela guarda só o status e a nota
-- que o administrador escolheu, e a tela usa o valor do banco quando existe, senão o padrão do código.
--
-- Acesso: SOMENTE master_admin lê e grava (a tela e o item de menu também são só do master admin).
-- ACCEPTANCE: SELECT * FROM feature_backlog_status;  -> vazio no início; após clicar num status na tela, uma linha.
-- ROLLBACK: DROP TABLE public.feature_backlog_status;

CREATE TABLE IF NOT EXISTS public.feature_backlog_status (
  feature_id  text PRIMARY KEY CHECK (length(feature_id) BETWEEN 1 AND 80),
  status      text NOT NULL CHECK (status IN ('done', 'partial', 'in_progress', 'to_test', 'pending', 'blocked')),
  note        text CHECK (note IS NULL OR length(note) <= 500),
  updated_by  uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feature_backlog_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_read_feature_backlog" ON public.feature_backlog_status;
DROP POLICY IF EXISTS "admins_write_feature_backlog" ON public.feature_backlog_status;

DROP POLICY IF EXISTS "master_read_feature_backlog" ON public.feature_backlog_status;
CREATE POLICY "master_read_feature_backlog" ON public.feature_backlog_status
  FOR SELECT TO authenticated
  USING (public.has_min_role('master_admin'));

DROP POLICY IF EXISTS "master_write_feature_backlog" ON public.feature_backlog_status;
CREATE POLICY "master_write_feature_backlog" ON public.feature_backlog_status
  FOR ALL TO authenticated
  USING (public.has_min_role('master_admin'))
  WITH CHECK (public.has_min_role('master_admin') AND (updated_by IS NULL OR updated_by = auth.uid()));

REVOKE ALL ON public.feature_backlog_status FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_backlog_status TO authenticated;
