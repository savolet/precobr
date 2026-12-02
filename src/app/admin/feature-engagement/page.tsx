'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Activity,
  BarChart3,
  Eye,
  MousePointerClick,
  Download,
  Search,
  Filter,
  RefreshCw,
  Trash2,
  TrendingUp,
  Clock,
  Users,
} from 'lucide-react';
import {
  getEngagementEvents,
  aggregateScreenStats,
  aggregateActionStats,
  clearEngagementEvents,
  SCREEN_LABELS,
  EngagementEvent,
} from '@/lib/featureEngagement';

// ── Helpers ───────────────────────────────────────────────────
function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

const ACTION_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  page_view: { label: 'Visualizações', icon: <Eye size={14} />, color: 'text-primary' },
  feature_click: {
    label: 'Cliques em Funcionalidades',
    icon: <MousePointerClick size={14} />,
    color: 'text-accent',
  },
  export: { label: 'Exportações', icon: <Download size={14} />, color: 'text-success' },
  filter: { label: 'Filtros Aplicados', icon: <Filter size={14} />, color: 'text-warning' },
  search: { label: 'Buscas', icon: <Search size={14} />, color: 'text-info' },
};

// ── Component ─────────────────────────────────────────────────
export default function FeatureEngagementPage() {
  const [events, setEvents] = useState<EngagementEvent[]>([]);
  const [screenStats, setScreenStats] = useState(aggregateScreenStats([]));
  const [actionStats, setActionStats] = useState(aggregateActionStats([]));
  const [cleared, setCleared] = useState(false);

  const load = () => {
    const ev = getEngagementEvents();
    setEvents(ev);
    setScreenStats(aggregateScreenStats(ev));
    setActionStats(aggregateActionStats(ev));
  };

  useEffect(() => {
    load();
  }, []);

  const handleClear = () => {
    clearEngagementEvents();
    setCleared(true);
    load();
    setTimeout(() => setCleared(false), 3000);
  };

  const totalViews = events.filter((e) => e.action === 'page_view').length;
  const totalEvents = events.length;
  const uniqueScreens = new Set(events.map((e) => e.screen)).size;
  const uniqueSessions = new Set(events.map((e) => e.sessionId)).size;

  const maxViews = screenStats[0]?.views ?? 1;

  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <div className="p-6 max-w-6xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <Activity size={20} className="text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">
                  Engajamento de Funcionalidades
                </h1>
                <p className="text-sm text-muted-foreground">
                  Monitore quais telas e recursos os analistas mais utilizam
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={load}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted text-sm font-medium transition-colors"
              >
                <RefreshCw size={14} />
                Atualizar
              </button>
              <button
                onClick={handleClear}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-danger/30 text-danger hover:bg-danger/10 text-sm font-medium transition-colors"
              >
                <Trash2 size={14} />
                Limpar Dados
              </button>
            </div>
          </div>

          {cleared && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-success/10 border border-success/20 rounded-lg text-success text-sm font-medium mb-4">
              Dados de engajamento limpos com sucesso.
            </div>
          )}

          {events.length === 0 ? (
            <div className="bg-card border border-border rounded-xl p-12 text-center">
              <Activity size={40} className="text-muted-foreground mx-auto mb-3" />
              <p className="text-base font-semibold text-foreground mb-1">
                Nenhum dado de engajamento ainda
              </p>
              <p className="text-sm text-muted-foreground">
                Navegue pelas telas do sistema para começar a registrar dados de uso.
              </p>
            </div>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-4 gap-4 mb-6">
                {[
                  {
                    label: 'Total de Eventos',
                    value: totalEvents.toString(),
                    icon: <BarChart3 size={18} />,
                    color: 'text-primary',
                    bg: 'bg-primary/10',
                  },
                  {
                    label: 'Visualizações de Tela',
                    value: totalViews.toString(),
                    icon: <Eye size={18} />,
                    color: 'text-success',
                    bg: 'bg-success/10',
                  },
                  {
                    label: 'Telas Visitadas',
                    value: uniqueScreens.toString(),
                    icon: <TrendingUp size={18} />,
                    color: 'text-accent',
                    bg: 'bg-accent/10',
                  },
                  {
                    label: 'Sessões Únicas',
                    value: uniqueSessions.toString(),
                    icon: <Users size={18} />,
                    color: 'text-info',
                    bg: 'bg-info/10',
                  },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs text-muted-foreground font-medium">{kpi.label}</p>
                      <div
                        className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center ${kpi.color}`}
                      >
                        {kpi.icon}
                      </div>
                    </div>
                    <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-12 gap-5">
                {/* Screen Rankings */}
                <div className="col-span-7">
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                      <p className="text-sm font-semibold text-foreground">Telas Mais Acessadas</p>
                    </div>
                    <div className="p-4 space-y-3">
                      {screenStats.slice(0, 10).map((s, i) => {
                        const label = SCREEN_LABELS[s.screen] ?? s.screen;
                        const pct = maxViews > 0 ? (s.views / maxViews) * 100 : 0;
                        return (
                          <div key={s.screen}>
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-muted-foreground w-5">
                                  {i + 1}
                                </span>
                                <span className="text-sm font-medium text-foreground">{label}</span>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1">
                                  <Eye size={11} />
                                  {s.views}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Clock size={11} />
                                  {s.lastVisited ? timeAgo(s.lastVisited) : '—'}
                                </span>
                              </div>
                            </div>
                            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-primary rounded-full transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {s.topFeatures.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {s.topFeatures.slice(0, 3).map((f) => (
                                  <span
                                    key={f.feature}
                                    className="text-xs px-2 py-0.5 bg-muted rounded-full text-muted-foreground"
                                  >
                                    {f.feature} ({f.count})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Action breakdown + Recent events */}
                <div className="col-span-5 space-y-4">
                  {/* Action breakdown */}
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                      <p className="text-sm font-semibold text-foreground">Tipos de Ação</p>
                    </div>
                    <div className="p-4 space-y-3">
                      {actionStats.map((a) => {
                        const meta = ACTION_META[a.action] ?? {
                          label: a.action,
                          icon: <Activity size={14} />,
                          color: 'text-muted-foreground',
                        };
                        return (
                          <div key={a.action} className="flex items-center justify-between">
                            <div className={`flex items-center gap-2 ${meta.color}`}>
                              {meta.icon}
                              <span className="text-sm font-medium text-foreground">
                                {meta.label}
                              </span>
                            </div>
                            <span className="text-sm font-bold text-foreground">{a.count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Recent events */}
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                      <p className="text-sm font-semibold text-foreground">Eventos Recentes</p>
                    </div>
                    <div className="divide-y divide-border max-h-64 overflow-y-auto scrollbar-thin">
                      {[...events]
                        .reverse()
                        .slice(0, 20)
                        .map((e, i) => {
                          const label = SCREEN_LABELS[e.screen] ?? e.screen;
                          const meta = ACTION_META[e.action] ?? {
                            label: e.action,
                            icon: <Activity size={12} />,
                            color: 'text-muted-foreground',
                          };
                          return (
                            <div key={i} className="px-4 py-2.5 flex items-center gap-3">
                              <span className={meta.color}>{meta.icon}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-foreground truncate">
                                  {label}
                                </p>
                                {e.feature && (
                                  <p className="text-xs text-muted-foreground truncate">
                                    {e.feature}
                                  </p>
                                )}
                              </div>
                              <span className="text-xs text-muted-foreground whitespace-nowrap">
                                {timeAgo(e.timestamp)}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
