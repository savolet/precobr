/** Rotas do app (sem rotas dinâmicas). Conferido contra produção em 2026-12-07. */

/** Abrem para visitante sem login. */
export const PUBLIC_PAGES = [
  '/login',
  '/recuperar-senha',
  '/cancelar-email',
  '/curso',
  '/tendencias-publicas',
  '/metodologia',
];

/** Visitante vê o cartão "Acesso Restrito" (sem redirecionar). */
export const RESTRICTED_CARD_PAGES = [
  '/crowdsourcing-precos',
  '/importar-nfe',
  '/previsao-demanda',
  '/previsao-precos',
];

/** Área admin: middleware manda visitante para /login e viewer para /. */
export const ADMIN_PAGES = [
  '/admin/aliquotas-reforma',
  '/admin/backlog',
  '/admin/deploy-guide',
  '/admin/email-templates',
  '/admin/feature-engagement',
  '/admin/gerenciar',
  '/admin/historico-sistema',
  '/admin/lojas-scrapers',
  '/admin/master-scan',
  '/admin/scan-monitor',
  '/admin/system-backup',
  '/admin/users',
];

/** Exigem login (visitante vai para /login). Viewer abre ou vê o cartão de acesso restrito. */
export const LOGGED_PAGES = [
  '/',
  '/admin-scan-config',
  '/alertas',
  '/alertas-disparados',
  '/alertas-preco',
  '/analytics-regional',
  '/anomalias',
  '/api-planos',
  '/api-publica',
  '/busca',
  '/cesta-basica',
  '/cesta-otimizada',
  '/cobertura-atacado',
  '/comparacao-ibge',
  '/configuracao-varredura',
  '/configuracoes',
  '/configurar-alertas',
  '/deteccao-cartel',
  '/detector-duplicados',
  '/elasticidade-precos',
  '/exportacao-agendada',
  '/exportar-dashboard',
  '/exportar-relatorios',
  '/historico-varreduras',
  '/inflacao-diaria',
  '/inflacao-por-rede',
  '/manual-operacional',
  '/manual-tecnico',
  '/marcas',
  '/meus-gastos',
  '/minha-cesta',
  '/monitor-scan',
  '/monitorar-produtos',
  '/operacoes',
  '/painel-fornecedores',
  '/perfil',
  '/planejador-orcamento',
  '/product-price-detail',
  '/relatorio-mensal',
  '/relatorios-salario',
  '/scan-timeline',
  '/scan-triggers',
  '/score-competitividade',
  '/trilha-auditoria',
  '/variacao-geografica',
  '/watchlist',
];
