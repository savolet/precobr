'use client';

import React, { useEffect, useState, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Package,
  TrendingUp,
  Zap,
  Calendar,
  ChevronDown,
  ChevronUp,
  BarChart3,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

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
}

interface ScanStats {
  total: number;
  completed: number;
  partial: number;
  failed: number;
  avgProducts: number;
  avgInflation: number;
}

// ── Helpers ───────────────────────────────────────────────────
function fmtDate(d: string): string {
  return new Date(d).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR');
}

function fmtPct(n: number | null | undefined): string {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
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

function StatusBadge({ status }: { status: string | null }) {
  if (status === 'completed' || status === 'success') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={11} />
        Completo
      </span>
    );
  }
  if (status === 'partial' || status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={11} />
        Parcial
      </span>
    );
  }
  if (status === 'error' || status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={11} />
        Erro
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
        <RefreshCw size={11} className="animate-spin" />
        Em execução
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
      <Clock size={11} />
      Pendente
    </span>
  );
}

function StatusDot({ status }: { status: string | null }) {
  if (status === 'completed' || status === 'success')
    return <div className="w-3 h-3 rounded-full bg-success ring-2 ring-success/30 flex-shrink-0" />;
  if (status === 'partial' || status === 'warning')
    return <div className="w-3 h-3 rounded-full bg-warning ring-2 ring-warning/30 flex-shrink-0" />;
  if (status === 'error' || status === 'failed')
    return <div className="w-3 h-3 rounded-full bg-danger ring-2 ring-danger/30 flex-shrink-0" />;
  if (status === 'running')
    return (
      <div className="w-3 h-3 rounded-full bg-primary ring-2 ring-primary/30 animate-pulse flex-shrink-0" />
    );
  return <div className="w-3 h-3 rounded-full bg-muted-foreground/40 flex-shrink-0" />;
}

// ── Main Page ─────────────────────────────────────────────────
export default function ScanTimelinePage() {
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 20;

  const loadScans = useCallback(async (pageNum: number, replace = false) => {
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from('scan_runs')
      .select('*')
      .order('run_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(pageNum * PAGE_SIZE, (pageNum + 1) * PAGE_SIZE - 1);

    if (!error && data) {
      setScans((prev) => (replace ? data : [...prev, ...data]));
      setHasMore(data.length === PAGE_SIZE);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadScans(0, true);
  }, [loadScans]);

  function loadMore() {
    const next = page + 1;
    setPage(next);
    loadScans(next);
  }

  // Compute stats from loaded scans
  const stats: ScanStats = {
    total: scans.length,
    completed: scans.filter((s) => s.run_status === 'completed' || s.run_status === 'success')
      .length,
    partial: scans.filter((s) => s.run_status === 'partial' || s.run_status === 'warning').length,
    failed: scans.filter((s) => s.run_status === 'error' || s.run_status === 'failed').length,
    avgProducts:
      scans.length > 0
        ? Math.round(scans.reduce((s, r) => s + (r.products_found ?? 0), 0) / scans.length)
        : 0,
    avgInflation:
      scans.length > 0 ? scans.reduce((s, r) => s + (r.avg_inflation ?? 0), 0) / scans.length : 0,
  };

  const latestScan = scans[0] ?? null;

  return (
    <AppLayout>
      <RoleGuard minRole="viewer">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <RefreshCw size={16} className="text-primary" />
                </div>
                <h1 className="text-xl font-bold text-foreground">Linha do Tempo de Varreduras</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Histórico completo de todas as varreduras de preços realizadas pelo sistema
              </p>
            </div>
            <button
              onClick={() => {
                setPage(0);
                loadScans(0, true);
              }}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>
          </div>

          {/* Stats strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            {[
              {
                label: 'Total',
                value: stats.total,
                icon: <BarChart3 size={14} />,
                color: 'text-foreground',
              },
              {
                label: 'Completos',
                value: stats.completed,
                icon: <CheckCircle2 size={14} />,
                color: 'text-success',
              },
              {
                label: 'Parciais',
                value: stats.partial,
                icon: <AlertTriangle size={14} />,
                color: 'text-warning',
              },
              {
                label: 'Com erro',
                value: stats.failed,
                icon: <XCircle size={14} />,
                color: 'text-danger',
              },
              {
                label: 'Média produtos',
                value: fmtNum(stats.avgProducts),
                icon: <Package size={14} />,
                color: 'text-primary',
              },
              {
                label: 'Inflação média',
                value: fmtPct(stats.avgInflation),
                icon: <TrendingUp size={14} />,
                color: stats.avgInflation > 0 ? 'text-danger' : 'text-success',
              },
            ].map((stat) => (
              <div key={stat.label} className="card p-3 flex flex-col gap-1">
                <div className={`flex items-center gap-1.5 ${stat.color}`}>
                  {stat.icon}
                  <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
                </div>
                <p className={`text-lg font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Latest scan highlight */}
          {latestScan && (
            <div className="card p-4 mb-6 border-l-4 border-l-primary bg-primary/5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Zap size={14} className="text-primary" />
                  <span className="text-sm font-semibold text-primary">Última Varredura</span>
                </div>
                <StatusBadge status={latestScan.run_status} />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground">Data</p>
                  <p className="text-sm font-bold text-foreground">
                    {fmtDate(latestScan.run_date)}
                  </p>
                  <p className="text-xs text-muted-foreground">{latestScan.run_time ?? ''}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Produtos encontrados</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {fmtNum(latestScan.products_found)}
                  </p>
                  <p className="text-xs text-success">+{fmtNum(latestScan.new_products)} novos</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Mudanças de preço</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {fmtNum(latestScan.price_changes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Inflação média</p>
                  <p
                    className={`text-sm font-bold tabular-nums ${(latestScan.avg_inflation ?? 0) > 0 ? 'text-danger' : 'text-success'}`}
                  >
                    {fmtPct(latestScan.avg_inflation)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Timeline */}
          <div className="card p-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-2">
              <Calendar size={15} className="text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Histórico de Varreduras</h2>
              <span className="ml-auto text-xs text-muted-foreground">
                {scans.length} registros carregados
              </span>
            </div>

            {loading && scans.length === 0 ? (
              <div className="p-6 flex flex-col gap-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex gap-4 items-start">
                    <div className="w-3 h-3 rounded-full bg-muted animate-pulse mt-1.5 flex-shrink-0" />
                    <div className="flex-1 h-16 bg-muted animate-pulse rounded-lg" />
                  </div>
                ))}
              </div>
            ) : scans.length === 0 ? (
              <div className="p-12 text-center">
                <RefreshCw size={32} className="text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">Nenhuma varredura registrada ainda</p>
              </div>
            ) : (
              <div className="relative">
                {/* Vertical line */}
                <div className="absolute left-[28px] top-0 bottom-0 w-px bg-border" />

                <div className="divide-y divide-border">
                  {scans.map((scan) => {
                    const isExpanded = expandedId === scan.id;
                    return (
                      <div
                        key={scan.id}
                        className="relative pl-12 pr-5 py-4 hover:bg-muted/30 transition-colors"
                      >
                        {/* Dot on timeline */}
                        <div className="absolute left-[22px] top-5">
                          <StatusDot status={scan.run_status} />
                        </div>

                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-3 flex-wrap">
                              <span className="text-sm font-semibold text-foreground">
                                {fmtDate(scan.run_date)}
                              </span>
                              {scan.run_time && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  {scan.run_time}
                                </span>
                              )}
                              <StatusBadge status={scan.run_status} />
                              <span className="text-xs text-muted-foreground ml-auto">
                                {scan.created_at ? timeAgo(scan.created_at) : ''}
                              </span>
                            </div>

                            {/* Metrics row */}
                            <div className="flex items-center gap-5 mt-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Package size={12} />
                                <span className="tabular-nums font-medium text-foreground">
                                  {fmtNum(scan.products_found)}
                                </span>
                                <span>produtos</span>
                                {(scan.new_products ?? 0) > 0 && (
                                  <span className="text-success font-medium">
                                    +{fmtNum(scan.new_products)} novos
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <TrendingUp size={12} />
                                <span className="tabular-nums font-medium text-foreground">
                                  {fmtNum(scan.price_changes)}
                                </span>
                                <span>mudanças</span>
                              </div>
                              {scan.avg_inflation != null && (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <BarChart3 size={12} />
                                  <span
                                    className={`tabular-nums font-medium ${scan.avg_inflation > 0 ? 'text-danger' : 'text-success'}`}
                                  >
                                    {fmtPct(scan.avg_inflation)}
                                  </span>
                                  <span>inflação</span>
                                </div>
                              )}
                              {scan.chains_scanned != null && (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <Zap size={12} />
                                  <span className="tabular-nums font-medium text-foreground">
                                    {scan.chains_scanned}
                                  </span>
                                  <span>redes</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <button
                            onClick={() => setExpandedId(isExpanded ? null : scan.id)}
                            className="flex-shrink-0 p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
                          >
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        </div>

                        {/* Expanded detail */}
                        {isExpanded && (
                          <div className="mt-3 p-3 rounded-xl bg-muted/50 border border-border grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">
                                ID da varredura
                              </p>
                              <p className="text-xs font-mono text-foreground truncate">
                                {scan.id}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Redes varridas</p>
                              <p className="text-sm font-bold text-foreground">
                                {fmtNum(scan.chains_scanned)}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Novos produtos</p>
                              <p className="text-sm font-bold text-success">
                                {fmtNum(scan.new_products)}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">
                                Mudanças de preço
                              </p>
                              <p className="text-sm font-bold text-foreground">
                                {fmtNum(scan.price_changes)}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Load more */}
                {hasMore && (
                  <div className="p-4 border-t border-border text-center">
                    <button
                      onClick={loadMore}
                      disabled={loading}
                      className="px-5 py-2 rounded-lg bg-muted text-sm font-medium text-foreground hover:bg-muted/80 transition-colors disabled:opacity-50 flex items-center gap-2 mx-auto"
                    >
                      {loading ? <RefreshCw size={13} className="animate-spin" /> : null}
                      Carregar mais
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
