'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  History,
  ToggleRight,
  Plus,
  Play,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  User,
  Clock,
  Filter,
  ChevronDown,
  Loader2,
  ShoppingCart,
  Package,
  ScanLine,
  AlertCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ── Types ─────────────────────────────────────────────────────
interface SystemLog {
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

type ActionFilter = 'all' | 'chain_toggled' | 'product_added' | 'scan_triggered' | 'scan_completed';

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
  { label: string; icon: React.ReactNode; color: string; bg: string; borderColor: string }
> = {
  chain_toggled: {
    label: 'Rede Alternada',
    icon: <ToggleRight size={13} />,
    color: 'text-accent',
    bg: 'bg-accent/10',
    borderColor: 'border-accent/20',
  },
  product_added: {
    label: 'Produto Adicionado',
    icon: <Plus size={13} />,
    color: 'text-success',
    bg: 'bg-success/10',
    borderColor: 'border-success/20',
  },
  scan_triggered: {
    label: 'Varredura Iniciada',
    icon: <Play size={13} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
    borderColor: 'border-primary/20',
  },
  scan_completed: {
    label: 'Varredura Concluída',
    icon: <CheckCircle2 size={13} />,
    color: 'text-success',
    bg: 'bg-success/10',
    borderColor: 'border-success/20',
  },
};

const FILTER_OPTIONS: { value: ActionFilter; label: string; icon: React.ReactNode }[] = [
  { value: 'all', label: 'Todos', icon: <Filter size={13} /> },
  { value: 'chain_toggled', label: 'Redes', icon: <ShoppingCart size={13} /> },
  { value: 'product_added', label: 'Produtos', icon: <Package size={13} /> },
  { value: 'scan_triggered', label: 'Varreduras', icon: <ScanLine size={13} /> },
  { value: 'scan_completed', label: 'Resultados', icon: <CheckCircle2 size={13} /> },
];

const SYSTEM_ACTIONS = ['chain_toggled', 'product_added', 'scan_triggered', 'scan_completed'];

// ── Detail renderer ───────────────────────────────────────────
function LogDetails({
  action,
  details,
}: {
  action: string;
  details: Record<string, unknown> | null;
}) {
  if (!details) return null;

  if (action === 'chain_toggled') {
    const name = details.chain_name as string | undefined;
    const enabled = details.enabled as boolean | undefined;
    return (
      <span className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{name ?? 'Rede'}</span>
        {' → '}
        {enabled ? (
          <span className="text-success font-medium">Ativada</span>
        ) : (
          <span className="text-danger font-medium">Desativada</span>
        )}
      </span>
    );
  }

  if (action === 'product_added') {
    const name = details.product_name as string | undefined;
    const ean = details.ean as string | undefined;
    const category = details.category as string | undefined;
    return (
      <span className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{name ?? 'Produto'}</span>
        {ean && <span className="ml-1 text-muted-foreground">EAN {ean}</span>}
        {category && <span className="ml-1 text-muted-foreground">· {category}</span>}
      </span>
    );
  }

  if (action === 'scan_triggered') {
    const mode = details.mode as string | undefined;
    return (
      <span className="text-xs text-muted-foreground">
        Modo:{' '}
        <span className="font-medium text-foreground">
          {mode === 'manual' ? 'Manual' : 'Agendado'}
        </span>
      </span>
    );
  }

  if (action === 'scan_completed') {
    const products = details.products_scanned as number | undefined;
    const changes = details.price_changes as number | undefined;
    const status = details.status as string | undefined;
    return (
      <span className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
        {status === 'error' ? (
          <span className="text-danger font-medium flex items-center gap-1">
            <XCircle size={11} /> Falha
          </span>
        ) : (
          <span className="text-success font-medium flex items-center gap-1">
            <CheckCircle2 size={11} /> Sucesso
          </span>
        )}
        {products != null && <span>{products.toLocaleString('pt-BR')} produtos</span>}
        {changes != null && <span>{changes.toLocaleString('pt-BR')} mudanças de preço</span>}
      </span>
    );
  }

  // Fallback: show key-value pairs
  return (
    <span className="text-xs text-muted-foreground">
      {Object.entries(details)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · ')}
    </span>
  );
}

// ── Page wrapper ──────────────────────────────────────────────
export default function HistoricoSistemaPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <HistoricoSistemaContent />
      </RoleGuard>
    </AppLayout>
  );
}

// ── Main content ──────────────────────────────────────────────
function HistoricoSistemaContent() {
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [userSearch, setUserSearch] = useState('');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const loadLogs = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const supabase = createClient();
        let query = supabase
          .from('audit_logs')
          .select('*')
          .in('action', SYSTEM_ACTIONS)
          .order('created_at', { ascending: false })
          .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

        if (actionFilter !== 'all') {
          query = query.eq('action', actionFilter);
        }

        const { data, error } = await query;
        if (!error && data) {
          if (page === 0) {
            setLogs(data as SystemLog[]);
          } else {
            setLogs((prev) => [...prev, ...(data as SystemLog[])]);
          }
        }
      } catch {
        // silently fail
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [actionFilter, page]
  );

  useEffect(() => {
    setPage(0);
    setLogs([]);
  }, [actionFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filteredLogs = userSearch
    ? logs.filter(
        (l) =>
          (l.user_name && l.user_name.toLowerCase().includes(userSearch.toLowerCase())) ||
          (l.user_email && l.user_email.toLowerCase().includes(userSearch.toLowerCase()))
      )
    : logs;

  // ── Stats ─────────────────────────────────────────────────
  const stats = {
    chain_toggled: logs.filter((l) => l.action === 'chain_toggled').length,
    product_added: logs.filter((l) => l.action === 'product_added').length,
    scan_triggered: logs.filter((l) => l.action === 'scan_triggered').length,
    scan_completed: logs.filter((l) => l.action === 'scan_completed').length,
  };

  const currentFilter = FILTER_OPTIONS.find((f) => f.value === actionFilter)!;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <History size={22} className="text-primary" />
            <h1 className="page-title">Histórico do Sistema</h1>
            <span className="flex items-center gap-1 text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
              Admin
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Rastreamento de todas as alterações do sistema com timestamps e atribuição de usuário.
          </p>
        </div>
        <button
          onClick={() => loadLogs(true)}
          disabled={refreshing}
          className="btn-ghost flex items-center gap-2 text-sm"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            key: 'chain_toggled',
            label: 'Redes Alternadas',
            icon: <ShoppingCart size={15} />,
            color: 'text-accent',
            bg: 'bg-accent/10',
          },
          {
            key: 'product_added',
            label: 'Produtos Adicionados',
            icon: <Package size={15} />,
            color: 'text-success',
            bg: 'bg-success/10',
          },
          {
            key: 'scan_triggered',
            label: 'Varreduras Iniciadas',
            icon: <Play size={15} />,
            color: 'text-primary',
            bg: 'bg-primary/10',
          },
          {
            key: 'scan_completed',
            label: 'Varreduras Concluídas',
            icon: <CheckCircle2 size={15} />,
            color: 'text-success',
            bg: 'bg-success/10',
          },
        ].map((s) => (
          <div key={s.key} className="card p-4 flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-lg ${s.bg} flex items-center justify-center ${s.color} flex-shrink-0`}
            >
              {s.icon}
            </div>
            <div>
              <div className={`text-xl font-bold ${s.color}`}>
                {stats[s.key as keyof typeof stats]}
              </div>
              <div className="text-xs text-muted-foreground leading-tight">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Action filter */}
          <div className="relative">
            <button
              aria-expanded={showFilterDropdown}
              onClick={() => setShowFilterDropdown((v) => !v)}
              className="flex items-center gap-2 text-sm border border-border rounded-lg px-3 py-2 bg-card hover:bg-muted transition-colors"
            >
              {currentFilter.icon}
              <span>{currentFilter.label}</span>
              <ChevronDown size={13} className="text-muted-foreground" />
            </button>
            {showFilterDropdown && (
              <div className="absolute top-full mt-1 left-0 z-20 bg-card border border-border rounded-xl shadow-lg py-1 min-w-[160px]">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setActionFilter(opt.value);
                      setShowFilterDropdown(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors ${
                      actionFilter === opt.value ? 'text-primary font-medium' : 'text-foreground'
                    }`}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* User search */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Filtrar por usuário"
              type="text"
              placeholder="Filtrar por usuário..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <span className="text-xs text-muted-foreground ml-auto">
            {filteredLogs.length} {filteredLogs.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>
      </div>

      {/* Log table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
            <Loader2 size={18} className="animate-spin text-primary" />
            <span className="text-sm">Carregando histórico...</span>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            <AlertCircle size={32} className="text-muted-foreground/40" />
            <p className="text-sm">Nenhum registro encontrado.</p>
            <p className="text-xs text-muted-foreground/60">
              As ações do sistema aparecerão aqui conforme forem realizadas.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Ação
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Detalhes
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Usuário
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Timestamp
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredLogs.map((log) => {
                    const meta = ACTION_META[log.action];
                    return (
                      <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          {meta ? (
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${meta.color} ${meta.bg} ${meta.borderColor}`}
                            >
                              {meta.icon}
                              {meta.label}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">{log.action}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <LogDetails action={log.action} details={log.details} />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                              <User size={11} className="text-primary" />
                            </div>
                            <div>
                              <div className="text-xs font-medium text-foreground leading-tight">
                                {log.user_name ?? 'Desconhecido'}
                              </div>
                              {log.user_email && (
                                <div className="text-xs text-muted-foreground">
                                  {log.user_email}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Clock size={11} className="text-muted-foreground flex-shrink-0" />
                            <div>
                              <div className="text-xs text-foreground">
                                {formatTimestamp(log.created_at)}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {timeAgo(log.created_at)}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-border">
              {filteredLogs.map((log) => {
                const meta = ACTION_META[log.action];
                return (
                  <div key={log.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {meta ? (
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${meta.color} ${meta.bg} ${meta.borderColor}`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">{log.action}</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {timeAgo(log.created_at)}
                      </span>
                    </div>
                    <LogDetails action={log.action} details={log.details} />
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <User size={11} />
                      <span>{log.user_name ?? log.user_email ?? 'Desconhecido'}</span>
                      <span>·</span>
                      <span>{formatTimestamp(log.created_at)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Load more */}
            {filteredLogs.length >= PAGE_SIZE && !userSearch && (
              <div className="p-4 border-t border-border flex justify-center">
                <button
                  onClick={() => setPage((p) => p + 1)}
                  className="btn-ghost text-sm flex items-center gap-2"
                >
                  <ChevronDown size={14} />
                  Carregar mais
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
