// Feature Engagement Tracking Service
// Tracks which screens and features analysts use most

export interface EngagementEvent {
  screen: string;
  feature?: string;
  action: 'page_view' | 'feature_click' | 'export' | 'filter' | 'search';
  metadata?: Record<string, string | number | boolean>;
  timestamp: number;
  sessionId: string;
}

const SESSION_KEY = 'precobr_session_id';
const EVENTS_KEY = 'precobr_engagement_events';
const MAX_LOCAL_EVENTS = 500;

function getSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let sid = sessionStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    sessionStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

export function trackEngagement(
  screen: string,
  action: EngagementEvent['action'],
  feature?: string,
  metadata?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  try {
    const event: EngagementEvent = {
      screen,
      feature,
      action,
      metadata,
      timestamp: Date.now(),
      sessionId: getSessionId(),
    };
    const raw = localStorage.getItem(EVENTS_KEY);
    const events: EngagementEvent[] = raw ? JSON.parse(raw) : [];
    events.push(event);
    // Keep only the most recent events to avoid storage bloat
    if (events.length > MAX_LOCAL_EVENTS) {
      events.splice(0, events.length - MAX_LOCAL_EVENTS);
    }
    localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  } catch {
    // Silently fail — tracking should never break the app
  }
}

export function getEngagementEvents(): EngagementEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearEngagementEvents(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(EVENTS_KEY);
}

// ── Aggregation helpers ───────────────────────────────────────

export interface ScreenStat {
  screen: string;
  views: number;
  uniqueSessions: number;
  lastVisited: number;
  topFeatures: { feature: string; count: number }[];
}

export function aggregateScreenStats(events: EngagementEvent[]): ScreenStat[] {
  const map = new Map<
    string,
    { views: number; sessions: Set<string>; lastVisited: number; features: Map<string, number> }
  >();

  for (const e of events) {
    if (!map.has(e.screen)) {
      map.set(e.screen, { views: 0, sessions: new Set(), lastVisited: 0, features: new Map() });
    }
    const s = map.get(e.screen)!;
    if (e.action === 'page_view') s.views++;
    s.sessions.add(e.sessionId);
    if (e.timestamp > s.lastVisited) s.lastVisited = e.timestamp;
    if (e.feature) {
      s.features.set(e.feature, (s.features.get(e.feature) ?? 0) + 1);
    }
  }

  return Array.from(map.entries())
    .map(([screen, data]) => ({
      screen,
      views: data.views,
      uniqueSessions: data.sessions.size,
      lastVisited: data.lastVisited,
      topFeatures: Array.from(data.features.entries())
        .map(([feature, count]) => ({ feature, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    }))
    .sort((a, b) => b.views - a.views);
}

export interface ActionStat {
  action: string;
  count: number;
}

export function aggregateActionStats(events: EngagementEvent[]): ActionStat[] {
  const map = new Map<string, number>();
  for (const e of events) {
    map.set(e.action, (map.get(e.action) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([action, count]) => ({ action, count }))
    .sort((a, b) => b.count - a.count);
}

// ── Screen name map ───────────────────────────────────────────
export const SCREEN_LABELS: Record<string, string> = {
  '/': 'Painel de Preços',
  '/product-price-detail': 'Produtos',
  '/cesta-basica': 'Cesta Básica',
  '/comparacao-ibge': 'Comparação IBGE',
  '/marcas': 'Marcas',
  '/alertas-preco': 'Alertas de Preço',
  '/alertas-disparados': 'Alertas Disparados',
  '/configurar-alertas': 'Configurar Alertas',
  '/exportar-relatorios': 'Exportar Relatórios',
  '/trilha-auditoria': 'Trilha de Auditoria',
  '/watchlist': 'Lista de Observação',
  '/relatorios-salario': 'Relatórios Salariais',
  '/busca': 'Busca',
  '/exportar-dashboard': 'Exportar Dashboard',
  '/scan-timeline': 'Timeline de Scans',
  '/admin/users': 'Usuários',
  '/admin/email-templates': 'Templates de Email',
  '/admin/system-backup': 'Backup do Sistema',
  '/admin-scan-config': 'Agendamento',
  '/admin/feature-engagement': 'Engajamento',
  '/admin/gerenciar': 'Gerenciar',
  '/admin/historico-sistema': 'Histórico do Sistema',
};

// ── Feature label map ─────────────────────────────────────────
export const FEATURE_LABELS: Record<string, string> = {
  watchlist_add: 'Adição à Lista de Observação',
  report_export_csv: 'Exportação CSV',
  report_export_pdf: 'Exportação PDF',
  pdf_download: 'Download PDF (Relatório Salarial)',
  alert_triggered: 'Alerta Disparado',
};
