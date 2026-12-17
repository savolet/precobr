'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { csvCell } from '@/lib/csv';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  AlertTriangle,
  CheckCircle2,
  X,
  RefreshCw,
  Database,
  Zap,
  TrendingUp,
  Package,
  ShoppingCart,
  Clock,
  Filter,
  Trash2,
  BellOff,
  Activity,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';
import { notifyAdminsOfThresholdBreach } from '@/lib/emailNotifications';
import { trackEngagement } from '@/lib/featureEngagement';
import { buildFullProductName } from '@/lib/priceContext';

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
  // joined from price_thresholds
  threshold_label?: string;
  target_type?: string;
}

type FilterState = 'all' | 'pending' | 'acknowledged';

export default function AlertasDisparadosPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <AlertasDisparadosContent />
      </RoleGuard>
    </AppLayout>
  );
}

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

function AlertasDisparadosContent() {
  const [alerts, setAlerts] = useState<TriggeredAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [filter, setFilter] = useState<FilterState>('pending');
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [newAlertIds, setNewAlertIds] = useState<Set<string>>(new Set());
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);

  const loadAlerts = useCallback(async () => {
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from('threshold_alerts')
        .select(
          `
          *,
          price_thresholds (
            label,
            target_type
          )
        `
        )
        .order('triggered_at', { ascending: false })
        .limit(200);

      if (error) {
        console.info('loadAlerts error:', error.message);
        return;
      }

      const mapped = (data || []).map((row: Record<string, unknown>) => {
        const pt = row.price_thresholds as { label?: string; target_type?: string } | null;
        return {
          ...row,
          acknowledged: (row.acknowledged as boolean) ?? false,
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

  // Real-time subscription
  useEffect(() => {
    loadAlerts();

    const supabase = createClient();
    const channel = supabase
      .channel(`threshold_alerts_realtime-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'threshold_alerts' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newRow = payload.new as TriggeredAlert;
            setAlerts((prev) => [{ ...newRow, acknowledged: false }, ...prev]);
            setNewAlertIds((prev) => new Set([...prev, newRow.id]));
            // Remove highlight after 5s
            setTimeout(() => {
              setNewAlertIds((prev) => {
                const next = new Set(prev);
                next.delete(newRow.id);
                return next;
              });
            }, 5000);
            // Send email notification to admins/analysts for new threshold breach
            notifyAdminsOfThresholdBreach({
              productName: newRow.product_name,
              chainName: newRow.chain_name ?? undefined,
              oldPrice: newRow.old_price ?? 0,
              newPrice: newRow.new_price,
              changePct: newRow.change_pct ?? 0,
              thresholdValue: newRow.threshold_value,
              thresholdType: (newRow.threshold_type as 'pct' | 'brl') ?? 'pct',
            });
            trackEngagement('/alertas-disparados', 'feature_click', 'alert_triggered', {
              product_name: newRow.product_name,
              chain_name: newRow.chain_name ?? '',
              change_pct: newRow.change_pct ?? 0,
              threshold_type: newRow.threshold_type,
            });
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
      .subscribe((status) => {
        setRealtimeActive(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAlerts]);

  const filteredAlerts = alerts.filter((a) => {
    if (filter === 'pending') return !a.dismissed && !a.acknowledged;
    if (filter === 'acknowledged') return !a.dismissed && a.acknowledged;
    return !a.dismissed;
  });

  const pendingCount = alerts.filter((a) => !a.dismissed && !a.acknowledged).length;
  const acknowledgedCount = alerts.filter((a) => !a.dismissed && a.acknowledged).length;
  const totalActive = alerts.filter((a) => !a.dismissed).length;

  async function handleAcknowledge(id: string) {
    setProcessingIds((prev) => new Set([...prev, id]));
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ acknowledged: true })
      .eq('id', id);
    if (!error) {
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)));
      const alert = alerts.find((a) => a.id === id);
      await logAuditEvent({
        action: 'alert_acknowledged',
        entity_type: 'threshold_alert',
        entity_id: id,
        details: {
          product_name: alert?.product_name ?? null,
          chain_name: alert?.chain_name ?? null,
          change_pct: alert?.change_pct ?? null,
          threshold_label: alert?.threshold_label ?? null,
        },
      });
    }
    if (error) toast.error('Não foi possível atualizar o alerta. Tente novamente.');
    setProcessingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function handleDismiss(id: string) {
    setProcessingIds((prev) => new Set([...prev, id]));
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ dismissed: true })
      .eq('id', id);
    if (!error) {
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, dismissed: true } : a)));
      const alert = alerts.find((a) => a.id === id);
      await logAuditEvent({
        action: 'alert_dismissed',
        entity_type: 'threshold_alert',
        entity_id: id,
        details: {
          product_name: alert?.product_name ?? null,
          chain_name: alert?.chain_name ?? null,
          change_pct: alert?.change_pct ?? null,
          threshold_label: alert?.threshold_label ?? null,
        },
      });
    }
    if (error) toast.error('Não foi possível atualizar o alerta. Tente novamente.');
    setProcessingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function handleClearAll() {
    const toClear = filteredAlerts.map((a) => a.id);
    if (!toClear.length) return;
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ dismissed: true })
      .in('id', toClear);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      return;
    }
    setAlerts((prev) => prev.map((a) => (toClear.includes(a.id) ? { ...a, dismissed: true } : a)));
    await logAuditEvent({
      action: 'alerts_dismissed_bulk',
      entity_type: 'threshold_alert',
      entity_id: null,
      details: { count: toClear.length, filter },
    });
  }

  async function handleAcknowledgeAll() {
    const toAck = filteredAlerts.filter((a) => !a.acknowledged).map((a) => a.id);
    if (!toAck.length) return;
    const supabase = createClient();
    const { error } = await supabase
      .from('threshold_alerts')
      .update({ acknowledged: true })
      .in('id', toAck);
    if (error) {
      toast.error('Não foi possível atualizar o alerta. Tente novamente.');
      return;
    }
    setAlerts((prev) => prev.map((a) => (toAck.includes(a.id) ? { ...a, acknowledged: true } : a)));
    await logAuditEvent({
      action: 'alerts_acknowledged_bulk',
      entity_type: 'threshold_alert',
      entity_id: null,
      details: { count: toAck.length, filter },
    });
  }

  function handleExportCSV() {
    const rows = filteredAlerts;
    if (!rows.length) return;

    const BOM = '\uFEFF';
    const headers = [
      'Horário do Disparo',
      'Produto',
      'Rede',
      'Preço Anterior (R$)',
      'Novo Preço (R$)',
      'Variação (%)',
      'Variação (R$)',
      'Tipo de Limite',
      'Limite Configurado',
      'Rótulo do Alerta',
      'Status',
    ];

    const escape = (v: string | number | null | undefined) => csvCell(v);

    const csvRows = rows.map((a) => {
      const thresholdDisplay =
        a.threshold_type === 'pct' ? `${a.threshold_value}%` : `R$ ${a.threshold_value.toFixed(2)}`;
      const status = a.acknowledged ? 'Reconhecido' : 'Pendente';
      return [
        escape(formatTimestamp(a.triggered_at)),
        escape(a.product_name),
        escape(a.chain_name ?? ''),
        escape(a.old_price !== null ? a.old_price.toFixed(2) : ''),
        escape(a.new_price.toFixed(2)),
        escape(a.change_pct !== null ? a.change_pct.toFixed(2) : ''),
        escape(a.change_brl !== null ? a.change_brl.toFixed(2) : ''),
        escape(a.threshold_type === 'pct' ? 'Percentual' : 'Valor (R$)'),
        escape(thresholdDisplay),
        escape(a.threshold_label ?? ''),
        escape(status),
      ].join(',');
    });

    const csv = BOM + [headers.map((h) => `${csvCell(h)}`).join(','), ...csvRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date();
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    link.href = url;
    link.download = `alertas-disparados-${dateStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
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
          <span className="text-sm">Carregando alertas disparados...</span>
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
            <AlertTriangle size={22} className="text-danger" />
            <h1 className="page-title">Alertas Disparados</h1>
            {dbConnected && (
              <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                <Database size={11} />
                Supabase
              </span>
            )}
            <span
              className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${
                realtimeActive
                  ? 'text-success bg-success/10 border-success/20'
                  : 'text-muted-foreground bg-muted border-border'
              }`}
            >
              <Activity size={11} className={realtimeActive ? 'animate-pulse' : ''} />
              {realtimeActive ? 'Tempo Real' : 'Offline'}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Monitoramento em tempo real de violações de limites de preço configurados.
            {lastRefresh && (
              <span className="ml-2 text-xs text-muted-foreground/70">
                Atualizado: {formatTimestamp(lastRefresh.toISOString())}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {filteredAlerts.length > 0 && (
            <button
              onClick={handleExportCSV}
              className="btn-secondary text-xs"
              title="Exportar alertas como CSV"
            >
              <Download size={14} />
              Exportar CSV
            </button>
          )}
          {filteredAlerts.length > 0 && filter !== 'acknowledged' && (
            <button onClick={handleAcknowledgeAll} className="btn-secondary text-xs">
              <CheckCircle2 size={14} />
              Reconhecer Todos
            </button>
          )}
          {filteredAlerts.length > 0 && (
            <button onClick={handleClearAll} className="btn-secondary text-xs">
              <Trash2 size={14} />
              Limpar Todos
            </button>
          )}
          <button onClick={loadAlerts} className="btn-secondary" title="Atualizar">
            <RefreshCw size={15} />
            Atualizar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={18} className="text-danger" />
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
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Zap size={18} className="text-primary" />
          </div>
          <div>
            <p className="metric-label">Total Ativos</p>
            <p className="text-2xl font-bold text-foreground tabular-nums">{totalActive}</p>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 bg-muted rounded-lg p-1 w-fit">
        {(
          [
            { key: 'pending', label: 'Pendentes', count: pendingCount },
            { key: 'acknowledged', label: 'Reconhecidos', count: acknowledgedCount },
            { key: 'all', label: 'Todos', count: totalActive },
          ] as { key: FilterState; label: string; count: number }[]
        ).map((tab) => (
          <button
            aria-pressed={filter === tab.key}
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
              filter === tab.key
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Filter size={13} />
            {tab.label}
            <span
              className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${
                tab.count > 0
                  ? filter === tab.key
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted-foreground/20 text-muted-foreground'
                  : 'bg-muted text-muted-foreground/50'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Alert List */}
      {filteredAlerts.length === 0 ? (
        <div className="card p-12 flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
            <BellOff size={24} className="text-muted-foreground" />
          </div>
          <p className="text-base font-semibold text-foreground">
            {filter === 'pending'
              ? 'Nenhum alerta pendente'
              : filter === 'acknowledged'
                ? 'Nenhum alerta reconhecido'
                : 'Nenhum alerta ativo'}
          </p>
          <p className="text-sm text-muted-foreground max-w-xs">
            {filter === 'pending'
              ? 'Todos os alertas foram reconhecidos ou limpos.'
              : 'Os alertas aparecerão aqui quando limites de preço forem violados.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredAlerts.map((alert) => (
            <AlertRow
              key={alert.id}
              alert={alert}
              isNew={newAlertIds.has(alert.id)}
              isProcessing={processingIds.has(alert.id)}
              onAcknowledge={handleAcknowledge}
              onDismiss={handleDismiss}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface AlertRowProps {
  alert: TriggeredAlert;
  isNew: boolean;
  isProcessing: boolean;
  onAcknowledge: (id: string) => void;
  onDismiss: (id: string) => void;
}

function AlertRow({ alert, isNew, isProcessing, onAcknowledge, onDismiss }: AlertRowProps) {
  const isPositiveChange = (alert.change_pct ?? 0) > 0;
  const breachLabel =
    alert.threshold_type === 'pct'
      ? `${alert.threshold_value}%`
      : `R$ ${alert.threshold_value.toFixed(2)}`;

  const changeDisplay =
    alert.change_pct !== null
      ? `${isPositiveChange ? '+' : ''}${alert.change_pct.toFixed(1)}%`
      : alert.change_brl !== null
        ? `${(alert.change_brl ?? 0) >= 0 ? '+' : ''}R$ ${Math.abs(alert.change_brl ?? 0).toFixed(2)}`
        : '—';

  const fullProductName = buildFullProductName({ name: alert.product_name });

  return (
    <div
      className={`card p-4 transition-all duration-300 ${
        isNew ? 'ring-2 ring-danger/40 bg-danger/5' : ''
      } ${alert.acknowledged ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start gap-4">
        {/* Severity icon */}
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
            alert.acknowledged ? 'bg-success/10' : 'bg-danger/10'
          }`}
        >
          {alert.acknowledged ? (
            <CheckCircle2 size={16} className="text-success" />
          ) : (
            <AlertTriangle size={16} className="text-danger" />
          )}
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {/* Top row: product + badge */}
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span
              className="font-semibold text-sm text-foreground truncate"
              title={fullProductName}
            >
              {fullProductName}
            </span>
            {isNew && (
              <span className="text-xs font-bold text-danger bg-danger/10 px-1.5 py-0.5 rounded-full border border-danger/20 animate-pulse">
                NOVO
              </span>
            )}
            {alert.acknowledged && (
              <span className="text-xs text-success bg-success/10 px-1.5 py-0.5 rounded-full border border-success/20">
                Reconhecido
              </span>
            )}
          </div>

          {/* Details row */}
          <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground mb-2">
            {alert.chain_name && (
              <span className="flex items-center gap-1">
                <ShoppingCart size={11} />
                {alert.chain_name}
              </span>
            )}
            {alert.threshold_label && (
              <span className="flex items-center gap-1">
                <Package size={11} />
                {alert.threshold_label}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock size={11} />
              <span title={formatTimestamp(alert.triggered_at)}>
                {timeAgo(alert.triggered_at)} · {formatTimestamp(alert.triggered_at)}
              </span>
            </span>
          </div>

          {/* Price breach details */}
          <div className="flex items-center gap-4 flex-wrap">
            {/* Old → New price */}
            <div className="flex items-center gap-2 bg-muted rounded-lg px-3 py-1.5">
              {alert.old_price !== null && (
                <>
                  <span className="text-xs text-muted-foreground">
                    R$ {alert.old_price.toFixed(2)}
                  </span>
                  <span className="text-xs text-muted-foreground">→</span>
                </>
              )}
              <span className="text-sm font-bold text-foreground">
                R$ {alert.new_price.toFixed(2)}
              </span>
            </div>

            {/* Change badge */}
            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${
                isPositiveChange ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success'
              }`}
            >
              <TrendingUp size={12} className={isPositiveChange ? '' : 'rotate-180'} />
              {changeDisplay}
            </div>

            {/* Threshold breach */}
            <div className="flex items-center gap-1 text-xs text-warning bg-warning/10 px-2.5 py-1 rounded-lg border border-warning/20">
              <AlertTriangle size={11} />
              Limite: {breachLabel}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {!alert.acknowledged && (
            <button
              onClick={() => onAcknowledge(alert.id)}
              disabled={isProcessing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-success/10 text-success hover:bg-success/20 border border-success/20 transition-colors disabled:opacity-50"
              title="Reconhecer alerta"
            >
              <CheckCircle2 size={13} />
              Reconhecer
            </button>
          )}
          <button
            onClick={() => onDismiss(alert.id)}
            disabled={isProcessing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-muted text-muted-foreground hover:bg-danger/10 hover:text-danger border border-border hover:border-danger/20 transition-colors disabled:opacity-50"
            title="Limpar alerta"
          >
            <X size={13} />
            Limpar
          </button>
        </div>
      </div>
    </div>
  );
}
