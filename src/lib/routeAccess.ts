/**
 * Fonte ÚNICA de quem pode abrir cada página. Usada por: menu lateral (Sidebar), bloqueio por URL (middleware)
 * e tabelas do manual. Teste em tests/routeAccess.test.ts compara com os itens do Sidebar.
 * Perfis (cada um herda o anterior): viewer < analyst < admin < master_admin.
 * Rota que não está aqui = sem restrição de perfil (qualquer usuário logado).
 * Regra de prefixo: vale a entrada mais específica ('/admin/master-scan' vence '/admin').
 */
export type AppRole = 'viewer' | 'analyst' | 'admin' | 'master_admin';

export const ROLE_LEVELS: Record<AppRole, number> = {
  viewer: 0,
  analyst: 1,
  admin: 2,
  master_admin: 3,
};

export const ROLE_LABELS: Record<AppRole, string> = {
  viewer: 'Viewer',
  analyst: 'Analista',
  admin: 'Admin',
  master_admin: 'Master Admin',
};

export interface RouteAccess {
  path: string;
  minRole: AppRole;
  label: string;
  group: 'Principal' | 'Análise' | 'Sistema' | 'Configuração';
  /** true = aceita subcaminhos (ex.: '/admin' cobre '/admin/users') */
  prefix?: boolean;
}

const r = (
  path: string,
  minRole: AppRole,
  label: string,
  group: RouteAccess['group'],
  prefix = false
): RouteAccess => ({ path, minRole, label, group, prefix });

export const ROUTE_ACCESS: RouteAccess[] = [
  // Principal
  r('/', 'viewer', 'Painel de Preços', 'Principal'),
  r('/tendencias-publicas', 'viewer', 'Tendências Públicas', 'Principal'),
  r('/api-publica', 'viewer', 'API Pública', 'Principal'),
  r('/api-planos', 'viewer', 'API — Planos de Acesso', 'Principal'),
  r('/busca', 'viewer', 'Busca de Produtos', 'Principal'),
  r('/monitorar-produtos', 'viewer', 'Monitor de Produtos', 'Principal'),
  r('/product-price-detail', 'viewer', 'Produtos', 'Principal'),
  r('/cesta-basica', 'viewer', 'Cesta Básica', 'Principal'),
  r('/minha-cesta', 'viewer', 'Minha Cesta', 'Principal'),
  r('/relatorio-mensal', 'viewer', 'Relatório Mensal', 'Principal'),
  r('/cesta-otimizada', 'viewer', 'Cesta Mais Barata', 'Principal'),
  r('/relatorios-salario', 'viewer', 'Relatórios Salariais', 'Principal'),
  r('/planejador-orcamento', 'viewer', 'Planejador de Orçamento', 'Principal'),
  // Análise
  r('/analytics-regional', 'viewer', 'Analytics Regional', 'Análise'),
  r('/variacao-geografica', 'viewer', 'Variação Geográfica', 'Análise'),
  r('/elasticidade-precos', 'analyst', 'Volatilidade de Preços', 'Análise'),
  r('/previsao-precos', 'viewer', 'Previsão de Preços', 'Análise'),
  r('/inflacao-diaria', 'viewer', 'Inflação Diária', 'Análise'),
  r('/meus-gastos', 'viewer', 'Meus Gastos', 'Análise'),
  r('/inflacao-por-rede', 'viewer', 'Inflação por Rede', 'Análise'),
  r('/anomalias', 'analyst', 'Detecção de Anomalias', 'Análise'),
  r('/score-competitividade', 'viewer', 'Score de Competitividade', 'Análise'),
  r('/deteccao-cartel', 'analyst', 'Detecção de Cartel', 'Análise'),
  r('/previsao-demanda', 'viewer', 'Previsão de Demanda', 'Análise'),
  r('/crowdsourcing-precos', 'viewer', 'Crowdsourcing de Preços', 'Análise'),
  r('/importar-nfe', 'viewer', 'Importar NF-e / SEFAZ', 'Análise'),
  r('/cobertura-atacado', 'viewer', 'Cobertura de Atacado', 'Análise'),
  r('/painel-fornecedores', 'admin', 'Painel para Fornecedores', 'Análise'),
  r('/exportacao-agendada', 'analyst', 'Exportação Agendada', 'Análise'),
  r('/comparacao-ibge', 'analyst', 'Comparação IBGE', 'Análise'),
  r('/marcas', 'analyst', 'Marcas', 'Análise'),
  r('/exportar-relatorios', 'analyst', 'Exportar Relatórios', 'Análise'),
  r('/exportar-dashboard', 'analyst', 'Exportar Dashboard', 'Análise'),
  // Sistema
  r('/scan-timeline', 'viewer', 'Varreduras (Linha do Tempo)', 'Sistema'),
  r('/monitor-scan', 'analyst', 'Monitor de Varreduras', 'Sistema'),
  r('/historico-varreduras', 'analyst', 'Histórico de Desempenho', 'Sistema'),
  r('/scan-triggers', 'analyst', 'Gatilhos de Varredura', 'Sistema'),
  r('/operacoes', 'analyst', 'Operações de Scraping', 'Sistema'),
  r('/alertas-preco', 'analyst', 'Alertas de Preço', 'Sistema'),
  r('/alertas-disparados', 'analyst', 'Alertas Disparados', 'Sistema'),
  r('/alertas', 'analyst', 'Central de Alertas', 'Sistema'),
  r('/configurar-alertas', 'analyst', 'Configurar Alertas', 'Sistema'),
  r('/detector-duplicados', 'analyst', 'Detector de Duplicados', 'Sistema'),
  r('/trilha-auditoria', 'analyst', 'Trilha de Auditoria', 'Sistema'),
  // Configuração
  r('/configuracoes', 'viewer', 'Configurações', 'Configuração'),
  r('/admin-scan-config', 'admin', 'Agendamento de Varredura', 'Configuração'),
  r('/configuracao-varredura', 'analyst', 'Intervalos e Cobertura', 'Configuração'),
  r(
    '/admin',
    'admin',
    'Área administrativa (Lojas e Scrapers, Usuários, Backup…)',
    'Configuração',
    true
  ),
  r('/admin/master-scan', 'master_admin', 'Varredura Global (Master)', 'Configuração'),
  r('/admin/aliquotas-reforma', 'master_admin', 'Alíquotas da Reforma', 'Configuração'),
  r('/admin/backlog', 'master_admin', 'Backlog de Features', 'Configuração'),
  r('/manual-tecnico', 'admin', 'Manual Técnico', 'Configuração'),
  r('/curso', 'viewer', 'Curso PreçoBR', 'Configuração'),
  r('/manual-operacional', 'viewer', 'Manual Operacional', 'Configuração'),
  r('/metodologia', 'viewer', 'Metodologia', 'Configuração'),
  r('/perfil', 'viewer', 'Meu Perfil', 'Configuração'),
];

/** Entrada que rege o caminho (a mais específica), ou null se não houver restrição cadastrada. */
export function accessFor(pathname: string): RouteAccess | null {
  const path = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  let best: RouteAccess | null = null;
  for (const e of ROUTE_ACCESS) {
    const hit = e.path === path || (e.prefix === true && path.startsWith(e.path + '/'));
    if (hit && (!best || e.path.length > best.path.length)) best = e;
  }
  return best;
}

/** Perfil mínimo para o caminho; sem cadastro = viewer (qualquer usuário logado). */
export function minRoleFor(pathname: string): AppRole {
  return accessFor(pathname)?.minRole ?? 'viewer';
}

/** Sem perfil conhecido (carregando) só vale o nível mais baixo: nunca mostra item restrito por engano. */
export function canAccess(role: AppRole | null | undefined, pathname: string): boolean {
  return ROLE_LEVELS[role ?? 'viewer'] >= ROLE_LEVELS[minRoleFor(pathname)];
}

/** Rotas cujo perfil mínimo é maior que viewer — as que o middleware precisa checar. */
export const isRestricted = (pathname: string): boolean => minRoleFor(pathname) !== 'viewer';
