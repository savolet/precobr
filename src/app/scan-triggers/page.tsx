'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Zap,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  User,
  Search,
  Filter,
  ChevronDown,
  ChevronUp,
  Calendar,
  ShoppingCart,
  Package,
  TrendingUp,
  Bot,
  UserCheck,
  Activity,
  BarChart3,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

import { clickOnKey } from '@/lib/a11y';
// ── Types ─────────────────────────────────────────────────────
interface ScanRun {
  id: string;
  run_date: string;
  run_time: string | null;
  chains_scanned: number | null;
  products_found: number | null;
  new_products: number | null;
  price_changes: number | null;
  avg_inflation: number | null;
  run_status: string | null;
  created_at: string | null;
  triggered_by?: string | null;
  trigger_type?: string | null;
  chains_affected?: string[] | null;
  error_message?: string | null;
}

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

type StatusFilter = 'all' | 'completed' | 'partial' | 'failed' | 'running';
type TriggerFilter = 'all' | 'manual' | 'scheduled' | 'system';

// ── Helpers ───────────────────────────────────────────────────
function formatTimestamp(ts: string | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function timeAgo(ts: string | null): string {
  if (!ts) return '—';
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `há ${days}d`;
  const months = Math.floor(days / 30);
  return `há ${months} mês${months > 1 ? 'es' : ''}`;
}

function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR');
}

function fmtPct(n: number | null | undefined): string {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function inferTriggerType(
  scan: ScanRun,
  auditLogs: AuditLog[]
): { type: string; initiator: string } {
  // Check audit logs for a scan trigger action near this scan's created_at
  if (scan.created_at) {
    const scanTime = new Date(scan.created_at).getTime();
    const matchingLog = auditLogs.find((log) => {
      const logTime = new Date(log.created_at).getTime();
      return (
        Math.abs(logTime - scanTime) < 5 * 60 * 1000 &&
        (log.action.includes('scan') || log.action.includes('trigger'))
      );
    });
    if (matchingLog) {
      return {
        type: 'manual',
        initiator: matchingLog.user_email ?? matchingLog.user_name ?? 'Usuário',
      };
    }
  }

  // Infer from trigger_type field if present
  if (scan.trigger_type === 'manual') {
    return { type: 'manual', initiator: scan.triggered_by ?? 'Usuário' };
  }
  if (scan.trigger_type === 'scheduled' || scan.trigger_type === 'cron') {
    return { type: 'scheduled', initiator: 'Agendador (cron)' };
  }

  // Heuristic: if run_time is a typical cron hour (e.g. 02:00, 03:00), likely scheduled
  if (scan.run_time) {
    const hour = parseInt(scan.run_time.split(':')[0] ?? '12', 10);
    if (hour >= 1 && hour <= 5) {
      return { type: 'scheduled', initiator: 'Agendador (cron)' };
    }
  }

  return { type: 'system', initiator: 'Sistema automático' };
}

// ── Sub-components ────────────────────────────────────────────
function StatusBadge({ status }: { status: string | null }) {
  if (status === 'completed' || status === 'success') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={11} /> Completo
      </span>
    );
  }
  if (status === 'partial' || status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={11} /> Parcial
      </span>
    );
  }
  if (status === 'error' || status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={11} /> Falhou
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
        <RefreshCw size={11} className="animate-spin" /> Executando
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
      <Clock size={11} /> Pendente
    </span>
  );
}

function TriggerTypeBadge({ type }: { type: string }) {
  if (type === 'manual') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-accent/10 text-accent border border-accent/20">
        <UserCheck size={10} /> Manual
      </span>
    );
  }
  if (type === 'scheduled') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
        <Calendar size={10} /> Agendado
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border">
      <Bot size={10} /> Sistema
    </span>
  );
}

interface ExpandedRowProps {
  scan: ScanRun;
  initiator: string;
  triggerType: string;
}

function ExpandedRow({ scan, initiator, triggerType }: ExpandedRowProps) {
  const chains = scan.chains_affected ?? [];
  return (
    <div className="px-4 pb-4 pt-2 bg-muted/30 border-t border-border">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <div>
          <p className="text-xs text-muted-foreground mb-1">Iniciado por</p>
          <div className="flex items-center gap-1.5">
            {triggerType === 'manual' ? (
              <User size={13} className="text-accent" />
            ) : triggerType === 'scheduled' ? (
              <Calendar size={13} className="text-primary" />
            ) : (
              <Bot size={13} className="text-muted-foreground" />
            )}
            <p className="text-sm font-semibold text-foreground">{initiator}</p>
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Data / Hora</p>
          <p className="text-sm font-semibold text-foreground">
            {formatTimestamp(scan.created_at)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Produtos encontrados</p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {fmtNum(scan.products_found)}
          </p>
          {scan.new_products != null && (
            <p className="text-xs text-success">+{fmtNum(scan.new_products)} novos</p>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Variações de preço</p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {fmtNum(scan.price_changes)}
          </p>
          {scan.avg_inflation != null && (
            <p className={`text-xs ${scan.avg_inflation > 0 ? 'text-danger' : 'text-success'}`}>
              inflação média: {fmtPct(scan.avg_inflation)}
            </p>
          )}
        </div>
      </div>

      {chains.length > 0 && (
        <div>
          <p className="text-xs text-muted-foreground mb-2">Redes afetadas</p>
          <div className="flex flex-wrap gap-1.5">
            {chains.map((chain) => (
              <span
                key={chain}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card border border-border text-foreground"
              >
                <ShoppingCart size={10} className="text-muted-foreground" />
                {chain}
              </span>
            ))}
          </div>
        </div>
      )}

      {scan.error_message && (
        <div className="mt-3 p-2.5 rounded-lg bg-danger/5 border border-danger/20">
          <p className="text-xs font-semibold text-danger mb-0.5">Mensagem de erro</p>
          <p className="text-xs text-danger/80 font-mono">{scan.error_message}</p>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function ScanTriggersPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <ScanTriggersContent />
      </RoleGuard>
    </AppLayout>
  );
}

function ScanTriggersContent() {
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [triggerFilter, setTriggerFilter] = useState<TriggerFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 30;

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    const [scanResult, auditResult] = await Promise.all([
      supabase
        .from('scan_runs')
        .select('*')
        .order('created_at', { ascending: false })
        .order('run_date', { ascending: false })
        .range(0, PAGE_SIZE - 1),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    ]);

    if (!scanResult.error && scanResult.data) {
      setScans(scanResult.data as ScanRun[]);
      setHasMore(scanResult.data.length === PAGE_SIZE);
    }
    if (!auditResult.error && auditResult.data) {
      setAuditLogs(auditResult.data as AuditLog[]);
    }
    setPage(0);
    setLoading(false);
  }, []);

  const loadMore = useCallback(async () => {
    const supabase = createClient();
    const nextPage = page + 1;
    const { data, error } = await supabase
      .from('scan_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .order('run_date', { ascending: false })
      .range(nextPage * PAGE_SIZE, (nextPage + 1) * PAGE_SIZE - 1);

    if (!error && data) {
      setScans((prev) => [...prev, ...(data as ScanRun[])]);
      setHasMore(data.length === PAGE_SIZE);
      setPage(nextPage);
    }
  }, [page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Enrich scans with trigger info
  const enriched = scans.map((scan) => {
    const { type, initiator } = inferTriggerType(scan, auditLogs);
    return { ...scan, _triggerType: type, _initiator: initiator };
  });

  // Filter
  const filtered = enriched.filter((scan) => {
    if (statusFilter !== 'all') {
      const s = scan.run_status ?? '';
      if (statusFilter === 'completed' && s !== 'completed' && s !== 'success') return false;
      if (statusFilter === 'partial' && s !== 'partial' && s !== 'warning') return false;
      if (statusFilter === 'failed' && s !== 'error' && s !== 'failed') return false;
      if (statusFilter === 'running' && s !== 'running') return false;
    }

    if (triggerFilter !== 'all' && scan._triggerType !== triggerFilter) return false;

    if (dateFrom && scan.run_date < dateFrom) return false;
    if (dateTo && scan.run_date > dateTo) return false;

    if (search) {
      const q = search.toLowerCase();
      const haystack = [
        scan._initiator,
        scan.run_date,
        scan.run_status,
        scan._triggerType,
        scan.run_time ?? '',
        ...(scan.chains_affected ?? []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  // KPI stats
  const total = enriched.length;
  const completed = enriched.filter(
    (s) => s.run_status === 'completed' || s.run_status === 'success'
  ).length;
  const failed = enriched.filter(
    (s) => s.run_status === 'error' || s.run_status === 'failed'
  ).length;
  const manual = enriched.filter((s) => s._triggerType === 'manual').length;
  const scheduled = enriched.filter((s) => s._triggerType === 'scheduled').length;
  const avgChains =
    enriched.length > 0
      ? Math.round(enriched.reduce((acc, s) => acc + (s.chains_scanned ?? 0), 0) / enriched.length)
      : 0;

  return (
    <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
              <Zap size={16} className="text-accent" />
            </div>
            <h1 className="text-xl font-bold text-foreground">Gatilhos de Varredura</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Trilha de auditoria completa — quem iniciou, quando, status e redes afetadas
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {[
          { label: 'Total', value: total, icon: <BarChart3 size={14} />, color: 'text-foreground' },
          {
            label: 'Completos',
            value: completed,
            icon: <CheckCircle2 size={14} />,
            color: 'text-success',
          },
          { label: 'Falhas', value: failed, icon: <XCircle size={14} />, color: 'text-danger' },
          { label: 'Manuais', value: manual, icon: <UserCheck size={14} />, color: 'text-accent' },
          {
            label: 'Agendados',
            value: scheduled,
            icon: <Calendar size={14} />,
            color: 'text-primary',
          },
          {
            label: 'Redes (média)',
            value: avgChains,
            icon: <ShoppingCart size={14} />,
            color: 'text-muted-foreground',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="card p-3 flex flex-col gap-1">
            <div className={`flex items-center gap-1.5 ${kpi.color}`}>
              {kpi.icon}
              <span className="text-xs font-medium text-muted-foreground">{kpi.label}</span>
            </div>
            <p className={`text-lg font-bold tabular-nums ${kpi.color}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-4 mb-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Buscar por iniciador, data, status"
              type="text"
              placeholder="Buscar por iniciador, data, status..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 text-foreground placeholder:text-muted-foreground"
            />
          </div>

          {/* Status filter */}
          <select
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="px-3 py-2 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 text-foreground"
          >
            <option value="all">Todos os status</option>
            <option value="completed">Completo</option>
            <option value="partial">Parcial</option>
            <option value="failed">Falhou</option>
            <option value="running">Executando</option>
          </select>

          {/* Trigger type filter */}
          <select
            aria-label="Filtrar por gatilho"
            value={triggerFilter}
            onChange={(e) => setTriggerFilter(e.target.value as TriggerFilter)}
            className="px-3 py-2 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 text-foreground"
          >
            <option value="all">Todos os gatilhos</option>
            <option value="manual">Manual</option>
            <option value="scheduled">Agendado</option>
            <option value="system">Sistema</option>
          </select>

          {/* Date range toggle */}
          <button
            aria-expanded={showFilters}
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              showFilters || dateFrom || dateTo
                ? 'bg-primary/10 text-primary border-primary/30'
                : 'bg-muted/50 text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            <Filter size={13} />
            Período
            {showFilters ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {showFilters && (
          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border flex-wrap">
            <div className="flex items-center gap-2">
              <label
                htmlFor="scan-triggers-de"
                className="text-xs text-muted-foreground whitespace-nowrap"
              >
                De:
              </label>
              <input
                id="scan-triggers-de"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-3 py-1.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 text-foreground"
              />
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="scan-triggers-ate"
                className="text-xs text-muted-foreground whitespace-nowrap"
              >
                Até:
              </label>
              <input
                id="scan-triggers-ate"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-3 py-1.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 text-foreground"
              />
            </div>
            {(dateFrom || dateTo) && (
              <button
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs text-muted-foreground hover:text-foreground underline"
              >
                Limpar datas
              </button>
            )}
          </div>
        )}
      </div>

      {/* Results count */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted-foreground">
          {loading
            ? 'Carregando...'
            : `${filtered.length} gatilho${filtered.length !== 1 ? 's' : ''} encontrado${filtered.length !== 1 ? 's' : ''}`}
        </p>
        {(search || statusFilter !== 'all' || triggerFilter !== 'all' || dateFrom || dateTo) && (
          <button
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setTriggerFilter('all');
              setDateFrom('');
              setDateTo('');
            }}
            className="text-xs text-primary hover:underline"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {/* Table header */}
        <div className="hidden md:grid grid-cols-[1fr_160px_140px_120px_100px_80px] gap-4 px-4 py-3 bg-muted/40 border-b border-border text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span>Iniciador / Tipo</span>
          <span>Data &amp; Hora</span>
          <span>Status</span>
          <span>Redes</span>
          <span>Produtos</span>
          <span></span>
        </div>

        {loading && scans.length === 0 ? (
          <div className="flex items-center justify-center py-16">
            <RefreshCw size={20} className="animate-spin text-primary mr-2" />
            <span className="text-sm text-muted-foreground">Carregando gatilhos...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Activity size={32} className="text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">Nenhum gatilho encontrado</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Tente ajustar os filtros</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filtered.map((scan) => {
              const isExpanded = expandedId === scan.id;
              const ago = timeAgo(scan.created_at ?? scan.run_date);

              return (
                <div key={scan.id} className="transition-colors hover:bg-muted/20">
                  {/* Main row */}
                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={clickOnKey}
                    aria-expanded={isExpanded}
                    className="grid grid-cols-1 md:grid-cols-[1fr_160px_140px_120px_100px_80px] gap-4 px-4 py-3.5 cursor-pointer items-center"
                    onClick={() => setExpandedId(isExpanded ? null : scan.id)}
                  >
                    {/* Initiator */}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                          scan._triggerType === 'manual'
                            ? 'bg-accent/10'
                            : scan._triggerType === 'scheduled'
                              ? 'bg-primary/10'
                              : 'bg-muted'
                        }`}
                      >
                        {scan._triggerType === 'manual' ? (
                          <User size={14} className="text-accent" />
                        ) : scan._triggerType === 'scheduled' ? (
                          <Calendar size={14} className="text-primary" />
                        ) : (
                          <Bot size={14} className="text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {scan._initiator}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <TriggerTypeBadge type={scan._triggerType} />
                          <span className="text-xs text-muted-foreground">{ago}</span>
                        </div>
                      </div>
                    </div>

                    {/* Date & time */}
                    <div className="hidden md:block">
                      <p className="text-sm text-foreground tabular-nums">
                        {new Date(scan.run_date).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                        })}
                      </p>
                      {scan.run_time && (
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {scan.run_time}
                        </p>
                      )}
                    </div>

                    {/* Status */}
                    <div className="hidden md:flex items-center">
                      <StatusBadge status={scan.run_status} />
                    </div>

                    {/* Chains */}
                    <div className="hidden md:flex items-center gap-1.5">
                      <ShoppingCart size={13} className="text-muted-foreground flex-shrink-0" />
                      <span className="text-sm tabular-nums text-foreground font-medium">
                        {scan.chains_scanned != null ? scan.chains_scanned : '—'}
                      </span>
                      <span className="text-xs text-muted-foreground">redes</span>
                    </div>

                    {/* Products */}
                    <div className="hidden md:flex items-center gap-1.5">
                      <Package size={13} className="text-muted-foreground flex-shrink-0" />
                      <span className="text-sm tabular-nums text-foreground font-medium">
                        {fmtNum(scan.products_found)}
                      </span>
                    </div>

                    {/* Expand toggle */}
                    <div className="hidden md:flex justify-end">
                      <button className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>

                    {/* Mobile summary */}
                    <div className="md:hidden flex items-center justify-between mt-1">
                      <StatusBadge status={scan.run_status} />
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <ShoppingCart size={11} /> {scan.chains_scanned ?? '—'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Package size={11} /> {fmtNum(scan.products_found)}
                        </span>
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </div>
                    </div>
                  </div>

                  {/* Expanded detail */}
                  {isExpanded && (
                    <ExpandedRow
                      scan={scan}
                      initiator={scan._initiator}
                      triggerType={scan._triggerType}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Load more */}
        {!loading && hasMore && filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-border flex justify-center">
            <button
              onClick={loadMore}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-muted/50 text-muted-foreground text-sm font-medium hover:bg-muted hover:text-foreground transition-colors"
            >
              <TrendingUp size={13} />
              Carregar mais
            </button>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 p-3 rounded-lg bg-muted/30 border border-border">
        <p className="text-xs font-semibold text-muted-foreground mb-2">Legenda de gatilhos</p>
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-1.5">
            <UserCheck size={12} className="text-accent" />
            <span className="text-xs text-muted-foreground">
              <strong className="text-foreground">Manual</strong> — disparado por um usuário via
              interface
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar size={12} className="text-primary" />
            <span className="text-xs text-muted-foreground">
              <strong className="text-foreground">Agendado</strong> — cron job automático
              (madrugada)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Bot size={12} className="text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              <strong className="text-foreground">Sistema</strong> — disparado internamente pelo
              backend
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
