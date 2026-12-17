'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { formatSignedPct } from '@/lib/formatPct';
import {
  AlertTriangle,
  Zap,
  TrendingUp,
  Minus,
  CheckCircle2,
  Eye,
  XCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import type { AnomalySeverity, AnomalyStatus, TimeRange } from '../page';

interface AnomalyRow {
  id: string;
  detected_at: string;
  current_price: number;
  baseline_price: number;
  seasonal_expected_price: number | null;
  pct_deviation: number;
  z_score: number | null;
  severity: AnomalySeverity;
  anomaly_status: AnomalyStatus;
  detection_method: string;
  notes: string | null;
  products: { name: string; category: string | null; unit: string | null } | null;
  supermarket_chains: { name: string; short_name: string; color: string } | null;
}

interface AnomalyTableProps {
  timeRange: TimeRange;
  severityFilter: AnomalySeverity | 'all';
  statusFilter: AnomalyStatus | 'all';
  chainFilter: string | null;
  refreshKey: number;
  onRefresh: () => void;
}

const DAYS: Record<TimeRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

const SEVERITY_CONFIG: Record<
  AnomalySeverity,
  { label: string; icon: React.ReactNode; badge: string }
> = {
  critical: { label: 'Crítica', icon: <Zap size={13} />, badge: 'bg-danger/10 text-danger' },
  high: {
    label: 'Alta',
    icon: <AlertTriangle size={13} />,
    badge: 'bg-orange-500/10 text-orange-500',
  },
  medium: { label: 'Média', icon: <TrendingUp size={13} />, badge: 'bg-warning/10 text-warning' },
  low: { label: 'Baixa', icon: <Minus size={13} />, badge: 'bg-muted text-muted-foreground' },
};

const STATUS_CONFIG: Record<
  AnomalyStatus,
  { label: string; icon: React.ReactNode; badge: string }
> = {
  open: { label: 'Aberto', icon: <AlertCircle size={13} />, badge: 'bg-danger/10 text-danger' },
  reviewed: { label: 'Revisado', icon: <Eye size={13} />, badge: 'bg-primary/10 text-primary' },
  confirmed: {
    label: 'Confirmado',
    icon: <CheckCircle2 size={13} />,
    badge: 'bg-success/10 text-success',
  },
  dismissed: {
    label: 'Descartado',
    icon: <XCircle size={13} />,
    badge: 'bg-muted text-muted-foreground',
  },
};

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function AnomalyTable({
  timeRange,
  severityFilter,
  statusFilter,
  chainFilter,
  refreshKey,
  onRefresh,
}: AnomalyTableProps) {
  const supabase = createClient();
  const [rows, setRows] = useState<AnomalyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const since = new Date();
    since.setDate(since.getDate() - DAYS[timeRange]);

    // paginado: uma resposta do PostgREST é limitada a ~1000 linhas (90 dias já passa de 500)
    const buildPage = (from: number, to: number) => {
      let query = supabase
        .from('anomaly_detections')
        .select(
          'id, detected_at, current_price, baseline_price, seasonal_expected_price, pct_deviation, z_score, severity, anomaly_status, detection_method, notes, products(name, category, unit), supermarket_chains(name, short_name, color)'
        )
        .neq('detection_method', 'demo_seed')
        .gte('detected_at', since.toISOString())
        .order('detected_at', { ascending: false })
        .order('id', { ascending: true });

      if (severityFilter !== 'all') query = query.eq('severity', severityFilter);
      if (statusFilter !== 'all') query = query.eq('anomaly_status', statusFilter);
      if (chainFilter) query = query.eq('chain_id', chainFilter);
      return query.range(from, to);
    };

    try {
      const data = await fetchAllRows<AnomalyRow>(
        buildPage as unknown as (
          from: number,
          to: number
        ) => PromiseLike<{
          data: AnomalyRow[] | null;
          error: { message: string } | null;
        }>
      );
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar anomalias');
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey re-creates the callback on purpose (realtime refresh trigger)
  }, [timeRange, severityFilter, statusFilter, chainFilter, refreshKey, supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: string, newStatus: AnomalyStatus) => {
    setUpdatingId(id);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error: updateError } = await supabase
      .from('anomaly_detections')
      .update({
        anomaly_status: newStatus,
        reviewed_at: new Date().toISOString(),
        reviewed_by: user?.id ?? null,
      })
      .eq('id', id);
    setUpdatingId(null);
    if (updateError) {
      // An RLS denial used to look like success: the list refreshed and nothing had changed.
      toast.error(`Não foi possível atualizar a anomalia: ${updateError.message}`);
      return;
    }
    onRefresh();
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-8 flex items-center justify-center gap-2 text-muted-foreground"
      >
        <Loader2 size={18} className="animate-spin" />
        <span className="text-sm">Carregando anomalias…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="card p-6 flex items-center gap-2 text-danger text-sm">
        <AlertCircle size={16} />
        <span>{error}</span>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="card p-10 text-center">
        <CheckCircle2 size={32} className="text-success mx-auto mb-3" />
        <p className="font-semibold text-foreground">Nenhuma anomalia encontrada</p>
        <p className="text-sm text-muted-foreground mt-1">
          Todos os preços estão dentro dos padrões esperados para os filtros selecionados.
        </p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <h3 className="font-semibold text-foreground text-sm">
          Anomalias Detectadas
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            ({rows.length} resultado{rows.length !== 1 ? 's' : ''})
          </span>
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th scope="col" className="text-left px-4 py-3 metric-label font-medium">
                Produto / Rede
              </th>
              <th scope="col" className="text-right px-4 py-3 metric-label font-medium">
                Preço Atual
              </th>
              <th scope="col" className="text-right px-4 py-3 metric-label font-medium">
                Baseline
              </th>
              <th scope="col" className="text-right px-4 py-3 metric-label font-medium">
                Desvio
              </th>
              <th scope="col" className="text-right px-4 py-3 metric-label font-medium">
                Z-Score
              </th>
              <th scope="col" className="text-center px-4 py-3 metric-label font-medium">
                Severidade
              </th>
              <th scope="col" className="text-center px-4 py-3 metric-label font-medium">
                Status
              </th>
              <th scope="col" className="text-center px-4 py-3 metric-label font-medium">
                Ações
              </th>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const sev = SEVERITY_CONFIG[row.severity];
              const sta = STATUS_CONFIG[row.anomaly_status];
              const isExpanded = expandedId === row.id;
              const isUpdating = updatingId === row.id;
              const chain = Array.isArray(row.supermarket_chains)
                ? row.supermarket_chains[0]
                : row.supermarket_chains;
              const product = Array.isArray(row.products) ? row.products[0] : row.products;

              return (
                <React.Fragment key={row.id}>
                  <tr
                    className={`border-b border-border/50 hover:bg-muted/20 transition-colors duration-100 cursor-pointer ${isExpanded ? 'bg-muted/20' : ''}`}
                    onClick={() => setExpandedId(isExpanded ? null : row.id)}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground truncate max-w-[200px]">
                        {product?.name ?? '—'}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {chain?.color && (
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: chain.color }}
                          />
                        )}
                        <span className="text-xs text-muted-foreground">{chain?.name ?? '—'}</span>
                        {product?.category && (
                          <span className="text-xs text-muted-foreground">
                            · {product.category}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground tabular-nums">
                      {fmt(row.current_price)}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                      {fmt(row.baseline_price)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`font-bold tabular-nums ${row.pct_deviation > 30 ? 'text-danger' : row.pct_deviation > 15 ? 'text-warning' : 'text-foreground'}`}
                      >
                        {formatSignedPct(Number(row.pct_deviation))}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                      {row.z_score != null ? Number(row.z_score).toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sev.badge}`}
                      >
                        {sev.icon}
                        {sev.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sta.badge}`}
                      >
                        {sta.icon}
                        {sta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                      {isUpdating ? (
                        <Loader2 size={14} className="animate-spin text-muted-foreground mx-auto" />
                      ) : (
                        <div className="flex items-center justify-center gap-1">
                          {row.anomaly_status === 'open' && (
                            <>
                              <button
                                onClick={() => updateStatus(row.id, 'reviewed')}
                                className="p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors"
                                title="Marcar como revisado"
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                onClick={() => updateStatus(row.id, 'confirmed')}
                                className="p-1.5 rounded-md hover:bg-success/10 text-muted-foreground hover:text-success transition-colors"
                                title="Confirmar anomalia"
                              >
                                <CheckCircle2 size={13} />
                              </button>
                              <button
                                onClick={() => updateStatus(row.id, 'dismissed')}
                                className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                title="Descartar"
                              >
                                <XCircle size={13} />
                              </button>
                            </>
                          )}
                          {row.anomaly_status === 'reviewed' && (
                            <button
                              onClick={() => updateStatus(row.id, 'confirmed')}
                              className="p-1.5 rounded-md hover:bg-success/10 text-muted-foreground hover:text-success transition-colors"
                              title="Confirmar anomalia"
                            >
                              <CheckCircle2 size={13} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-muted/10 border-b border-border/50">
                      <td colSpan={9} className="px-6 py-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                          <div>
                            <p className="metric-label mb-1">Detectado em</p>
                            <p className="text-foreground font-medium">
                              {new Date(row.detected_at).toLocaleString('pt-BR')}
                            </p>
                          </div>
                          <div>
                            <p className="metric-label mb-1">Preço Sazonal Esperado</p>
                            <p className="text-foreground font-medium">
                              {row.seasonal_expected_price != null
                                ? fmt(row.seasonal_expected_price)
                                : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="metric-label mb-1">Método de Detecção</p>
                            <p className="text-foreground font-medium capitalize">
                              {row.detection_method}
                            </p>
                          </div>
                          <div>
                            <p className="metric-label mb-1">Unidade</p>
                            <p className="text-foreground font-medium">{product?.unit ?? '—'}</p>
                          </div>
                          {row.notes && (
                            <div className="col-span-2 sm:col-span-4">
                              <p className="metric-label mb-1">Observações</p>
                              <p className="text-foreground">{row.notes}</p>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
