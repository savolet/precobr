'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Activity,
  RefreshCw,
  Play,
  Zap,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Package,
  TrendingUp,
  Wifi,
  WifiOff,
  BarChart3,
  Shield,
  Target,
  ChevronDown,
  ChevronUp,
  Mail,
  Send,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import CatalogoRealSection from './CatalogoRealSection';
import {
  fetchScanHistory,
  fetchScanHealth,
  closeStaleScanRuns,
  backfillInflationHistory,
  type ScanHealth,
} from '@/lib/services/dbService';
import { startAndRunGlobalScan, type GlobalScanSummary } from '@/lib/services/globalScan';
import GlobalScanReportPanel from '@/components/GlobalScanReportPanel';
import ChainDetailTable, { type ChainDetailRow } from '@/components/ChainDetailTable';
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
import { useAuth } from '@/contexts/AuthContext';

import { clickOnKey } from '@/lib/a11y';
// ── Types ──────────────────────────────────────────────────────
interface Chain {
  id: string;
  name: string;
  short_name?: string | null;
  scan_status?: string | null;
  last_scan_at?: string | null;
  coverage_rate?: number | null;
  enabled?: boolean | null;
  stores?: number | null;
}

interface ScanRun {
  id: string;
  run_date: string;
  run_time?: string | null;
  chains_scanned?: number | null;
  products_found?: number | null;
  new_products?: number | null;
  price_changes?: number | null;
  avg_inflation?: number | null;
  run_status?: string | null;
  created_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  duration_ms?: number | null;
  chains_with_data?: number | null;
  chains_failed?: number | null;
  products_attempted?: number | null;
  prices_saved?: number | null;
  retry_count?: number | null;
  coverage_rate?: number | null;
  error_summary?: string | null;
  triggered_by?: string | null;
}

interface ChainTriggerState {
  chainId: string;
  chainName: string;
  status: 'idle' | 'running' | 'success' | 'error';
  message?: string;
  productsFound?: number;
  priceChanges?: number;
  startedAt?: number;
  finishedAt?: number;
}

interface EmailNotifyState {
  chainId: string;
  status: 'idle' | 'sending' | 'sent' | 'error';
  message?: string;
}

// ── Helpers ────────────────────────────────────────────────────
function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR');
}

function fmtPct(n: number | null | undefined): string {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function fmtDuration(ms: number | null | undefined): string {
  if (ms == null) return '—';
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ${secs % 60}s`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// A run still "running" for more than 10 min was killed by the time limit: show it as stuck
// (close_stale_scan_runs turns it into 'failed' automatically every 15 minutes)
function isStuckRun(run: ScanRun): boolean {
  if (run.run_status !== 'running') return false;
  const start = run.started_at ?? run.created_at;
  return !!start && Date.now() - new Date(start).getTime() > 10 * 60 * 1000;
}

// Real outcome of a run: share of attempted chain/product slots that actually produced a saved price
function runOutcomePct(run: ScanRun): number | null {
  if (run.run_status === 'cancelled' || run.run_status === 'running') return null;
  if (run.coverage_rate != null) return Math.round(Number(run.coverage_rate));
  if (run.chains_scanned && run.chains_with_data != null) {
    return Math.round((run.chains_with_data / run.chains_scanned) * 100);
  }
  return run.run_status === 'failed' ? 0 : null;
}

function elapsed(startedAt?: number, finishedAt?: number): string {
  if (!startedAt) return '';
  const end = finishedAt ?? Date.now();
  const secs = Math.round((end - startedAt) / 1000);
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

function timeAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

function coverageColor(rate: number): string {
  if (rate >= 90) return 'bg-success';
  if (rate >= 70) return 'bg-warning';
  return 'bg-danger';
}

function coverageTextColor(rate: number): string {
  if (rate >= 90) return 'text-success';
  if (rate >= 70) return 'text-warning';
  return 'text-danger';
}

function barFill(rate: number): string {
  if (rate >= 90) return 'var(--color-success, #22c55e)';
  if (rate >= 70) return 'var(--color-warning, #f59e0b)';
  return 'var(--color-danger, #ef4444)';
}

// ── Sub-components ─────────────────────────────────────────────
function StatusDot({ status }: { status: string | null | undefined }) {
  if (status === 'success' || status === 'completed')
    return <span className="w-2 h-2 rounded-full bg-success flex-shrink-0" />;
  if (status === 'warning' || status === 'partial')
    return <span className="w-2 h-2 rounded-full bg-warning flex-shrink-0" />;
  if (status === 'error' || status === 'failed')
    return <span className="w-2 h-2 rounded-full bg-danger flex-shrink-0" />;
  return <span className="w-2 h-2 rounded-full bg-muted-foreground/30 flex-shrink-0" />;
}

function ScanStatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'completed' || status === 'success')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={10} /> Sucesso
      </span>
    );
  if (status === 'partial' || status === 'warning')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={10} /> Parcial
      </span>
    );
  if (status === 'cancelled')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
        <XCircle size={10} /> Cancelada
      </span>
    );
  if (status === 'error' || status === 'failed')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={10} /> Falha
      </span>
    );
  if (status === 'running')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
        <RefreshCw size={10} className="animate-spin" /> Executando
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
      <Clock size={10} /> Aguardando
    </span>
  );
}

function CoverageBar({ rate }: { rate: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${coverageColor(rate)}`}
          style={{ width: `${Math.min(100, rate)}%` }}
        />
      </div>
      <span
        className={`text-xs tabular-nums font-semibold w-9 text-right ${coverageTextColor(rate)}`}
      >
        {rate}%
      </span>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────
export default function AdminScanMonitorPage() {
  const [chains, setChains] = useState<Chain[]>([]);
  const [scanRuns, setScanRuns] = useState<ScanRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggerStates, setTriggerStates] = useState<ChainTriggerState[]>([]);
  const [globalRunning, setGlobalRunning] = useState(false);
  const [lastSummary, setLastSummary] = useState<GlobalScanSummary | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [showResultsPanel, setShowResultsPanel] = useState(false);
  const [selectedChainId, setSelectedChainId] = useState<string | null>(null);
  const [emailNotifyStates, setEmailNotifyStates] = useState<EmailNotifyState[]>([]);
  const [health, setHealth] = useState<ScanHealth | null>(null);
  const [closingStale, setClosingStale] = useState(false);
  const [runChainDetails, setRunChainDetails] = useState<ChainDetailRow[]>([]);
  const [runChainDetailsLabel, setRunChainDetailsLabel] = useState<string>('');
  const { isMasterAdmin, canTriggerScan } = useAuth();
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [backfillProgress, setBackfillProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const autoRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [tick, setTick] = useState(0);

  void tick;

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const [{ data: chainsData }, runsData, healthData] = await Promise.all([
      supabase
        .from('supermarket_chains')
        .select(
          'id, name, short_name, scan_status, last_scan_at:last_scan, coverage_rate, enabled, stores'
        )
        .order('stores', { ascending: false }),
      fetchScanHistory(20),
      fetchScanHealth(48),
    ]);
    setChains((chainsData as Chain[]) ?? []);
    setScanRuns((runsData as ScanRun[]) ?? []);
    setHealth(healthData);

    // Per-chain transparency of the most recent run(s) of the latest scan day:
    // prices saved, products attempted, failure reason and time spent
    try {
      const latest = ((runsData as ScanRun[]) ?? [])
        .filter((r) => r.run_status !== 'running')
        .slice(0, 20);
      const latestDate = latest[0]?.run_date;
      const ids = latest.filter((r) => r.run_date === latestDate).map((r) => r.id);
      if (ids.length > 0) {
        const { data: crRows } = await supabase
          .from('scan_chain_results')
          .select(
            'run_id, chain_id, chain_name, prices_saved, products_attempted, duration_ms, failure_kind, error_message'
          )
          .in('run_id', ids);
        const agg = new Map<string, ChainDetailRow>();
        for (const row of (crRows ?? []) as Array<{
          chain_id: string;
          chain_name: string | null;
          prices_saved: number | null;
          products_attempted: number | null;
          duration_ms: number | null;
          failure_kind: string | null;
          error_message: string | null;
        }>) {
          const cur = agg.get(row.chain_id) ?? {
            chainId: row.chain_id,
            chainName: row.chain_name ?? row.chain_id,
            pricesSaved: 0,
            productsAttempted: 0,
            durationMs: 0,
            failureKind: null,
            message: null,
          };
          cur.pricesSaved += Number(row.prices_saved ?? 0);
          cur.productsAttempted += Number(row.products_attempted ?? 0);
          cur.durationMs += Number(row.duration_ms ?? 0);
          if (row.failure_kind && !cur.failureKind) {
            cur.failureKind = row.failure_kind;
            cur.message = row.error_message;
          }
          agg.set(row.chain_id, cur);
        }
        setRunChainDetails([...agg.values()].sort((a, b) => b.pricesSaved - a.pricesSaved));
        setRunChainDetailsLabel(`${latestDate} · ${ids.length} lote(s)`);
      } else {
        setRunChainDetails([]);
        setRunChainDetailsLabel('');
      }
    } catch {
      setRunChainDetails([]);
    }
    setLastRefreshed(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Tick for elapsed timers
  useEffect(() => {
    tickRef.current = setInterval(() => setTick((t) => t + 1), 1000);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);

  // Auto-refresh
  useEffect(() => {
    if (autoRefresh) {
      autoRefreshRef.current = setInterval(() => loadData(), 30000);
    } else {
      if (autoRefreshRef.current) clearInterval(autoRefreshRef.current);
    }
    return () => {
      if (autoRefreshRef.current) clearInterval(autoRefreshRef.current);
    };
  }, [autoRefresh, loadData]);

  // Realtime subscription on scan_runs
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`admin-scan-monitor-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scan_runs' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'scan_runs' }, () => {
        loadData();
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scan_chain_results' },
        () => {
          loadData();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  async function triggerChainScan(chain: Chain) {
    setShowResultsPanel(true);
    const startedAt = Date.now();

    setTriggerStates((prev) => {
      const exists = prev.find((r) => r.chainId === chain.id);
      if (exists) {
        return prev.map((r) =>
          r.chainId === chain.id
            ? { ...r, status: 'running', startedAt, finishedAt: undefined, message: undefined }
            : r
        );
      }
      return [
        ...prev,
        {
          chainId: chain.id,
          chainName: chain.short_name ?? chain.name,
          status: 'running',
          startedAt,
        },
      ];
    });

    try {
      const res = await fetch('/api/trigger-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chainId: chain.id, manual: true }),
      });
      const json = await res.json();
      const now = Date.now();
      setTriggerStates((prev) =>
        prev.map((r) =>
          r.chainId === chain.id
            ? {
                ...r,
                status: res.ok ? 'success' : 'error',
                finishedAt: now,
                productsFound: json?.data?.products_found ?? undefined,
                priceChanges: json?.data?.price_changes ?? undefined,
                message: res.ok ? undefined : (json?.error ?? 'Falha na varredura'),
              }
            : r
        )
      );
      if (res.ok) setTimeout(() => loadData(), 2000);
    } catch (err) {
      const now = Date.now();
      setTriggerStates((prev) =>
        prev.map((r) =>
          r.chainId === chain.id
            ? { ...r, status: 'error', finishedAt: now, message: String(err) }
            : r
        )
      );
    }
  }

  async function triggerGlobalScan() {
    setGlobalRunning(true);
    setShowResultsPanel(true);
    const enabledChains = chains.filter((c) => c.enabled !== false);
    const startedAt = Date.now();

    setTriggerStates(
      enabledChains.map((c) => ({
        chainId: c.id,
        chainName: c.short_name ?? c.name,
        status: 'running',
        startedAt,
      }))
    );

    try {
      // Full catalogue scan: all 10 chunks, awaited one by one
      const summary = await startAndRunGlobalScan();
      setLastSummary(summary);
      const now = Date.now();
      if (summary.ok || summary.completedChunks > 0) {
        setTriggerStates((prev) =>
          prev.map((r) => ({
            ...r,
            status: summary.ok ? 'success' : 'error',
            finishedAt: now,
            productsFound: summary.pricesUpdated,
            message: summary.ok ? undefined : summary.errorMessage,
          }))
        );
        await loadData();
      } else {
        setTriggerStates((prev) =>
          prev.map((r) => ({
            ...r,
            status: 'error',
            finishedAt: now,
            message: summary.errorMessage ?? 'Falha na varredura global',
          }))
        );
      }
    } catch (err) {
      const now = Date.now();
      setTriggerStates((prev) =>
        prev.map((r) => ({ ...r, status: 'error', finishedAt: now, message: String(err) }))
      );
    } finally {
      setGlobalRunning(false);
    }
  }

  async function sendFailureNotification(chain: Chain) {
    setEmailNotifyStates((prev) => {
      const exists = prev.find((r) => r.chainId === chain.id);
      if (exists) {
        return prev.map((r) =>
          r.chainId === chain.id ? { ...r, status: 'sending', message: undefined } : r
        );
      }
      return [...prev, { chainId: chain.id, status: 'sending' }];
    });

    try {
      const res = await fetch('/api/notify-scan-failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId: chain.id,
          chainName: chain.short_name ?? chain.name,
          scanStatus: chain.scan_status,
          coverageRate: chain.coverage_rate,
          lastScanAt: chain.last_scan_at,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setEmailNotifyStates((prev) =>
          prev.map((r) =>
            r.chainId === chain.id
              ? {
                  ...r,
                  status: 'sent',
                  message: `${json.sent} destinatário${json.sent !== 1 ? 's' : ''} notificado${json.sent !== 1 ? 's' : ''}`,
                }
              : r
          )
        );
        // Auto-reset after 8s
        setTimeout(() => {
          setEmailNotifyStates((prev) =>
            prev.map((r) => (r.chainId === chain.id ? { ...r, status: 'idle' } : r))
          );
        }, 8000);
      } else {
        setEmailNotifyStates((prev) =>
          prev.map((r) =>
            r.chainId === chain.id
              ? { ...r, status: 'error', message: json?.error ?? 'Falha ao enviar' }
              : r
          )
        );
      }
    } catch (err) {
      setEmailNotifyStates((prev) =>
        prev.map((r) =>
          r.chainId === chain.id ? { ...r, status: 'error', message: String(err) } : r
        )
      );
    }
  }

  // ── Derived metrics ────────────────────────────────────────
  const enabledChains = chains.filter((c) => c.enabled !== false);
  const successChains = enabledChains.filter(
    (c) => c.scan_status === 'success' || c.scan_status === 'completed'
  );
  const warningChains = enabledChains.filter(
    (c) => c.scan_status === 'warning' || c.scan_status === 'partial'
  );
  const errorChains = enabledChains.filter(
    (c) => c.scan_status === 'error' || c.scan_status === 'failed'
  );
  const avgCoverage =
    enabledChains.length > 0
      ? Math.round(
          enabledChains.reduce((sum, c) => sum + (c.coverage_rate ?? 0), 0) / enabledChains.length
        )
      : 0;

  const completionRate =
    enabledChains.length > 0 ? Math.round((successChains.length / enabledChains.length) * 100) : 0;

  const latestScan = scanRuns[0] ?? null;

  const runningCount = triggerStates.filter((r) => r.status === 'running').length;
  const successCount = triggerStates.filter((r) => r.status === 'success').length;
  const errorCount = triggerStates.filter((r) => r.status === 'error').length;

  // Coverage chart data
  const coverageChartData = enabledChains
    .filter((c) => c.coverage_rate != null)
    .map((c) => ({
      name:
        (c.short_name ?? c.name).length > 10
          ? (c.short_name ?? c.name).slice(0, 10) + '…'
          : (c.short_name ?? c.name),
      fullName: c.short_name ?? c.name,
      cobertura: c.coverage_rate ?? 0,
    }))
    .sort((a, b) => b.cobertura - a.cobertura)
    .slice(0, 12);

  // Completion rate history from scan_runs (real outcome, no invented percentages)
  const _completionHistory = scanRuns
    .slice(0, 10)
    .reverse()
    .map((r, i) => ({
      label: `#${i + 1}`,
      date: r.run_date,
      taxa: runOutcomePct(r) ?? 0,
      status: r.run_status,
    }));

  const statusCounts = scanRuns.reduce<Record<string, number>>((acc, r) => {
    const key = isStuckRun(r) ? 'stuck' : (r.run_status ?? 'unknown');
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const stuckCount = statusCounts.stuck ?? 0;

  async function handleCloseStale() {
    setClosingStale(true);
    await closeStaleScanRuns();
    await loadData();
    setClosingStale(false);
  }

  async function handleFullBackfill() {
    if (
      !window.confirm(
        'Recalcular as 104 semanas de histórico de inflação em lotes de 13 semanas? Pode levar alguns minutos.'
      )
    )
      return;
    setBackfilling(true);
    setBackfillResult(null);
    setBackfillProgress({ percent: 0, label: 'Iniciando...' });
    const res = await backfillInflationHistory(104, 13, (p) => {
      setBackfillProgress({
        percent: p.percent,
        label: p.percent >= 100 ? 'Concluído' : `Lote ${p.batch} de ${p.totalBatches}`,
      });
    });
    setBackfillResult(
      res.ok
        ? {
            ok: true,
            message: `Histórico recalculado em ${res.batchesDone} lote(s): ${res.weeksWritten} semana(s) gravada(s), ${res.weeksUnchanged} sem alteração, ${res.weeksSkipped} sem dados suficientes. Cache de KPIs: ${res.regionsRefreshed} de ${res.regionsTotal} regiões.`,
          }
        : {
            ok: false,
            message: `${res.error ?? 'Falha ao recalcular o histórico.'} (${res.batchesDone} de ${res.totalBatches} lote(s) concluído(s); nada foi ocultado, repita para continuar).`,
          }
    );
    setBackfillProgress(null);
    setBackfilling(false);
  }

  const selectedChain = selectedChainId ? chains.find((c) => c.id === selectedChainId) : null;

  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto">
          {/* ── Header ── */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Shield size={18} className="text-primary" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-foreground">
                    Monitor de Varreduras — Admin
                  </h1>
                  <p className="text-xs text-muted-foreground">
                    Disparo manual por rede · status em tempo real · taxas de cobertura
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                aria-pressed={autoRefresh}
                onClick={() => setAutoRefresh((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                  autoRefresh
                    ? 'bg-success/10 text-success border-success/20 hover:bg-success/20'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                }`}
              >
                {autoRefresh ? <Wifi size={13} /> : <WifiOff size={13} />}
                {autoRefresh ? 'Ao vivo (30s)' : 'Manual'}
              </button>
              <button
                onClick={loadData}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground text-xs font-medium hover:bg-muted/80 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
              <button
                onClick={triggerGlobalScan}
                disabled={globalRunning || loading || !canTriggerScan}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                <Zap size={13} className={globalRunning ? 'animate-pulse' : ''} />
                {globalRunning ? 'Executando...' : 'Varredura Global'}
              </button>
              {isMasterAdmin && (
                <button
                  onClick={handleFullBackfill}
                  disabled={backfilling}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-foreground text-xs font-medium border border-border hover:bg-muted/80 transition-colors disabled:opacity-50"
                  title="Recalcula as 104 semanas de inflação a partir do histórico de preços"
                >
                  <TrendingUp size={13} className={backfilling ? 'animate-pulse' : ''} />
                  {backfilling ? 'Recalculando...' : 'Recalcular histórico completo'}
                </button>
              )}
            </div>
          </div>

          {backfillProgress && (
            <div
              className="mb-4 px-4 py-3 rounded-lg border border-border bg-card"
              role="progressbar"
              aria-valuenow={backfillProgress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
                <span>Recálculo do histórico · {backfillProgress.label}</span>
                <span className="tabular-nums font-semibold text-foreground">
                  {backfillProgress.percent}%
                </span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${backfillProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {backfillResult && (
            <div
              className={`mb-4 px-4 py-2.5 rounded-lg border text-xs ${
                backfillResult.ok
                  ? 'bg-success/10 text-success border-success/20'
                  : 'bg-danger/10 text-danger border-danger/20'
              }`}
              role="status"
            >
              {backfillResult.message}
            </div>
          )}

          {/* ── KPI Strip ── */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
            <div className="card p-4">
              <p className="text-xs text-muted-foreground mb-1">Redes ativas</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {enabledChains.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{chains.length} total</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-muted-foreground mb-1">Taxa de conclusão</p>
              <p
                className={`text-2xl font-bold tabular-nums ${completionRate >= 90 ? 'text-success' : completionRate >= 70 ? 'text-warning' : 'text-danger'}`}
              >
                {completionRate}%
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {successChains.length} de {enabledChains.length} redes
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-muted-foreground mb-1">Cobertura média</p>
              <p
                className={`text-2xl font-bold tabular-nums ${avgCoverage >= 90 ? 'text-success' : avgCoverage >= 70 ? 'text-warning' : 'text-danger'}`}
              >
                {avgCoverage}%
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">média das redes</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-muted-foreground mb-1">Última varredura</p>
              <p className="text-sm font-bold text-foreground">{latestScan?.run_date ?? '—'}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {fmtNum(latestScan?.products_found)} produtos
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-muted-foreground mb-1">Alertas</p>
              <div className="flex items-center gap-2 mt-1">
                {errorChains.length > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-danger">
                    <XCircle size={12} /> {errorChains.length} erro
                    {errorChains.length > 1 ? 's' : ''}
                  </span>
                )}
                {warningChains.length > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-warning">
                    <AlertTriangle size={12} /> {warningChains.length} aviso
                    {warningChains.length > 1 ? 's' : ''}
                  </span>
                )}
                {errorChains.length === 0 && warningChains.length === 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-success">
                    <CheckCircle2 size={12} /> Tudo OK
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* ── Silent-failure health alerts ── */}
          <div
            className={`card p-4 mb-6 ${
              health == null
                ? ''
                : health.healthy
                  ? 'border-success/30 bg-success/5'
                  : health.alerts.some((a) => a.severity === 'critical')
                    ? 'border-danger/30 bg-danger/5'
                    : 'border-warning/30 bg-warning/5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <Shield size={14} className="text-primary" />
                <h2 className="text-sm font-bold text-foreground">Saúde da coleta de preços</h2>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>
                  Último preço gravado:{' '}
                  <strong className="text-foreground">
                    {health?.last_price_saved_at ? timeAgo(health.last_price_saved_at) : '—'}
                  </strong>
                </span>
                {stuckCount > 0 && (
                  <button
                    onClick={handleCloseStale}
                    disabled={closingStale}
                    className="px-2.5 py-1 rounded-lg bg-warning/10 text-warning border border-warning/20 font-semibold hover:bg-warning/20 disabled:opacity-50"
                  >
                    {closingStale ? 'Fechando...' : `Fechar ${stuckCount} execução(ões) travada(s)`}
                  </button>
                )}
              </div>
            </div>
            {health == null ? (
              <p className="text-xs text-muted-foreground">
                Verificação de saúde indisponível (aplique a migração
                20261022090000_scan_run_monitoring.sql).
              </p>
            ) : health.healthy ? (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-success">
                <CheckCircle2 size={13} /> Nenhuma falha silenciosa detectada: dados atualizados,
                última execução sem pendências.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {health.alerts.map((a, idx) => (
                  <li
                    key={`${a.code}-${idx}`}
                    className={`flex items-start gap-2 text-xs rounded-lg border px-3 py-2 ${
                      a.severity === 'critical'
                        ? 'bg-danger/10 border-danger/20 text-danger'
                        : 'bg-warning/10 border-warning/20 text-warning'
                    }`}
                  >
                    {a.severity === 'critical' ? (
                      <XCircle size={13} className="flex-shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">{a.title}</p>
                      {a.detail && <p className="text-foreground/70 mt-0.5">{a.detail}</p>}
                      {a.chains && a.chains.length > 0 && (
                        <p className="text-foreground/70 mt-0.5">
                          {a.chains
                            .slice(0, 8)
                            .map((c) => c.chain_name)
                            .join(', ')}
                          {a.chains.length > 8 ? ` e mais ${a.chains.length - 8}` : ''}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* ── Left: Chain Trigger Grid ── */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              {/* Trigger Results Panel */}
              <GlobalScanReportPanel summary={lastSummary} />
              {showResultsPanel && triggerStates.length > 0 && (
                <div className="card p-4 border-primary/20 bg-primary/3">
                  <button
                    aria-expanded={showResultsPanel}
                    onClick={() => setShowResultsPanel((v) => !v)}
                    className="flex items-center justify-between w-full mb-3"
                  >
                    <div className="flex items-center gap-2">
                      <Activity size={14} className="text-primary" />
                      <span className="text-sm font-semibold text-foreground">
                        Resultados em Tempo Real
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {runningCount > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                          {runningCount} executando
                        </span>
                      )}
                      {successCount > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-success/10 text-success font-semibold">
                          {successCount} ✓
                        </span>
                      )}
                      {errorCount > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-danger/10 text-danger font-semibold">
                          {errorCount} ✗
                        </span>
                      )}
                      {showResultsPanel ? (
                        <ChevronUp size={14} className="text-muted-foreground" />
                      ) : (
                        <ChevronDown size={14} className="text-muted-foreground" />
                      )}
                    </div>
                  </button>
                  <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                    {triggerStates.map((r) => (
                      <div
                        key={r.chainId}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-all ${
                          r.status === 'running'
                            ? 'bg-primary/5 border-primary/20'
                            : r.status === 'success'
                              ? 'bg-success/5 border-success/20'
                              : r.status === 'error'
                                ? 'bg-danger/5 border-danger/20'
                                : 'bg-muted/30 border-border'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {r.status === 'running' && (
                            <RefreshCw
                              size={11}
                              className="text-primary animate-spin flex-shrink-0"
                            />
                          )}
                          {r.status === 'success' && (
                            <CheckCircle2 size={11} className="text-success flex-shrink-0" />
                          )}
                          {r.status === 'error' && (
                            <XCircle size={11} className="text-danger flex-shrink-0" />
                          )}
                          {r.status === 'idle' && (
                            <Clock size={11} className="text-muted-foreground flex-shrink-0" />
                          )}
                          <span className="font-medium text-foreground truncate">
                            {r.chainName}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0 ml-2">
                          {r.status === 'running' && (
                            <span className="text-primary tabular-nums">
                              {elapsed(r.startedAt)}
                            </span>
                          )}
                          {r.status === 'success' && (
                            <>
                              <span className="text-muted-foreground tabular-nums">
                                {fmtNum(r.productsFound)} produtos
                              </span>
                              <span className="text-success tabular-nums">
                                {elapsed(r.startedAt, r.finishedAt)}
                              </span>
                            </>
                          )}
                          {r.status === 'error' && (
                            <span className="text-danger truncate max-w-[140px]">
                              {r.message ?? 'Erro'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {runningCount === 0 && (
                    <button
                      onClick={() => {
                        setTriggerStates([]);
                        setShowResultsPanel(false);
                      }}
                      className="mt-3 w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Limpar resultados
                    </button>
                  )}
                </div>
              )}

              {/* Chain List */}
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">Disparo por Rede</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Clique em &quot;Disparar&quot; para iniciar varredura manual
                    </p>
                  </div>
                  {lastRefreshed && (
                    <span className="text-xs text-muted-foreground">
                      Atualizado {timeAgo(lastRefreshed.toISOString())}
                    </span>
                  )}
                </div>

                {loading ? (
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="h-16 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : enabledChains.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground text-sm">
                    Nenhuma rede habilitada encontrada
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {enabledChains.map((chain) => {
                      const triggerState = triggerStates.find((r) => r.chainId === chain.id);
                      const isRunning = triggerState?.status === 'running';
                      const isSelected = selectedChainId === chain.id;
                      const isFailed =
                        chain.scan_status === 'error' ||
                        chain.scan_status === 'failed' ||
                        triggerState?.status === 'error';
                      const emailState = emailNotifyStates.find((r) => r.chainId === chain.id);
                      const isSending = emailState?.status === 'sending';
                      const isSent = emailState?.status === 'sent';

                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={clickOnKey}
                          aria-pressed={isSelected}
                          key={chain.id}
                          onClick={() => setSelectedChainId(isSelected ? null : chain.id)}
                          className={`flex flex-col gap-2 p-3 rounded-xl border cursor-pointer transition-all duration-200 ${
                            isRunning
                              ? 'bg-primary/5 border-primary/25'
                              : isSelected
                                ? 'bg-accent/5 border-accent/25'
                                : 'bg-muted/20 border-border hover:bg-muted/40 hover:border-border/80'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isRunning ? (
                                <RefreshCw
                                  size={13}
                                  className="text-primary animate-spin flex-shrink-0"
                                />
                              ) : triggerState?.status === 'success' ? (
                                <CheckCircle2 size={13} className="text-success flex-shrink-0" />
                              ) : triggerState?.status === 'error' ? (
                                <XCircle size={13} className="text-danger flex-shrink-0" />
                              ) : (
                                <StatusDot status={chain.scan_status} />
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-foreground truncate">
                                  {chain.short_name ?? chain.name}
                                </p>
                                {chain.last_scan_at && !isRunning && (
                                  <p className="text-xs text-muted-foreground">
                                    Último scan: {timeAgo(chain.last_scan_at)}
                                  </p>
                                )}
                                {isRunning && (
                                  <p className="text-xs text-primary">
                                    Executando há {elapsed(triggerState?.startedAt)}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <ScanStatusBadge
                                status={
                                  isRunning
                                    ? 'running'
                                    : triggerState?.status === 'success'
                                      ? 'completed'
                                      : triggerState?.status === 'error'
                                        ? 'error'
                                        : chain.scan_status
                                }
                              />
                              {isFailed && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    sendFailureNotification(chain);
                                  }}
                                  disabled={isSending || isSent}
                                  title={
                                    isSent
                                      ? emailState?.message
                                      : 'Notificar stakeholders por e-mail'
                                  }
                                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                                    isSent
                                      ? 'bg-success/10 text-success border border-success/20'
                                      : emailState?.status === 'error'
                                        ? 'bg-danger/10 text-danger border border-danger/20 hover:bg-danger/20'
                                        : 'bg-warning/10 text-warning border border-warning/20 hover:bg-warning/20'
                                  }`}
                                >
                                  {isSending ? (
                                    <RefreshCw size={10} className="animate-spin" />
                                  ) : isSent ? (
                                    <CheckCircle2 size={10} />
                                  ) : (
                                    <Mail size={10} />
                                  )}
                                  {isSending ? 'Enviando…' : isSent ? 'Enviado' : 'Notificar'}
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerChainScan(chain);
                                }}
                                disabled={isRunning || globalRunning || !canTriggerScan}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors disabled:opacity-40"
                              >
                                <Play size={10} />
                                {isRunning ? 'Executando' : 'Disparar'}
                              </button>
                            </div>
                          </div>

                          <CoverageBar rate={chain.coverage_rate ?? 0} />

                          {triggerState?.status === 'error' && (
                            <p className="text-xs text-danger">{triggerState.message}</p>
                          )}
                          {triggerState?.status === 'success' && (
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Package size={10} /> {fmtNum(triggerState.productsFound)} produtos
                              </span>
                              <span className="flex items-center gap-1">
                                <TrendingUp size={10} /> {fmtNum(triggerState.priceChanges)}{' '}
                                mudanças
                              </span>
                              <span className="text-success">
                                {elapsed(triggerState.startedAt, triggerState.finishedAt)}
                              </span>
                            </div>
                          )}
                          {emailState?.status === 'sent' && (
                            <p className="text-xs text-success flex items-center gap-1">
                              <CheckCircle2 size={10} /> {emailState.message}
                            </p>
                          )}
                          {emailState?.status === 'error' && (
                            <p className="text-xs text-danger flex items-center gap-1">
                              <XCircle size={10} /> {emailState.message}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* ── Right Column ── */}
            <div className="flex flex-col gap-4">
              {/* Coverage Chart */}
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Target size={14} className="text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Cobertura por Rede</h2>
                </div>
                {loading ? (
                  <div className="h-52 bg-muted animate-pulse rounded-lg" />
                ) : coverageChartData.length === 0 ? (
                  <div className="h-52 flex items-center justify-center text-xs text-muted-foreground">
                    Sem dados de cobertura
                  </div>
                ) : (
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        accessibilityLayer
                        data={coverageChartData}
                        margin={{ top: 4, right: 4, left: -24, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--color-border, #e5e7eb)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 9, fill: 'var(--color-muted-foreground, #6b7280)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fontSize: 9, fill: 'var(--color-muted-foreground, #6b7280)' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${v}%`}
                        />
                        <Tooltip
                          formatter={(v: number) => [`${v}%`, 'Cobertura']}
                          labelFormatter={(l) =>
                            coverageChartData.find((d) => d.name === l)?.fullName ?? l
                          }
                          contentStyle={{
                            background: 'var(--color-card, #fff)',
                            border: '1px solid var(--color-border, #e5e7eb)',
                            borderRadius: 8,
                            fontSize: 11,
                          }}
                        />
                        <Bar dataKey="cobertura" radius={[4, 4, 0, 0]} maxBarSize={28}>
                          {coverageChartData.map((entry, i) => (
                            <Cell key={i} fill={barFill(entry.cobertura)} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Completion Rate History */}
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-4">
                  <BarChart3 size={14} className="text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Histórico de Execuções</h2>
                </div>
                {loading ? (
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="h-9 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : scanRuns.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    Nenhuma varredura registrada
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {scanRuns.slice(0, 8).map((scan) => {
                      const stuck = isStuckRun(scan);
                      const pct = runOutcomePct(scan);
                      const barColor =
                        pct == null
                          ? 'bg-muted-foreground/30'
                          : pct >= 90
                            ? 'bg-success'
                            : pct >= 50
                              ? 'bg-warning'
                              : 'bg-danger';
                      return (
                        <div
                          key={scan.id}
                          className="flex flex-col gap-1.5 px-3 py-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            {stuck ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
                                <XCircle size={10} /> Travada
                              </span>
                            ) : (
                              <ScanStatusBadge status={scan.run_status} />
                            )}
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {fmtDateTime(scan.started_at ?? scan.created_at)}
                            </span>
                          </div>
                          <div className="h-1 bg-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${pct ?? 0}%` }}
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                            <span>{pct == null ? 'cobertura —' : `cobertura ${pct}%`}</span>
                            <span>duração {fmtDuration(scan.duration_ms)}</span>
                            <span>
                              redes {scan.chains_with_data ?? '—'}/{scan.chains_scanned ?? '—'}
                            </span>
                            <span>preços {fmtNum(scan.prices_saved ?? scan.products_found)}</span>
                            {(scan.retry_count ?? 0) > 0 && (
                              <span>{scan.retry_count} retentativa(s)</span>
                            )}
                          </div>
                          {(scan.error_summary || stuck) && (
                            <p className="text-[11px] text-foreground/70">
                              {stuck
                                ? 'Sem fechamento há mais de 10 min: provável estouro do tempo limite da função. Será fechada como falha automaticamente.'
                                : scan.error_summary}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Per-chain transparency of the latest scan day */}
              {runChainDetails.length > 0 && (
                <div className="card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Target size={14} className="text-primary" />
                      <h2 className="text-sm font-bold text-foreground">Resultado por rede</h2>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {runChainDetailsLabel}
                    </span>
                  </div>
                  <ChainDetailTable rows={runChainDetails} />
                </div>
              )}

              {/* Chain Detail Panel */}
              {selectedChain && (
                <div className="card p-4 border-accent/20 bg-accent/3">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-foreground">
                      {selectedChain.short_name ?? selectedChain.name}
                    </h3>
                    <button
                      onClick={() => setSelectedChainId(null)}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Fechar
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Cobertura</p>
                      <p
                        className={`text-lg font-bold tabular-nums ${coverageTextColor(selectedChain.coverage_rate ?? 0)}`}
                      >
                        {selectedChain.coverage_rate ?? 0}%
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Lojas</p>
                      <p className="text-lg font-bold text-foreground tabular-nums">
                        {fmtNum(selectedChain.stores)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Status</p>
                      <ScanStatusBadge status={selectedChain.scan_status} />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Último scan</p>
                      <p className="text-xs font-semibold text-foreground">
                        {timeAgo(selectedChain.last_scan_at)}
                      </p>
                    </div>
                  </div>
                  {(selectedChain.scan_status === 'error' ||
                    selectedChain.scan_status === 'failed') &&
                    (() => {
                      const emailState = emailNotifyStates.find(
                        (r) => r.chainId === selectedChain.id
                      );
                      const isSending = emailState?.status === 'sending';
                      const isSent = emailState?.status === 'sent';
                      return (
                        <div className="mb-3 p-3 rounded-lg bg-danger/5 border border-danger/20">
                          <div className="flex items-start gap-2 mb-2">
                            <AlertTriangle size={13} className="text-danger flex-shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-danger">
                                Varredura com falha
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Notifique os stakeholders sobre esta falha por e-mail.
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => sendFailureNotification(selectedChain)}
                            disabled={isSending || isSent}
                            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                              isSent
                                ? 'bg-success/10 text-success border border-success/20'
                                : 'bg-danger text-white hover:bg-danger/90'
                            }`}
                          >
                            {isSending ? (
                              <>
                                <RefreshCw size={11} className="animate-spin" /> Enviando
                                notificação…
                              </>
                            ) : isSent ? (
                              <>
                                <CheckCircle2 size={11} />{' '}
                                {emailState?.message ?? 'Notificação enviada'}
                              </>
                            ) : (
                              <>
                                <Send size={11} /> Notificar Stakeholders por E-mail
                              </>
                            )}
                          </button>
                          {emailState?.status === 'error' && (
                            <p className="mt-2 text-xs text-danger text-center">
                              {emailState.message}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  <button
                    onClick={() => triggerChainScan(selectedChain)}
                    disabled={
                      triggerStates.find((r) => r.chainId === selectedChain.id)?.status ===
                        'running' ||
                      globalRunning ||
                      !canTriggerScan
                    }
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
                  >
                    <Play size={11} />
                    Disparar varredura para {selectedChain.short_name ?? selectedChain.name}
                  </button>
                </div>
              )}

              {/* Summary Stats */}
              <div className="card p-4">
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-3">
                  Resumo de Status
                </h3>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={13} className="text-success" />
                      <span className="text-xs text-foreground">Sucesso</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-1.5 rounded-full bg-success"
                        style={{
                          width: `${enabledChains.length > 0 ? (successChains.length / enabledChains.length) * 80 : 0}px`,
                        }}
                      />
                      <span className="text-xs font-bold text-success tabular-nums">
                        {successChains.length}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={13} className="text-warning" />
                      <span className="text-xs text-foreground">Aviso</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-1.5 rounded-full bg-warning"
                        style={{
                          width: `${enabledChains.length > 0 ? (warningChains.length / enabledChains.length) * 80 : 0}px`,
                        }}
                      />
                      <span className="text-xs font-bold text-warning tabular-nums">
                        {warningChains.length}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <XCircle size={13} className="text-danger" />
                      <span className="text-xs text-foreground">Erro</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-1.5 rounded-full bg-danger"
                        style={{
                          width: `${enabledChains.length > 0 ? (errorChains.length / enabledChains.length) * 80 : 0}px`,
                        }}
                      />
                      <span className="text-xs font-bold text-danger tabular-nums">
                        {errorChains.length}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-border">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      Inflação média (última varredura)
                    </span>
                    <span
                      className={`text-xs font-bold tabular-nums ${(latestScan?.avg_inflation ?? 0) > 0 ? 'text-danger' : 'text-success'}`}
                    >
                      {fmtPct(latestScan?.avg_inflation)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs text-muted-foreground">Mudanças de preço</span>
                    <span className="text-xs font-bold text-foreground tabular-nums">
                      {fmtNum(latestScan?.price_changes)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <CatalogoRealSection />
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
