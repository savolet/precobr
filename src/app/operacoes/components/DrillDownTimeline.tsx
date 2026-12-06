'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ChevronDown,
  ChevronUp,
  Package,
  RefreshCw,
  Filter,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

import { clickOnKey } from '@/lib/a11y';
interface ScanEvent {
  id: string;
  run_date: string;
  run_time: string | null;
  run_status: string | null;
  chains_scanned: number | null;
  products_found: number | null;
  new_products: number | null;
  price_changes: number | null;
  avg_inflation: number | null;
  created_at: string | null;
}

interface DrillDownTimelineProps {
  timeRange: '7d' | '30d' | '90d';
  selectedChain: string | null;
  onChainSelect: (chain: string | null) => void;
}

const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };
const PAGE_SIZE = 15;

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtNum(n: number | null | undefined) {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR');
}

function fmtPct(n: number | null | undefined) {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function StatusBadge({ status }: { status: string | null }) {
  if (status === 'completed' || status === 'success')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={10} />
        Sucesso
      </span>
    );
  if (status === 'partial' || status === 'warning')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={10} />
        Parcial
      </span>
    );
  if (status === 'error' || status === 'failed')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={10} />
        Erro
      </span>
    );
  if (status === 'running')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
        <RefreshCw size={10} className="animate-spin" />
        Executando
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
      <Clock size={10} />
      Pendente
    </span>
  );
}

function StatusDot({ status }: { status: string | null }) {
  if (status === 'completed' || status === 'success')
    return (
      <div className="w-3 h-3 rounded-full bg-success ring-2 ring-success/30 flex-shrink-0 mt-1" />
    );
  if (status === 'partial' || status === 'warning')
    return (
      <div className="w-3 h-3 rounded-full bg-warning ring-2 ring-warning/30 flex-shrink-0 mt-1" />
    );
  if (status === 'error' || status === 'failed')
    return (
      <div className="w-3 h-3 rounded-full bg-danger ring-2 ring-danger/30 flex-shrink-0 mt-1" />
    );
  if (status === 'running')
    return (
      <div className="w-3 h-3 rounded-full bg-primary ring-2 ring-primary/30 animate-pulse flex-shrink-0 mt-1" />
    );
  return <div className="w-3 h-3 rounded-full bg-muted-foreground/30 flex-shrink-0 mt-1" />;
}

type FilterStatus = 'all' | 'success' | 'partial' | 'error';

export default function DrillDownTimeline({ timeRange }: DrillDownTimelineProps) {
  const [scans, setScans] = useState<ScanEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');

  const loadScans = useCallback(
    async (pageNum: number, replace = false) => {
      setLoading(true);
      const supabase = createClient();
      const days = RANGE_DAYS[timeRange];
      const since = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

      let query = supabase
        .from('scan_runs')
        .select('*')
        .gte('run_date', since)
        .order('run_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(pageNum * PAGE_SIZE, (pageNum + 1) * PAGE_SIZE - 1);

      if (filterStatus === 'success') query = query.in('run_status', ['completed', 'success']);
      else if (filterStatus === 'partial') query = query.in('run_status', ['partial', 'warning']);
      else if (filterStatus === 'error') query = query.in('run_status', ['error', 'failed']);

      const { data, error } = await query;
      if (!error && data) {
        setScans((prev) => (replace ? data : [...prev, ...data]));
        setHasMore(data.length === PAGE_SIZE);
      }
      setLoading(false);
    },
    [timeRange, filterStatus]
  );

  useEffect(() => {
    setPage(0);
    loadScans(0, true);
  }, [loadScans]);

  function loadMore() {
    const next = page + 1;
    setPage(next);
    loadScans(next);
  }

  const FILTER_OPTIONS: { value: FilterStatus; label: string; color: string }[] = [
    { value: 'all', label: 'Todos', color: 'text-foreground' },
    { value: 'success', label: 'Sucesso', color: 'text-success' },
    { value: 'partial', label: 'Parcial', color: 'text-warning' },
    { value: 'error', label: 'Erro', color: 'text-danger' },
  ];

  return (
    <div className="card p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-sm font-bold text-foreground">Linha do Tempo Detalhada</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Clique em qualquer evento para expandir detalhes · {scans.length} eventos carregados
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Filter size={13} className="text-muted-foreground" />
          <div className="flex items-center bg-muted rounded-lg p-0.5 border border-border">
            {FILTER_OPTIONS.map((f) => (
              <button
                key={f.value}
                onClick={() => {
                  setFilterStatus(f.value);
                  setPage(0);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                  filterStatus === f.value
                    ? `bg-background shadow-sm border border-border ${f.color}`
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && scans.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex gap-4 animate-pulse">
              <div className="w-3 h-3 rounded-full bg-muted mt-1 flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-muted rounded w-1/3" />
                <div className="h-3 bg-muted rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : scans.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
          <Clock size={28} className="opacity-30" />
          <p className="text-sm">Nenhuma varredura encontrada para este período</p>
        </div>
      ) : (
        <div className="relative">
          {/* Vertical line */}
          <div className="absolute left-[5px] top-2 bottom-2 w-px bg-border" />

          <div className="space-y-1 pl-6">
            {scans.map((scan) => {
              const isExpanded = expandedId === scan.id;
              return (
                <div key={scan.id} className="relative">
                  {/* Dot */}
                  <div className="absolute -left-6 top-3">
                    <StatusDot status={scan.run_status} />
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={clickOnKey}
                    aria-expanded={isExpanded}
                    className={`rounded-xl border transition-all cursor-pointer ${
                      isExpanded
                        ? 'border-primary/30 bg-primary/5 shadow-sm'
                        : 'border-border hover:border-border/80 hover:bg-muted/30'
                    }`}
                    onClick={() => setExpandedId(isExpanded ? null : scan.id)}
                  >
                    {/* Collapsed row */}
                    <div className="flex items-center gap-3 px-4 py-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-foreground">
                            {fmtDate(scan.run_date)}
                          </span>
                          {scan.run_time && (
                            <span className="text-xs text-muted-foreground">{scan.run_time}</span>
                          )}
                          <StatusBadge status={scan.run_status} />
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Package size={10} />
                            {fmtNum(scan.products_found)} produtos
                          </span>
                          {scan.chains_scanned != null && <span>{scan.chains_scanned} redes</span>}
                          {scan.avg_inflation != null && (
                            <span
                              className={scan.avg_inflation > 0 ? 'text-danger' : 'text-success'}
                            >
                              {fmtPct(scan.avg_inflation)} inflação
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex-shrink-0 text-muted-foreground">
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </div>
                    </div>

                    {/* Expanded detail */}
                    {isExpanded && (
                      <div className="px-4 pb-4 border-t border-border/50 pt-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {[
                            { label: 'Produtos encontrados', value: fmtNum(scan.products_found) },
                            { label: 'Novos produtos', value: fmtNum(scan.new_products) },
                            { label: 'Mudanças de preço', value: fmtNum(scan.price_changes) },
                            { label: 'Inflação média', value: fmtPct(scan.avg_inflation) },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="bg-background rounded-lg p-2.5 border border-border"
                            >
                              <p className="text-xs text-muted-foreground mb-0.5">{item.label}</p>
                              <p className="text-sm font-bold text-foreground tabular-nums">
                                {item.value}
                              </p>
                            </div>
                          ))}
                        </div>

                        {/* Failure note for error scans */}
                        {(scan.run_status === 'error' || scan.run_status === 'failed') && (
                          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-danger/5 border border-danger/20">
                            <XCircle size={13} className="text-danger flex-shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-semibold text-danger">
                                Varredura com erro
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Verifique os logs do sistema para detalhes do erro. Possíveis
                                causas: timeout de rede, mudança na estrutura do site, ou bloqueio
                                por rate limiting.
                              </p>
                            </div>
                          </div>
                        )}

                        {(scan.run_status === 'partial' || scan.run_status === 'warning') && (
                          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-warning/5 border border-warning/20">
                            <AlertTriangle
                              size={13}
                              className="text-warning flex-shrink-0 mt-0.5"
                            />
                            <div>
                              <p className="text-xs font-semibold text-warning">
                                Varredura parcial
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Algumas redes ou categorias não foram completamente varridas. Dados
                                podem estar incompletos para este período.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className="mt-4 flex justify-center pl-6">
              <button
                onClick={loadMore}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-muted text-muted-foreground text-xs font-semibold hover:bg-muted/80 transition-colors disabled:opacity-50"
              >
                {loading ? (
                  <RefreshCw size={12} className="animate-spin" />
                ) : (
                  <ChevronDown size={12} />
                )}
                Carregar mais
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
