'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  ClipboardList,
  Search,
  Filter,
  RefreshCw,
  Database,
  SlidersHorizontal,
  Bell,
  FileDown,
  User,
  Clock,
  ChevronDown,
  X,
  CheckCircle2,
  Trash2,
  ToggleRight,
  Plus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ── Types ─────────────────────────────────────────────────────
interface AuditLog {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

type ActionFilter = 'all' | 'threshold' | 'alert' | 'report';

// ── Helpers ───────────────────────────────────────────────────
function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

const ACTION_META: Record<
  string,
  { label: string; icon: React.ReactNode; color: string; bg: string }
> = {
  threshold_created: {
    label: 'Alerta Criado',
    icon: <Plus size={13} />,
    color: 'text-success',
    bg: 'bg-success/10',
  },
  threshold_updated: {
    label: 'Alerta Editado',
    icon: <SlidersHorizontal size={13} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
  threshold_deleted: {
    label: 'Alerta Excluído',
    icon: <Trash2 size={13} />,
    color: 'text-danger',
    bg: 'bg-danger/10',
  },
  threshold_toggled: {
    label: 'Alerta Ativado/Desativado',
    icon: <ToggleRight size={13} />,
    color: 'text-accent',
    bg: 'bg-accent/10',
  },
  alert_acknowledged: {
    label: 'Alerta Reconhecido',
    icon: <CheckCircle2 size={13} />,
    color: 'text-success',
    bg: 'bg-success/10',
  },
  alert_dismissed: {
    label: 'Alerta Dispensado',
    icon: <X size={13} />,
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
  alerts_acknowledged_bulk: {
    label: 'Reconhecimento em Massa',
    icon: <CheckCircle2 size={13} />,
    color: 'text-success',
    bg: 'bg-success/10',
  },
  alerts_dismissed_bulk: {
    label: 'Dispensa em Massa',
    icon: <X size={13} />,
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
  report_exported: {
    label: 'Relatório Exportado',
    icon: <FileDown size={13} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
};

function getActionMeta(action: string) {
  return (
    ACTION_META[action] ?? {
      label: action,
      icon: <ClipboardList size={13} />,
      color: 'text-muted-foreground',
      bg: 'bg-muted',
    }
  );
}

function buildDetailSummary(log: AuditLog): string {
  const d = log.details;
  if (!d) return '';

  if (log.action === 'threshold_created' || log.action === 'threshold_updated') {
    const parts: string[] = [];
    if (d.label) parts.push(`"${d.label}"`);
    if (d.threshold_value != null)
      parts.push(
        `limite: ${d.threshold_type === 'pct' ? `${d.threshold_value}%` : `R$ ${d.threshold_value}`}`
      );
    if (log.action === 'threshold_updated' && d.previous_value != null)
      parts.push(`(anterior: ${d.previous_value})`);
    return parts.join(' · ');
  }

  if (log.action === 'threshold_deleted') {
    return d.label ? `"${d.label}"` : '';
  }

  if (log.action === 'threshold_toggled') {
    return `"${d.label}" → ${d.active ? 'Ativado' : 'Desativado'}`;
  }

  if (log.action === 'alert_acknowledged' || log.action === 'alert_dismissed') {
    const parts: string[] = [];
    if (d.product_name) parts.push(String(d.product_name));
    if (d.chain_name) parts.push(String(d.chain_name));
    if (d.change_pct != null)
      parts.push(`${Number(d.change_pct) >= 0 ? '+' : ''}${Number(d.change_pct).toFixed(1)}%`);
    return parts.join(' · ');
  }

  if (log.action === 'alerts_acknowledged_bulk' || log.action === 'alerts_dismissed_bulk') {
    return `${d.count} alerta(s)`;
  }

  if (log.action === 'report_exported') {
    const parts: string[] = [];
    if (d.format) parts.push(String(d.format));
    if (d.date_from && d.date_to) parts.push(`${d.date_from} → ${d.date_to}`);
    if (d.total_rows != null) parts.push(`${d.total_rows} registros`);
    return parts.join(' · ');
  }

  return '';
}

// ── Page ──────────────────────────────────────────────────────
export default function TrilhaAuditoriaPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <TrilhaAuditoriaContent />
      </RoleGuard>
    </AppLayout>
  );
}

function TrilhaAuditoriaContent() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [userFilter, setUserFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [uniqueUsers, setUniqueUsers] = useState<string[]>([]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    try {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);

      if (dateFrom) query = query.gte('created_at', dateFrom);
      if (dateTo) query = query.lte('created_at', dateTo + 'T23:59:59');

      const { data, error } = await query;
      if (error) {
        console.info('audit_logs load error:', error.message);
        setLoading(false);
        return;
      }
      const rows = (data ?? []) as AuditLog[];
      setLogs(rows);
      setDbConnected(true);

      // Collect unique users
      const users = [
        ...new Set(rows.map((r) => r.user_email ?? r.user_name ?? '').filter(Boolean)),
      ].sort();
      setUniqueUsers(users);
    } catch (e) {
      console.info('audit_logs exception:', e);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Filtered logs
  const filtered = logs.filter((log) => {
    // Action category filter
    if (actionFilter === 'threshold' && !log.action.startsWith('threshold')) return false;
    if (actionFilter === 'alert' && !log.action.startsWith('alert')) return false;
    if (actionFilter === 'report' && log.action !== 'report_exported') return false;

    // User filter
    if (userFilter && log.user_email !== userFilter && log.user_name !== userFilter) return false;

    // Text search
    if (search) {
      const q = search.toLowerCase();
      const haystack = [
        log.user_email,
        log.user_name,
        log.action,
        log.entity_type,
        buildDetailSummary(log),
        JSON.stringify(log.details ?? {}),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  // KPI counts
  const thresholdCount = logs.filter((l) => l.action.startsWith('threshold')).length;
  const alertCount = logs.filter((l) => l.action.startsWith('alert')).length;
  const reportCount = logs.filter((l) => l.action === 'report_exported').length;

  const hasActiveFilters = actionFilter !== 'all' || userFilter || search || dateFrom || dateTo;

  function clearFilters() {
    setActionFilter('all');
    setUserFilter('');
    setSearch('');
    setDateFrom('');
    setDateTo('');
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-6xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando trilha de auditoria...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ClipboardList size={22} className="text-primary" />
            <h1 className="page-title">Trilha de Auditoria</h1>
            {dbConnected && (
              <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                <Database size={11} />
                Supabase
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Registro completo de alterações em limites de preço, dispensas de alertas e exportações
            de relatórios — com usuário e timestamp.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
            className={`btn-secondary ${showFilters ? 'bg-primary/10 text-primary border-primary/30' : ''}`}
          >
            <Filter size={15} />
            Filtros
            {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />}
          </button>
          <button onClick={loadLogs} className="btn-secondary" title="Atualizar">
            <RefreshCw size={15} />
            Atualizar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <ClipboardList size={16} className="text-primary" />
          </div>
          <div>
            <p className="metric-label">Total de Eventos</p>
            <p className="text-xl font-bold text-foreground tabular-nums">{logs.length}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
            <SlidersHorizontal size={16} className="text-accent" />
          </div>
          <div>
            <p className="metric-label">Limites Alterados</p>
            <p className="text-xl font-bold text-foreground tabular-nums">{thresholdCount}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-warning/10 flex items-center justify-center flex-shrink-0">
            <Bell size={16} className="text-warning" />
          </div>
          <div>
            <p className="metric-label">Alertas Tratados</p>
            <p className="text-xl font-bold text-foreground tabular-nums">{alertCount}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-success/10 flex items-center justify-center flex-shrink-0">
            <FileDown size={16} className="text-success" />
          </div>
          <div>
            <p className="metric-label">Relatórios Exportados</p>
            <p className="text-xl font-bold text-foreground tabular-nums">{reportCount}</p>
          </div>
        </div>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="card p-4 space-y-4 border-primary/20 bg-primary/5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Filtros
            </span>
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-danger transition-colors"
              >
                <X size={12} />
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                aria-label="Buscar na trilha de auditoria"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por usuário, ação, detalhes..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            {/* Action category */}
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(
                [
                  { key: 'all', label: 'Todos' },
                  { key: 'threshold', label: 'Limites' },
                  { key: 'alert', label: 'Alertas' },
                  { key: 'report', label: 'Relatórios' },
                ] as { key: ActionFilter; label: string }[]
              ).map((tab) => (
                <button
                  aria-pressed={actionFilter === tab.key}
                  key={tab.key}
                  onClick={() => setActionFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    actionFilter === tab.key
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* User filter */}
            {uniqueUsers.length > 0 && (
              <div className="relative">
                <User
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <select
                  aria-label="Filtrar por usuário"
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  className="pl-8 pr-8 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary appearance-none"
                >
                  <option value="">Todos os usuários</option>
                  {uniqueUsers.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={12}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
              </div>
            )}

            {/* Date range */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background">
              <Clock size={13} className="text-muted-foreground" />
              <span className="text-xs text-muted-foreground">De</span>
              <input
                aria-label="Data inicial"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-transparent text-sm text-foreground outline-none"
              />
              <span className="text-xs text-muted-foreground">até</span>
              <input
                aria-label="Data final"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-transparent text-sm text-foreground outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {filtered.length === logs.length
            ? `${logs.length} eventos`
            : `${filtered.length} de ${logs.length} eventos`}
        </p>
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-danger transition-colors"
          >
            <X size={11} />
            Limpar filtros
          </button>
        )}
      </div>

      {/* Log Table */}
      {filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <ClipboardList size={36} className="text-muted-foreground mx-auto mb-3 opacity-30" />
          <p className="text-sm font-semibold text-foreground mb-1">
            {logs.length === 0
              ? 'Nenhum evento registrado ainda'
              : 'Nenhum evento corresponde aos filtros'}
          </p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {logs.length === 0
              ? 'Os eventos serão registrados automaticamente quando limites forem alterados, alertas dispensados ou relatórios exportados.'
              : 'Tente ajustar os filtros para encontrar os eventos desejados.'}
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                  >
                    Timestamp
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                  >
                    Usuário
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                  >
                    Ação
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                  >
                    Detalhes
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => {
                  const meta = getActionMeta(log.action);
                  const detail = buildDetailSummary(log);
                  return (
                    <tr
                      key={log.id}
                      className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                    >
                      {/* Timestamp */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-xs font-medium text-foreground tabular-nums">
                          {formatTimestamp(log.created_at)}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {timeAgo(log.created_at)}
                        </p>
                      </td>

                      {/* User */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <User size={13} className="text-primary" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-foreground">
                              {log.user_name ?? '—'}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {log.user_email ?? 'Usuário desconhecido'}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${meta.color} ${meta.bg}`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                      </td>

                      {/* Details */}
                      <td className="px-4 py-3 max-w-xs">
                        {detail ? (
                          <p className="text-xs text-muted-foreground truncate" title={detail}>
                            {detail}
                          </p>
                        ) : (
                          <span className="text-xs text-muted-foreground/50">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
