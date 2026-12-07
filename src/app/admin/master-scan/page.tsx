'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Zap,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Activity,
  Shield,
  Play,
  Layers,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Wifi,
  WifiOff,
  ListChecks,
  Timer,
  TrendingUp,
  Package,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { runGlobalScan, type GlobalScanSummary } from '@/lib/services/globalScan';
import GlobalScanReportPanel from '@/components/GlobalScanReportPanel';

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
  region?: string | null;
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
}

interface ScanProgress {
  scan_id: string;
  total_chunks: number;
  completed_chunks: number;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  error_message: string | null;
  triggered_by: string | null;
}

interface QueueItem {
  chunk: number;
  status: 'scheduled' | 'triggered' | 'error';
  scheduledAt: string;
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

function timeAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `há ${days}d`;
  return `há ${Math.floor(days / 30)} mês`;
}

function fmtDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ── Sub-components ─────────────────────────────────────────────
function StatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'completed' || status === 'success')
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={11} /> Completo
      </span>
    );
  if (status === 'partial' || status === 'warning')
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={11} /> Parcial
      </span>
    );
  if (status === 'error' || status === 'failed')
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={11} /> Falhou
      </span>
    );
  if (status === 'running')
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
        <RefreshCw size={11} className="animate-spin" /> Executando
      </span>
    );
  if (status === 'cancelled')
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
        <XCircle size={11} /> Cancelada
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
      <Clock size={11} /> Aguardando
    </span>
  );
}

function ChainStatusDot({ status }: { status: string | null | undefined }) {
  if (status === 'success' || status === 'completed')
    return <span className="w-2 h-2 rounded-full bg-success flex-shrink-0" title="Sucesso" />;
  if (status === 'warning' || status === 'partial')
    return <span className="w-2 h-2 rounded-full bg-warning flex-shrink-0" title="Parcial" />;
  if (status === 'error' || status === 'failed')
    return <span className="w-2 h-2 rounded-full bg-danger flex-shrink-0" title="Falhou" />;
  return (
    <span className="w-2 h-2 rounded-full bg-muted-foreground/30 flex-shrink-0" title="Sem dados" />
  );
}

function ProgressBar({
  value,
  max,
  colorClass = 'bg-primary',
}: {
  value: number;
  max: number;
  colorClass?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-700 ${colorClass}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────
export default function MasterScanDashboardPage() {
  const [chains, setChains] = useState<Chain[]>([]);
  const [scanRuns, setScanRuns] = useState<ScanRun[]>([]);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [triggerResult, setTriggerResult] = useState<{
    ok: boolean;
    message: string;
    chunks?: QueueItem[];
  } | null>(null);
  const [lastSummary, setLastSummary] = useState<GlobalScanSummary | null>(null);
  const [stopping, setStopping] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'success' | 'partial' | 'failed'>(
    'all'
  );
  const autoRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [tick, setTick] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  void tick;

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    const [{ data: chainsData }, { data: runsData }, { data: progressData }] = await Promise.all([
      supabase
        .from('supermarket_chains')
        .select(
          'id, name, short_name, scan_status, last_scan_at:last_scan, coverage_rate, enabled, stores, region:coverage_region'
        )
        .order('stores', { ascending: false }),
      supabase
        .from('scan_runs')
        .select(
          'id, run_date, run_time, chains_scanned, products_found, new_products, price_changes, avg_inflation, run_status, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('scan_progress')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    setChains((chainsData as unknown as Chain[]) ?? []);
    setScanRuns((runsData as ScanRun[]) ?? []);
    setScanProgress(progressData as ScanProgress | null);
    setLastRefreshed(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Tick for live elapsed timers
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

  // Realtime subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`master-scan-dashboard-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scan_runs' }, () =>
        loadData()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scan_progress' }, () =>
        loadData()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  async function triggerGlobalScan() {
    setTriggering(true);
    setTriggerResult(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setTriggerResult({ ok: false, message: 'Sessão expirada. Faça login novamente.' });
        return;
      }
      const res = await fetch('/api/trigger-full-scan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      setTriggerResult({
        ok: res.ok,
        message:
          json.message ??
          (res.ok
            ? 'Varredura iniciada com sucesso.'
            : (json.error ?? 'Erro ao iniciar varredura.')),
      });
      if (res.ok) {
        await loadData();
        // Execute the 10 chunks in sequence from the browser, awaiting each real response
        const summary = await runGlobalScan({
          onProgress: () => {
            void loadData();
          },
        });
        setLastSummary(summary);
        setTriggerResult({
          ok: summary.ok,
          message: summary.ok
            ? `Varredura global concluída: ${summary.completedChunks}/${summary.totalChunks} lotes, ${summary.pricesUpdated} preços gravados.`
            : summary.cancelled
              ? `Varredura interrompida após ${summary.completedChunks}/${summary.totalChunks} lotes.`
              : (summary.errorMessage ?? 'Falha na varredura global.'),
        });
        await loadData();
      }
    } catch (err) {
      setTriggerResult({ ok: false, message: String(err) });
    } finally {
      setTriggering(false);
    }
  }

  async function stopAllScans() {
    if (!window.confirm('Interromper todas as varreduras em andamento e limpar as travadas?'))
      return;
    setStopping(true);
    setTriggerResult(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setTriggerResult({ ok: false, message: 'Sessão expirada. Faça login novamente.' });
        return;
      }
      const res = await fetch('/api/stop-scans', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      setTriggerResult({
        ok: res.ok,
        message: json.message ?? json.error ?? 'Erro ao interromper varreduras.',
      });
      loadData();
    } catch (err) {
      setTriggerResult({ ok: false, message: String(err) });
    } finally {
      setStopping(false);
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
  const unknownChains = enabledChains.filter(
    (c) =>
      !c.scan_status ||
      (c.scan_status !== 'success' &&
        c.scan_status !== 'completed' &&
        c.scan_status !== 'warning' &&
        c.scan_status !== 'partial' &&
        c.scan_status !== 'error' &&
        c.scan_status !== 'failed')
  );

  const avgCoverage =
    enabledChains.length > 0
      ? Math.round(
          enabledChains.reduce((sum, c) => sum + (c.coverage_rate ?? 0), 0) / enabledChains.length
        )
      : 0;

  const latestRun = scanRuns[0] ?? null;

  const filteredRuns = scanRuns.filter((r) => {
    if (historyFilter === 'all') return true;
    if (historyFilter === 'success')
      return r.run_status === 'completed' || r.run_status === 'success';
    if (historyFilter === 'partial')
      return r.run_status === 'partial' || r.run_status === 'warning';
    if (historyFilter === 'failed') return r.run_status === 'error' || r.run_status === 'failed';
    return true;
  });

  const isGlobalRunning = scanProgress?.status === 'running';
  const runningRunsCount = scanRuns.filter((r) => r.run_status === 'running').length;
  const progressPct = scanProgress
    ? Math.round((scanProgress.completed_chunks / Math.max(1, scanProgress.total_chunks)) * 100)
    : 0;

  return (
    <AppLayout>
      <RoleGuard minRole="master_admin">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto space-y-6">
          {/* ── Header ── */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Shield size={20} className="text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">
                  Painel Master — Varredura Global
                </h1>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Disparo manual · fila de execução · histórico por rede
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {lastRefreshed && (
                <span className="text-xs text-muted-foreground hidden sm:block">
                  Atualizado {timeAgo(lastRefreshed.toISOString())}
                </span>
              )}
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
                {autoRefresh ? 'Ao vivo' : 'Manual'}
              </button>
              <button
                onClick={loadData}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground text-xs font-medium hover:bg-muted/80 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>
          </div>

          {/* ── KPI Strip ── */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Activity size={14} className="text-muted-foreground" />
                <span className="text-xs text-muted-foreground font-medium">Redes Ativas</span>
              </div>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {enabledChains.length}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {successChains.length} com sucesso
              </p>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 size={14} className="text-success" />
                <span className="text-xs text-muted-foreground font-medium">Taxa de Sucesso</span>
              </div>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {enabledChains.length > 0
                  ? Math.round((successChains.length / enabledChains.length) * 100)
                  : 0}
                %
              </p>
              <p className="text-xs text-muted-foreground mt-1">{errorChains.length} com falha</p>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <BarChart3 size={14} className="text-primary" />
                <span className="text-xs text-muted-foreground font-medium">Cobertura Média</span>
              </div>
              <p className="text-2xl font-bold text-foreground tabular-nums">{avgCoverage}%</p>
              <p className="text-xs text-muted-foreground mt-1">de todos os produtos</p>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Clock size={14} className="text-muted-foreground" />
                <span className="text-xs text-muted-foreground font-medium">Última Varredura</span>
              </div>
              <p className="text-sm font-bold text-foreground">{timeAgo(latestRun?.created_at)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {latestRun ? fmtDateTime(latestRun.created_at) : '—'}
              </p>
            </div>
          </div>

          {/* ── Global Trigger + Queue Status ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Trigger Panel */}
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <Zap size={16} className="text-primary" />
                <h2 className="text-sm font-bold text-foreground">Disparar Varredura Global</h2>
              </div>
              <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                Inicia uma varredura completa em todas as redes ativas. O processo é dividido em 10
                lotes executados a cada 5 minutos. Exclusivo para <strong>master_admin</strong>.
              </p>

              <div className="flex items-center gap-3 mb-4 p-3 rounded-lg bg-muted/50 border border-border">
                <div className="flex flex-col gap-1 flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Redes a varrer</span>
                    <span className="font-semibold text-foreground">{enabledChains.length}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Lotes</span>
                    <span className="font-semibold text-foreground">10 × 5 min</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Tempo estimado</span>
                    <span className="font-semibold text-foreground">~45 min</span>
                  </div>
                </div>
              </div>

              <button
                onClick={triggerGlobalScan}
                disabled={triggering || isGlobalRunning}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {triggering ? (
                  <>
                    <RefreshCw size={15} className="animate-spin" /> Iniciando…
                  </>
                ) : isGlobalRunning ? (
                  <>
                    <Activity size={15} className="animate-pulse" /> Varredura em andamento…
                  </>
                ) : (
                  <>
                    <Play size={15} /> Iniciar Varredura Global
                  </>
                )}
              </button>

              {(isGlobalRunning || runningRunsCount > 0) && (
                <button
                  onClick={stopAllScans}
                  disabled={stopping}
                  className="w-full mt-3 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-danger/10 text-danger border border-danger/20 text-sm font-semibold hover:bg-danger/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {stopping ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" /> Interrompendo…
                    </>
                  ) : (
                    <>
                      <XCircle size={15} /> Parar varreduras
                      {runningRunsCount > 0 ? ` (${runningRunsCount} em execução)` : ''}
                    </>
                  )}
                </button>
              )}

              {triggerResult && (
                <div
                  className={`mt-3 p-3 rounded-lg text-xs border ${
                    triggerResult.ok
                      ? 'bg-success/10 border-success/20 text-success'
                      : 'bg-danger/10 border-danger/20 text-danger'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {triggerResult.ok ? (
                      <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0" />
                    ) : (
                      <XCircle size={13} className="mt-0.5 flex-shrink-0" />
                    )}
                    <span>{triggerResult.message}</span>
                  </div>
                </div>
              )}
              <GlobalScanReportPanel summary={lastSummary} />
            </div>

            {/* Queue Status Panel */}
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <ListChecks size={16} className="text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Fila de Execução</h2>
                </div>
                {scanProgress && <StatusBadge status={scanProgress.status} />}
              </div>

              {scanProgress ? (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-muted-foreground">Progresso dos lotes</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {scanProgress.completed_chunks}/{scanProgress.total_chunks} ({progressPct}%)
                      </span>
                    </div>
                    <ProgressBar
                      value={scanProgress.completed_chunks}
                      max={scanProgress.total_chunks}
                      colorClass={
                        scanProgress.status === 'completed'
                          ? 'bg-success'
                          : scanProgress.status === 'error'
                            ? 'bg-danger'
                            : 'bg-primary'
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-lg bg-muted/50 border border-border">
                      <p className="text-xs text-muted-foreground mb-0.5">Iniciado em</p>
                      <p className="text-xs font-semibold text-foreground">
                        {fmtDateTime(scanProgress.started_at)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/50 border border-border">
                      <p className="text-xs text-muted-foreground mb-0.5">Concluído em</p>
                      <p className="text-xs font-semibold text-foreground">
                        {fmtDateTime(scanProgress.completed_at)}
                      </p>
                    </div>
                  </div>

                  {scanProgress.error_message && (
                    <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/20">
                      <p className="text-xs text-danger font-medium">
                        Erro: {scanProgress.error_message}
                      </p>
                    </div>
                  )}

                  {/* Chunk grid */}
                  {(triggerResult?.chunks ?? []).length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-2">Lotes agendados</p>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(triggerResult?.chunks ?? []).map((chunk) => (
                          <div
                            key={chunk.chunk}
                            className={`flex flex-col items-center justify-center p-1.5 rounded-lg border text-xs font-semibold ${
                              chunk.status === 'triggered'
                                ? 'bg-success/10 border-success/20 text-success'
                                : chunk.status === 'error'
                                  ? 'bg-danger/10 border-danger/20 text-danger'
                                  : 'bg-muted border-border text-muted-foreground'
                            }`}
                          >
                            <span>#{chunk.chunk}</span>
                            <span className="text-[10px] font-normal mt-0.5 opacity-70">
                              {chunk.status === 'triggered'
                                ? '✓'
                                : chunk.status === 'error'
                                  ? '✗'
                                  : '…'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Timer size={28} className="text-muted-foreground/40 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhuma varredura em andamento</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">
                    Dispare uma varredura global para ver o progresso aqui
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ── Per-Chain Status Grid ── */}
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Layers size={16} className="text-primary" />
                <h2 className="text-sm font-bold text-foreground">Status por Rede</h2>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-success inline-block" />{' '}
                  {successChains.length} ok
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-warning inline-block" />{' '}
                  {warningChains.length} parcial
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-danger inline-block" />{' '}
                  {errorChains.length} falha
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-muted-foreground/30 inline-block" />{' '}
                  {unknownChains.length} sem dados
                </span>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {enabledChains.map((chain) => {
                  const coverageRate = chain.coverage_rate ?? 0;
                  const coverageColor =
                    coverageRate >= 90
                      ? 'bg-success'
                      : coverageRate >= 70
                        ? 'bg-warning'
                        : 'bg-danger';
                  return (
                    <div
                      key={chain.id}
                      className="flex flex-col gap-1.5 p-3 rounded-lg border border-border bg-muted/30 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center gap-1.5">
                        <ChainStatusDot status={chain.scan_status} />
                        <span
                          className="text-xs font-semibold text-foreground truncate flex-1"
                          title={chain.name}
                        >
                          {chain.short_name ?? chain.name}
                        </span>
                      </div>
                      <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${coverageColor}`}
                          style={{ width: `${Math.min(100, coverageRate)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-muted-foreground">
                          {timeAgo(chain.last_scan_at)}
                        </span>
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          {coverageRate}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Scan History ── */}
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-primary" />
                <h2 className="text-sm font-bold text-foreground">Histórico de Varreduras</h2>
                <span className="text-xs text-muted-foreground">
                  ({filteredRuns.length} registros)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'success', 'partial', 'failed'] as const).map((f) => (
                  <button
                    aria-pressed={historyFilter === f}
                    key={f}
                    onClick={() => setHistoryFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      historyFilter === f
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    {f === 'all'
                      ? 'Todos'
                      : f === 'success'
                        ? 'Sucesso'
                        : f === 'partial'
                          ? 'Parcial'
                          : 'Falha'}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : filteredRuns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Activity size={28} className="text-muted-foreground/40 mb-2" />
                <p className="text-sm text-muted-foreground">Nenhuma varredura encontrada</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredRuns.map((run) => {
                  const isExpanded = expandedRunId === run.id;
                  return (
                    <div key={run.id} className="border border-border rounded-lg overflow-hidden">
                      <button
                        onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors text-left"
                      >
                        <StatusBadge status={run.run_status} />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            {fmtDateTime(run.created_at)}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {run.chains_scanned != null ? `${run.chains_scanned} redes` : '—'} ·{' '}
                            {fmtNum(run.products_found)} produtos · {fmtNum(run.price_changes)}{' '}
                            variações
                          </p>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          {run.avg_inflation != null && (
                            <span
                              className={`text-xs font-semibold tabular-nums ${run.avg_inflation > 0 ? 'text-danger' : 'text-success'}`}
                            >
                              {fmtPct(run.avg_inflation)}
                            </span>
                          )}
                          {isExpanded ? (
                            <ChevronUp size={14} className="text-muted-foreground" />
                          ) : (
                            <ChevronDown size={14} className="text-muted-foreground" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 bg-muted/20 border-t border-border">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div>
                              <p className="text-[11px] text-muted-foreground mb-0.5">
                                Redes varridas
                              </p>
                              <p className="text-sm font-bold text-foreground tabular-nums">
                                {fmtNum(run.chains_scanned)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-muted-foreground mb-0.5">
                                Produtos encontrados
                              </p>
                              <div className="flex items-center gap-1.5">
                                <Package size={12} className="text-muted-foreground" />
                                <p className="text-sm font-bold text-foreground tabular-nums">
                                  {fmtNum(run.products_found)}
                                </p>
                                {run.new_products != null && (
                                  <span className="text-xs text-success">
                                    +{fmtNum(run.new_products)} novos
                                  </span>
                                )}
                              </div>
                            </div>
                            <div>
                              <p className="text-[11px] text-muted-foreground mb-0.5">
                                Variações de preço
                              </p>
                              <p className="text-sm font-bold text-foreground tabular-nums">
                                {fmtNum(run.price_changes)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-muted-foreground mb-0.5">
                                Inflação média
                              </p>
                              <div className="flex items-center gap-1">
                                <TrendingUp
                                  size={12}
                                  className={
                                    run.avg_inflation != null && run.avg_inflation > 0
                                      ? 'text-danger'
                                      : 'text-success'
                                  }
                                />
                                <p
                                  className={`text-sm font-bold tabular-nums ${run.avg_inflation != null && run.avg_inflation > 0 ? 'text-danger' : 'text-success'}`}
                                >
                                  {fmtPct(run.avg_inflation)}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
