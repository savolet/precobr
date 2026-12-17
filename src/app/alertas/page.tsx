'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { csvCell } from '@/lib/csv';
import { matchesSearch } from '@/lib/searchText';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  AlertTriangle,
  CheckCircle2,
  Archive,
  RefreshCw,
  Filter,
  Search,
  Download,
  ChevronDown,
  ShoppingCart,
  Package,
  TrendingUp,
  BellOff,
  Zap,
  X,
  CheckSquare,
  Square,
  MinusSquare,
  Activity,
  Database,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';

interface TriggeredAlert {
  id: string;
  threshold_id: string;
  product_name: string;
  chain_name: string | null;
  old_price: number | null;
  new_price: number;
  change_pct: number | null;
  change_brl: number | null;
  threshold_type: string;
  threshold_value: number;
  dismissed: boolean;
  acknowledged: boolean;
  triggered_at: string;
  threshold_label?: string;
  target_type?: string;
}

type StatusFilter = 'pending' | 'acknowledged' | 'resolved';

function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins}min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

export default function AlertasPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <AlertasContent />
      </RoleGuard>
    </AppLayout>
  );
}

function AlertasContent() {
  const [alerts, setAlerts] = useState<TriggeredAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [chainFilter, setChainFilter] = useState<string>('');
  const [productSearch, setProductSearch] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [processingBulk, setProcessingBulk] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const loadAlerts = useCallback(async () => {
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from('threshold_alerts')
        .select(`*, price_thresholds (label, target_type)`)
        .order('triggered_at', { ascending: false })
        .limit(500);

      if (error) {
        console.info('loadAlerts error:', error.message);
        return;
      }

      const mapped = (data || []).map((row: Record<string, unknown>) => {
        const pt = row.price_thresholds as { label?: string; target_type?: string } | null;
        return {
          ...row,
          acknowledged: (row.acknowledged as boolean) ?? false,
          dismissed: (row.dismissed as boolean) ?? false,
          threshold_label: pt?.label ?? null,
          target_type: pt?.target_type ?? null,
        } as TriggeredAlert;
      });

      setAlerts(mapped);
      setDbConnected(true);
      setLastRefresh(new Date());
    } catch (e) {
      console.info('loadAlerts exception:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();

    const supabase = createClient();
    const channel = supabase
      .channel(`alertas_page_realtime-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'threshold_alerts' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newRow = payload.new as TriggeredAlert;
            setAlerts((prev) => [{ ...newRow, acknowledged: false, dismissed: false }, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as TriggeredAlert;
            setAlerts((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
          } else if (payload.eventType === 'DELETE') {
            const deleted = payload.old as { id: string };
            setAlerts((prev) => prev.filter((a) => a.id !== deleted.id));
          }
          setLastRefresh(new Date());
        }
      )
      .subscribe((status) => setRealtimeActive(status === 'SUBSCRIBED'));

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAlerts]);

  // Unique chains for filter dropdown
  const uniqueChains = useMemo(() => {
    const chains = new Set<string>();
    alerts.forEach((a) => {
      if (a.chain_name) chains.add(a.chain_name);
    });
    return Array.from(chains).sort();
  }, [alerts]);

  // Filtered alerts based on status + chain + product search
  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      // Status filter
      if (statusFilter === 'pending' && (a.dismissed || a.acknowledged)) return false;
      if (statusFilter === 'acknowledged' && (a.dismissed || !a.acknowledged)) return false;
      if (statusFilter === 'resolved' && !a.dismissed) return false;

      // Chain filter
      if (chainFilter && a.chain_name !== chainFilter) return false;

      // Product search
      if (productSearch && !matchesSearch(productSearch, [a.product_name])) return false;

      return true;
    });
  }, [alerts, statusFilter, chainFilter, productSearch]);

  // Counts per status
  const pendingCount = useMemo(
    () => alerts.filter((a) => !a.dismissed && !a.acknowledged).length,
    [alerts]
  );
  const acknowledgedCount = useMemo(
    () => alerts.filter((a) => !a.dismissed && a.acknowledged).length,
    [alerts]
  );
  const resolvedCount = useMemo(() => alerts.filter((a) => a.dismissed).length, [alerts]);

  // Selection helpers
  const allVisibleSelected =
    filteredAlerts.length > 0 && filteredAlerts.every((a) => selectedIds.has(a.id));
  const someSelected = filteredAlerts.some((a) => selectedIds.has(a.id));

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAlerts.map((a) => a.id)));
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Bulk acknowledge
  async function handleBulkAcknowledge() {
    const ids = Array.from(selectedIds).filter((id) => {
      const a = alerts.find((x) => x.id === id);
      return a && !a.acknowledged && !a.dismissed;
    });
    if (!ids.length) return;
    setProcessingBulk(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ acknowledged: true })
      .in('id', ids);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      setProcessingBulk(false);
      return;
    }
    setAlerts((prev) => prev.map((a) => (ids.includes(a.id) ? { ...a, acknowledged: true } : a)));
    setSelectedIds(new Set());
    await logAuditEvent({
      action: 'alerts_acknowledged_bulk',
      entity_type: 'threshold_alert',
      entity_id: null,
      details: { count: ids.length, source: '/alertas' },
    });
    setProcessingBulk(false);
  }

  // Bulk archive (dismiss)
  async function handleBulkArchive() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setProcessingBulk(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ dismissed: true })
      .in('id', ids);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      setProcessingBulk(false);
      return;
    }
    setAlerts((prev) => prev.map((a) => (ids.includes(a.id) ? { ...a, dismissed: true } : a)));
    setSelectedIds(new Set());
    await logAuditEvent({
      action: 'alerts_archived_bulk',
      entity_type: 'threshold_alert',
      entity_id: null,
      details: { count: ids.length, source: '/alertas' },
    });
    setProcessingBulk(false);
  }

  // Single acknowledge
  async function handleAcknowledge(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ acknowledged: true })
      .eq('id', id);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      return;
    }
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)));
    const alert = alerts.find((a) => a.id === id);
    await logAuditEvent({
      action: 'alert_acknowledged',
      entity_type: 'threshold_alert',
      entity_id: id,
      details: { product_name: alert?.product_name ?? null, chain_name: alert?.chain_name ?? null },
    });
  }

  // Single archive
  async function handleArchive(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ dismissed: true })
      .eq('id', id);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      return;
    }
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, dismissed: true } : a)));
    const alert = alerts.find((a) => a.id === id);
    await logAuditEvent({
      action: 'alert_archived',
      entity_type: 'threshold_alert',
      entity_id: id,
      details: { product_name: alert?.product_name ?? null, chain_name: alert?.chain_name ?? null },
    });
  }

  // CSV export
  function handleExportCSV() {
    if (!filteredAlerts.length) return;
    const BOM = '\uFEFF';
    const headers = [
      'Horário',
      'Produto',
      'Rede',
      'Preço Anterior (R$)',
      'Novo Preço (R$)',
      'Variação (%)',
      'Variação (R$)',
      'Tipo Limite',
      'Limite',
      'Rótulo',
      'Status',
    ];
    const escape = (v: string | number | null | undefined) => csvCell(v);
    const statusLabel = (a: TriggeredAlert) =>
      a.dismissed ? 'Arquivado' : a.acknowledged ? 'Reconhecido' : 'Pendente';
    const rows = filteredAlerts.map((a) =>
      [
        escape(formatTimestamp(a.triggered_at)),
        escape(a.product_name),
        escape(a.chain_name ?? ''),
        escape(a.old_price !== null ? a.old_price.toFixed(2) : ''),
        escape(a.new_price.toFixed(2)),
        escape(a.change_pct !== null ? a.change_pct.toFixed(2) : ''),
        escape(a.change_brl !== null ? a.change_brl.toFixed(2) : ''),
        escape(a.threshold_type === 'pct' ? 'Percentual' : 'Valor (R$)'),
        escape(
          a.threshold_type === 'pct'
            ? `${a.threshold_value}%`
            : `R$ ${a.threshold_value.toFixed(2)}`
        ),
        escape(a.threshold_label ?? ''),
        escape(statusLabel(a)),
      ].join(',')
    );
    const csv = BOM + [headers.map((h) => `${csvCell(h)}`).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date();
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    link.href = url;
    link.download = `alertas-${dateStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando alertas...</span>
        </div>
      </div>
    );
  }

  const selectedCount = selectedIds.size;
  const canBulkAck = Array.from(selectedIds).some((id) => {
    const a = alerts.find((x) => x.id === id);
    return a && !a.acknowledged && !a.dismissed;
  });

  return (
    <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-2xl mx-auto space-y-5 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div className="w-8 h-8 rounded-lg bg-danger/10 flex items-center justify-center">
              <AlertTriangle size={18} className="text-danger" />
            </div>
            <h1 className="page-title">Central de Alertas</h1>
            {dbConnected && (
              <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                <Database size={10} />
                Supabase
              </span>
            )}
            <span
              className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${realtimeActive ? 'text-success bg-success/10 border-success/20' : 'text-muted-foreground bg-muted border-border'}`}
            >
              <Activity size={10} className={realtimeActive ? 'animate-pulse' : ''} />
              {realtimeActive ? 'Tempo Real' : 'Offline'}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Todos os alertas de pico de preço disparados — filtre, reconheça e arquive em massa.
            {lastRefresh && (
              <span className="ml-2 text-xs text-muted-foreground/60">
                Atualizado {timeAgo(lastRefresh.toISOString())}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {filteredAlerts.length > 0 && (
            <button onClick={handleExportCSV} className="btn-secondary text-xs">
              <Download size={13} />
              Exportar CSV
            </button>
          )}
          <button onClick={loadAlerts} className="btn-secondary text-xs">
            <RefreshCw size={13} />
            Atualizar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0">
            <Zap size={18} className="text-danger" />
          </div>
          <div>
            <p className="metric-label">Pendentes</p>
            <p className="text-2xl font-bold text-danger tabular-nums">{pendingCount}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 size={18} className="text-success" />
          </div>
          <div>
            <p className="metric-label">Reconhecidos</p>
            <p className="text-2xl font-bold text-success tabular-nums">{acknowledgedCount}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
            <Archive size={18} className="text-muted-foreground" />
          </div>
          <div>
            <p className="metric-label">Arquivados</p>
            <p className="text-2xl font-bold text-foreground tabular-nums">{resolvedCount}</p>
          </div>
        </div>
      </div>

      {/* Filters Row */}
      <div className="card p-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Status tabs */}
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {[
              {
                key: 'pending' as StatusFilter,
                label: 'Pendentes',
                count: pendingCount,
                color: 'text-danger',
              },
              {
                key: 'acknowledged' as StatusFilter,
                label: 'Reconhecidos',
                count: acknowledgedCount,
                color: 'text-success',
              },
              {
                key: 'resolved' as StatusFilter,
                label: 'Arquivados',
                count: resolvedCount,
                color: 'text-muted-foreground',
              },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setSelectedIds(new Set());
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                  statusFilter === tab.key
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
                <span
                  className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                    statusFilter === tab.key
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted-foreground/15 text-muted-foreground'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-0" />

          {/* Product search */}
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
              aria-label="Buscar produto"
              type="text"
              placeholder="Buscar produto..."
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary/40 w-48 placeholder:text-muted-foreground/60"
            />
            {productSearch && (
              <button
                onClick={() => setProductSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Chain filter */}
          <div className="relative">
            <Filter
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <select
              aria-label="Filtrar por rede"
              value={chainFilter}
              onChange={(e) => setChainFilter(e.target.value)}
              className="pl-8 pr-7 py-1.5 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary/40 appearance-none cursor-pointer min-w-[160px]"
            >
              <option value="">Todas as redes</option>
              {uniqueChains.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
          </div>

          {/* Clear filters */}
          {(chainFilter || productSearch) && (
            <button
              onClick={() => {
                setChainFilter('');
                setProductSearch('');
              }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={12} />
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {someSelected && (
        <div className="card p-3 border-primary/30 bg-primary/5 flex items-center gap-3 flex-wrap">
          <span className="text-sm font-semibold text-foreground">
            {selectedCount} {selectedCount === 1 ? 'alerta selecionado' : 'alertas selecionados'}
          </span>
          <div className="flex items-center gap-2">
            {canBulkAck && (
              <button
                onClick={handleBulkAcknowledge}
                disabled={processingBulk}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-success/10 text-success hover:bg-success/20 border border-success/20 transition-colors disabled:opacity-50"
              >
                {processingBulk ? (
                  <div className="w-3 h-3 border border-success border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 size={13} />
                )}
                Reconhecer selecionados
              </button>
            )}
            <button
              onClick={handleBulkArchive}
              disabled={processingBulk}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-muted text-muted-foreground hover:bg-muted/80 border border-border transition-colors disabled:opacity-50"
            >
              {processingBulk ? (
                <div className="w-3 h-3 border border-muted-foreground border-t-transparent rounded-full animate-spin" />
              ) : (
                <Archive size={13} />
              )}
              Arquivar selecionados
            </button>
          </div>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
          >
            <X size={12} />
            Cancelar seleção
          </button>
        </div>
      )}

      {/* Alert Table */}
      {filteredAlerts.length === 0 ? (
        <div className="card p-14 flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
            <BellOff size={24} className="text-muted-foreground" />
          </div>
          <p className="text-base font-semibold text-foreground">
            {statusFilter === 'pending'
              ? 'Nenhum alerta pendente'
              : statusFilter === 'acknowledged'
                ? 'Nenhum alerta reconhecido'
                : 'Nenhum alerta arquivado'}
          </p>
          <p className="text-sm text-muted-foreground max-w-xs">
            {chainFilter || productSearch
              ? 'Tente remover os filtros para ver mais alertas.'
              : statusFilter === 'pending'
                ? 'Todos os alertas foram reconhecidos ou arquivados.'
                : 'Os alertas aparecerão aqui quando limites de preço forem violados.'}
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Table header */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-muted/30">
            <button
              onClick={toggleSelectAll}
              className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              title={allVisibleSelected ? 'Desmarcar todos' : 'Selecionar todos'}
            >
              {allVisibleSelected ? (
                <CheckSquare size={16} className="text-primary" />
              ) : someSelected ? (
                <MinusSquare size={16} className="text-primary" />
              ) : (
                <Square size={16} />
              )}
            </button>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex-1">
              Produto / Rede
            </span>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide w-32 hidden md:block">
              Variação
            </span>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide w-28 hidden lg:block">
              Limite
            </span>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide w-36 hidden xl:block">
              Horário
            </span>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide w-24 text-right">
              Status
            </span>
            <span className="w-28 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Ações
            </span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {filteredAlerts.map((alert) => (
              <AlertTableRow
                key={alert.id}
                alert={alert}
                selected={selectedIds.has(alert.id)}
                onToggleSelect={() => toggleSelect(alert.id)}
                onAcknowledge={handleAcknowledge}
                onArchive={handleArchive}
              />
            ))}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-border bg-muted/20 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {filteredAlerts.length} {filteredAlerts.length === 1 ? 'alerta' : 'alertas'} exibidos
              {(chainFilter || productSearch) && ' (filtrado)'}
            </span>
            {selectedCount > 0 && (
              <span className="text-xs text-primary font-medium">{selectedCount} selecionados</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface AlertTableRowProps {
  alert: TriggeredAlert;
  selected: boolean;
  onToggleSelect: () => void;
  onAcknowledge: (id: string) => void;
  onArchive: (id: string) => void;
}

function AlertTableRow({
  alert,
  selected,
  onToggleSelect,
  onAcknowledge,
  onArchive,
}: AlertTableRowProps) {
  const isPositive = (alert.change_pct ?? 0) > 0;
  const changeDisplay =
    alert.change_pct !== null
      ? `${isPositive ? '+' : ''}${alert.change_pct.toFixed(1)}%`
      : alert.change_brl !== null
        ? `${(alert.change_brl ?? 0) >= 0 ? '+' : ''}R$${Math.abs(alert.change_brl ?? 0).toFixed(2)}`
        : '—';

  const statusBadge = alert.dismissed
    ? { label: 'Arquivado', cls: 'bg-muted text-muted-foreground border-border' }
    : alert.acknowledged
      ? { label: 'Reconhecido', cls: 'bg-success/10 text-success border-success/20' }
      : { label: 'Pendente', cls: 'bg-danger/10 text-danger border-danger/20' };

  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/20 ${selected ? 'bg-primary/5' : ''}`}
    >
      {/* Checkbox */}
      <button
        onClick={onToggleSelect}
        className="text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
      >
        {selected ? <CheckSquare size={16} className="text-primary" /> : <Square size={16} />}
      </button>

      {/* Product + Chain */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-foreground truncate max-w-[200px]">
            {alert.product_name}
          </span>
          {alert.threshold_label && (
            <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded hidden sm:inline">
              {alert.threshold_label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
          {alert.chain_name && (
            <span className="flex items-center gap-1">
              <ShoppingCart size={10} />
              {alert.chain_name}
            </span>
          )}
          {alert.old_price !== null && (
            <span className="flex items-center gap-1">
              <Package size={10} />
              R${alert.old_price.toFixed(2)} → R${alert.new_price.toFixed(2)}
            </span>
          )}
        </div>
      </div>

      {/* Change */}
      <div className="w-32 hidden md:flex items-center">
        <span
          className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-lg ${isPositive ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success'}`}
        >
          <TrendingUp size={11} className={isPositive ? '' : 'rotate-180'} />
          {changeDisplay}
        </span>
      </div>

      {/* Threshold */}
      <div className="w-28 hidden lg:block">
        <span className="text-xs text-warning bg-warning/10 px-2 py-1 rounded-lg border border-warning/20">
          {alert.threshold_type === 'pct'
            ? `${alert.threshold_value}%`
            : `R$${alert.threshold_value.toFixed(2)}`}
        </span>
      </div>

      {/* Time */}
      <div className="w-36 hidden xl:block">
        <p className="text-xs text-foreground font-medium">{timeAgo(alert.triggered_at)}</p>
        <p className="text-xs text-muted-foreground">{formatTimestamp(alert.triggered_at)}</p>
      </div>

      {/* Status badge */}
      <div className="w-24 flex justify-end">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusBadge.cls}`}>
          {statusBadge.label}
        </span>
      </div>

      {/* Actions */}
      <div className="w-28 flex items-center justify-end gap-1.5">
        {!alert.acknowledged && !alert.dismissed && (
          <button
            onClick={() => onAcknowledge(alert.id)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-success hover:bg-success/10 transition-colors"
            title="Reconhecer"
          >
            <CheckCircle2 size={14} />
          </button>
        )}
        {!alert.dismissed && (
          <button
            onClick={() => onArchive(alert.id)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Arquivar"
          >
            <Archive size={14} />
          </button>
        )}
        {alert.dismissed && (
          <span className="text-xs text-muted-foreground/50 italic">arquivado</span>
        )}
      </div>
    </div>
  );
}
