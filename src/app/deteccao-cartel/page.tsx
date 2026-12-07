'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice, { STALE_AFTER_DAYS, daysSince } from '@/components/DataNotice';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';
import {
  AlertTriangle,
  RefreshCw,
  Filter,
  ShieldAlert,
  Clock,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Eye,
  ChevronDown,
  ChevronUp,
  Building2,
  Calendar,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

import { clickOnKey } from '@/lib/a11y';
// ── Types ─────────────────────────────────────────────────────────────────────
interface CartelAlert {
  id: string;
  product_id: string;
  product_name: string;
  category: string | null;
  chains_involved: string[];
  chain_count: number;
  price_before: number | null;
  price_after: number | null;
  pct_change: number;
  time_window_minutes: number;
  first_change_at: string;
  last_change_at: string;
  state_code: string | null;
  severity: string;
  status: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  notes: string | null;
  created_at: string;
}

type Severity = 'all' | 'low' | 'medium' | 'high' | 'critical';
type Status = 'all' | 'open' | 'reviewed' | 'dismissed' | 'confirmed';

const SEVERITY_CONFIG: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  low: {
    label: 'Baixo',
    color: 'text-blue-500',
    bg: 'bg-blue-500/10',
    icon: <AlertTriangle size={14} className="text-blue-500" />,
  },
  medium: {
    label: 'Médio',
    color: 'text-yellow-500',
    bg: 'bg-yellow-500/10',
    icon: <AlertTriangle size={14} className="text-yellow-500" />,
  },
  high: {
    label: 'Alto',
    color: 'text-orange-500',
    bg: 'bg-orange-500/10',
    icon: <AlertTriangle size={14} className="text-orange-500" />,
  },
  critical: {
    label: 'Crítico',
    color: 'text-red-500',
    bg: 'bg-red-500/10',
    icon: <ShieldAlert size={14} className="text-red-500" />,
  },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  open: { label: 'Aberto', color: 'text-red-500', bg: 'bg-red-500/10' },
  reviewed: { label: 'Revisado', color: 'text-blue-500', bg: 'bg-blue-500/10' },
  dismissed: { label: 'Descartado', color: 'text-muted-foreground', bg: 'bg-muted' },
  confirmed: { label: 'Confirmado', color: 'text-orange-500', bg: 'bg-orange-500/10' },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatWindow(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toFixed(0)}h`;
}

// ── Alert Card ────────────────────────────────────────────────────────────────
function AlertCard({
  alert,
  onStatusChange,
}: {
  alert: CartelAlert;
  onStatusChange: (id: string, status: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const sev = SEVERITY_CONFIG[alert.severity] ?? SEVERITY_CONFIG.medium;
  const sta = STATUS_CONFIG[alert.status] ?? STATUS_CONFIG.open;

  return (
    <div
      className={`bg-card border rounded-xl overflow-hidden transition-all ${
        alert.severity === 'critical'
          ? 'border-red-500/40'
          : alert.severity === 'high'
            ? 'border-orange-500/30'
            : 'border-border'
      }`}
    >
      {/* Header row */}
      <div
        role="button"
        tabIndex={0}
        onKeyDown={clickOnKey}
        aria-expanded={expanded}
        className="flex items-start gap-3 p-4 cursor-pointer hover:bg-muted/30 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className={`mt-0.5 p-1.5 rounded-lg ${sev.bg}`}>{sev.icon}</div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-sm font-semibold text-foreground">{alert.product_name}</span>
            {alert.category && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                {alert.category}
              </span>
            )}
            {alert.state_code && alert.state_code !== 'ALL' && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                {alert.state_code}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Building2 size={11} />
              {alert.chain_count} redes envolvidas
            </span>
            <span className="flex items-center gap-1">
              <Clock size={11} />
              Janela: {formatWindow(alert.time_window_minutes)}
            </span>
            <span className="flex items-center gap-1">
              <TrendingUp size={11} className="text-red-500" />+{alert.pct_change.toFixed(1)}%
            </span>
            <span className="flex items-center gap-1">
              <Calendar size={11} />
              {formatDate(alert.first_change_at)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs font-semibold px-2 py-1 rounded-full ${sev.bg} ${sev.color}`}>
            {sev.label}
          </span>
          <span className={`text-xs font-semibold px-2 py-1 rounded-full ${sta.bg} ${sta.color}`}>
            {sta.label}
          </span>
          {expanded ? (
            <ChevronUp size={14} className="text-muted-foreground" />
          ) : (
            <ChevronDown size={14} className="text-muted-foreground" />
          )}
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-border px-4 pb-4 pt-3 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground mb-1">Preço Antes</p>
              <p className="text-sm font-bold text-foreground">
                {alert.price_before != null ? `R$ ${alert.price_before.toFixed(2)}` : '—'}
              </p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground mb-1">Preço Depois</p>
              <p className="text-sm font-bold text-red-500">
                {alert.price_after != null ? `R$ ${alert.price_after.toFixed(2)}` : '—'}
              </p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground mb-1">Variação</p>
              <p className="text-sm font-bold text-red-500">+{alert.pct_change.toFixed(1)}%</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground mb-1">Janela Temporal</p>
              <p className="text-sm font-bold text-foreground">
                {formatWindow(alert.time_window_minutes)}
              </p>
            </div>
          </div>

          {/* Chains involved */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Redes envolvidas:</p>
            <div className="flex flex-wrap gap-2">
              {alert.chains_involved.map((chain) => (
                <span
                  key={chain}
                  className="flex items-center gap-1 text-xs px-2.5 py-1 bg-primary/10 text-primary rounded-full font-medium"
                >
                  <Building2 size={10} />
                  {chain}
                </span>
              ))}
            </div>
          </div>

          {/* Timeline */}
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span>
              Primeira alteração:{' '}
              <strong className="text-foreground">{formatDate(alert.first_change_at)}</strong>
            </span>
            <span>
              Última alteração:{' '}
              <strong className="text-foreground">{formatDate(alert.last_change_at)}</strong>
            </span>
          </div>

          {/* Actions */}
          {alert.status === 'open' && (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => onStatusChange(alert.id, 'reviewed')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 rounded-lg text-xs font-medium transition-colors"
              >
                <Eye size={12} />
                Marcar como Revisado
              </button>
              <button
                onClick={() => onStatusChange(alert.id, 'confirmed')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500/10 text-orange-500 hover:bg-orange-500/20 rounded-lg text-xs font-medium transition-colors"
              >
                <CheckCircle2 size={12} />
                Confirmar Cartel
              </button>
              <button
                onClick={() => onStatusChange(alert.id, 'dismissed')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-muted text-muted-foreground hover:bg-muted/70 rounded-lg text-xs font-medium transition-colors"
              >
                <XCircle size={12} />
                Descartar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function DeteccaoCartelPage() {
  const supabase = createClient();
  const { refreshKey } = useRealtimeScanRefresh();
  const [alerts, setAlerts] = useState<CartelAlert[]>([]);
  const [latestAlertAt, setLatestAlertAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<Severity>('all');
  const [statusFilter, setStatusFilter] = useState<Status>('open');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('cartel_alerts')
        .select('*')
        .order('created_at', { ascending: false });

      if (severityFilter !== 'all') query = query.eq('severity', severityFilter);
      if (statusFilter !== 'all') query = query.eq('status', statusFilter);
      if (categoryFilter !== 'all') query = query.eq('category', categoryFilter);

      const { data, error } = await query.limit(100);
      if (!error && data) setAlerts(data);
      // age of the newest alert regardless of the filters (drives the "generation stopped" notice)
      const { data: latest } = await supabase
        .from('cartel_alerts')
        .select('created_at')
        .order('created_at', { ascending: false })
        .limit(1);
      setLatestAlertAt(latest?.[0]?.created_at ?? null);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [severityFilter, statusFilter, categoryFilter, supabase]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts, refreshKey]);

  const handleStatusChange = async (id: string, newStatus: string) => {
    const { error } = await supabase
      .from('cartel_alerts')
      .update({ status: newStatus, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (!error) {
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, status: newStatus } : a)));
    }
  };

  // KPIs
  const allAlerts = alerts;
  const openCount = allAlerts.filter((a) => a.status === 'open').length;
  const criticalCount = allAlerts.filter((a) => a.severity === 'critical').length;
  const confirmedCount = allAlerts.filter((a) => a.status === 'confirmed').length;
  const avgPctChange =
    allAlerts.length > 0 ? allAlerts.reduce((s, a) => s + a.pct_change, 0) / allAlerts.length : 0;

  // Bar chart: alerts by severity
  const severityData = ['low', 'medium', 'high', 'critical'].map((sev) => ({
    name: SEVERITY_CONFIG[sev].label,
    count: allAlerts.filter((a) => a.severity === sev).length,
    fill:
      sev === 'critical'
        ? '#ef4444'
        : sev === 'high'
          ? '#f97316'
          : sev === 'medium'
            ? '#eab308'
            : '#3b82f6',
  }));

  // Unique categories
  const categories = [
    'all',
    ...Array.from(new Set(allAlerts.map((a) => a.category).filter(Boolean) as string[])),
  ];

  const alertAgeDays = daysSince(latestAlertAt);

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            {alertAgeDays !== null && alertAgeDays >= STALE_AFTER_DAYS && (
              <DataNotice tone="stale" title="Geração de alertas parada">
                Os alertas (3 ou mais redes que subiram o mesmo produto em pelo menos 5% em 3 dias)
                são gerados no fim da varredura semanal. O alerta mais recente é de{' '}
                {new Date(latestAlertAt as string).toLocaleDateString('pt-BR')} (há {alertAgeDays}{' '}
                dias), então a lista abaixo não reflete os preços atuais.
              </DataNotice>
            )}
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <ShieldAlert size={22} className="text-red-500" />
                  <h1 className="text-xl font-bold text-foreground">Detecção de Cartel</h1>
                  {openCount > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-500">
                      {openCount} aberto{openCount !== 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Alertas de aumentos simultâneos suspeitos de preços entre múltiplas redes
                </p>
              </div>
              <button
                onClick={fetchAlerts}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: 'Alertas Abertos',
                  value: openCount.toString(),
                  sub: 'aguardando revisão',
                  icon: <AlertTriangle size={18} className="text-red-500" />,
                  color: 'text-red-500',
                },
                {
                  label: 'Casos Críticos',
                  value: criticalCount.toString(),
                  sub: 'alta prioridade',
                  icon: <ShieldAlert size={18} className="text-orange-500" />,
                  color: 'text-orange-500',
                },
                {
                  label: 'Confirmados',
                  value: confirmedCount.toString(),
                  sub: 'cartel confirmado',
                  icon: <CheckCircle2 size={18} className="text-yellow-500" />,
                  color: 'text-yellow-500',
                },
                {
                  label: 'Variação Média',
                  value: `+${avgPctChange.toFixed(1)}%`,
                  sub: 'aumento médio detectado',
                  icon: <TrendingUp size={18} className="text-primary" />,
                  color: 'text-primary',
                },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    {kpi.icon}
                    <span className="text-xs text-muted-foreground font-medium">{kpi.label}</span>
                  </div>
                  <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Chart + Filters */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Bar chart */}
              <div className="lg:col-span-2 bg-card border border-border rounded-xl p-5">
                <h2 className="text-sm font-semibold text-foreground mb-4">
                  Alertas por Severidade
                </h2>
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart accessibilityLayer data={severityData} margin={{ left: 0, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 12 }}
                      stroke="var(--muted-foreground)"
                    />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      stroke="var(--muted-foreground)"
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                      }}
                      formatter={(v: number) => [v, 'Alertas']}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {severityData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Filters */}
              <div className="bg-card border border-border rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <Filter size={14} className="text-muted-foreground" />
                  <h2 className="text-sm font-semibold text-foreground">Filtros</h2>
                </div>
                <div>
                  <label
                    htmlFor="deteccao-cartel-severidade"
                    className="text-xs text-muted-foreground font-medium block mb-1.5"
                  >
                    Severidade
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'low', 'medium', 'high', 'critical'] as Severity[]).map((s) => (
                      <button
                        aria-pressed={severityFilter === s}
                        id="deteccao-cartel-severidade"
                        key={s}
                        onClick={() => setSeverityFilter(s)}
                        className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                          severityFilter === s
                            ? s === 'all'
                              ? 'bg-primary text-primary-foreground'
                              : `${SEVERITY_CONFIG[s]?.bg ?? 'bg-muted'} ${SEVERITY_CONFIG[s]?.color ?? 'text-foreground'} ring-1 ring-current`
                            : 'bg-muted text-muted-foreground hover:bg-muted/70'
                        }`}
                      >
                        {s === 'all' ? 'Todos' : SEVERITY_CONFIG[s]?.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="deteccao-cartel-status"
                    className="text-xs text-muted-foreground font-medium block mb-1.5"
                  >
                    Status
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'open', 'reviewed', 'confirmed', 'dismissed'] as Status[]).map(
                      (s) => (
                        <button
                          aria-pressed={statusFilter === s}
                          id="deteccao-cartel-status"
                          key={s}
                          onClick={() => setStatusFilter(s)}
                          className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                            statusFilter === s
                              ? s === 'all'
                                ? 'bg-primary text-primary-foreground'
                                : `${STATUS_CONFIG[s]?.bg ?? 'bg-muted'} ${STATUS_CONFIG[s]?.color ?? 'text-foreground'} ring-1 ring-current`
                              : 'bg-muted text-muted-foreground hover:bg-muted/70'
                          }`}
                        >
                          {s === 'all' ? 'Todos' : STATUS_CONFIG[s]?.label}
                        </button>
                      )
                    )}
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="deteccao-cartel-categoria"
                    className="text-xs text-muted-foreground font-medium block mb-1.5"
                  >
                    Categoria
                  </label>
                  <select
                    id="deteccao-cartel-categoria"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full text-sm bg-muted border border-border rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c === 'all' ? 'Todas as categorias' : c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Alerts List */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Alertas Detectados
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    ({alerts.length} resultado{alerts.length !== 1 ? 's' : ''})
                  </span>
                </h2>
              </div>

              {loading ? (
                <div className="flex items-center justify-center h-40">
                  <RefreshCw size={24} className="animate-spin text-primary" />
                </div>
              ) : alerts.length === 0 ? (
                <div className="bg-card border border-border rounded-xl p-12 text-center">
                  <ShieldAlert size={32} className="text-muted-foreground mx-auto mb-3" />
                  <p className="text-sm font-medium text-foreground mb-1">
                    Nenhum alerta encontrado
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Ajuste os filtros ou aguarde novas varreduras de preços.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {alerts.map((alert) => (
                    <AlertCard key={alert.id} alert={alert} onStatusChange={handleStatusChange} />
                  ))}
                </div>
              )}
            </div>

            {/* Info panel */}
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-yellow-500/10 rounded-lg flex-shrink-0">
                  <AlertTriangle size={16} className="text-yellow-500" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-1">
                    Como funciona a detecção
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    O sistema monitora alterações de preço em tempo real. Quando{' '}
                    <strong className="text-foreground">2 ou mais redes</strong> aumentam o preço do
                    mesmo produto dentro de uma{' '}
                    <strong className="text-foreground">janela temporal configurável</strong>{' '}
                    (padrão: 60 minutos), um alerta é gerado automaticamente. A severidade é
                    calculada com base no número de redes envolvidas, percentual de aumento e
                    histórico do produto. Alertas{' '}
                    <strong className="text-foreground">críticos</strong> envolvem 4+ redes com
                    aumento acima de 20%.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
