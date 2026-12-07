'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Play,
  Zap,
  Activity,
  Package,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  fetchChains,
  fetchScanHistory,
  fetchLatestChainResults,
  type ScanChainResult,
} from '@/lib/services/dbService';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { startAndRunGlobalScan, type GlobalScanSummary } from '@/lib/services/globalScan';
import GlobalScanReportPanel from '@/components/GlobalScanReportPanel';

// ── Types ─────────────────────────────────────────────────────
interface Chain {
  id: string;
  name: string;
  short_name?: string | null;
  scan_status?: string | null;
  last_scan?: string | null;
  last_scan_at?: string | null;
  coverage_rate?: number | null;
  enabled?: boolean | null;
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

interface ChainTriggerResult {
  chainId: string;
  chainName: string;
  status: 'idle' | 'running' | 'success' | 'error';
  message?: string;
  productsFound?: number;
  priceChanges?: number;
  startedAt?: number;
  finishedAt?: number;
}

// ── Helpers ───────────────────────────────────────────────────
function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR');
}

function fmtPct(n: number | null | undefined): string {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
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

// ── Sub-components ────────────────────────────────────────────
function StatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'completed' || status === 'success')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
        <CheckCircle2 size={10} /> Completo
      </span>
    );
  if (status === 'partial' || status === 'warning')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
        <AlertTriangle size={10} /> Parcial
      </span>
    );
  if (status === 'error' || status === 'failed')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
        <XCircle size={10} /> Erro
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
  const color = rate >= 95 ? 'bg-success' : rate >= 80 ? 'bg-warning' : 'bg-danger';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${rate}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground w-8 text-right">{rate}%</span>
    </div>
  );
}

function TriggerResultRow({ result }: { result: ChainTriggerResult }) {
  const durationStr = elapsed(result.startedAt, result.finishedAt);
  return (
    <div
      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-all duration-300 ${
        result.status === 'running'
          ? 'bg-primary/5 border-primary/20'
          : result.status === 'success'
            ? 'bg-success/5 border-success/20'
            : result.status === 'error'
              ? 'bg-danger/5 border-danger/20'
              : 'bg-muted/30 border-border'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {result.status === 'running' && (
          <RefreshCw size={12} className="text-primary animate-spin flex-shrink-0" />
        )}
        {result.status === 'success' && (
          <CheckCircle2 size={12} className="text-success flex-shrink-0" />
        )}
        {result.status === 'error' && <XCircle size={12} className="text-danger flex-shrink-0" />}
        {result.status === 'idle' && (
          <Clock size={12} className="text-muted-foreground flex-shrink-0" />
        )}
        <span className="font-medium text-foreground truncate">{result.chainName}</span>
      </div>
      <div className="flex items-center gap-3 flex-shrink-0 ml-2">
        {result.status === 'success' && (
          <>
            <span className="text-muted-foreground tabular-nums">
              {fmtNum(result.productsFound)} produtos
            </span>
            <span className="text-muted-foreground tabular-nums">
              {fmtNum(result.priceChanges)} mudanças
            </span>
          </>
        )}
        {result.status === 'error' && (
          <span className="text-danger truncate max-w-[160px]">
            {result.message ?? 'Erro desconhecido'}
          </span>
        )}
        {result.status === 'running' && (
          <span className="text-primary tabular-nums">{durationStr}</span>
        )}
        {result.status !== 'idle' && durationStr && result.status !== 'running' && (
          <span className="text-muted-foreground tabular-nums">{durationStr}</span>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function MonitorScanPage() {
  const { canTriggerScan } = useAuth();
  const [chains, setChains] = useState<Chain[]>([]);
  const [scanRuns, setScanRuns] = useState<ScanRun[]>([]);
  const [chainResults, setChainResults] = useState<Record<string, ScanChainResult>>({});
  const [loading, setLoading] = useState(true);
  const [triggerResults, setTriggerResults] = useState<ChainTriggerResult[]>([]);
  const [globalTriggerRunning, setGlobalTriggerRunning] = useState(false);
  const [lastSummary, setLastSummary] = useState<GlobalScanSummary | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const autoRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [tick, setTick] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [chainsData, runsData, resultsData] = await Promise.all([
      fetchChains(),
      fetchScanHistory(10),
      fetchLatestChainResults(),
    ]);
    setChains((chainsData as Chain[]) ?? []);
    setScanRuns((runsData as ScanRun[]) ?? []);
    setChainResults(resultsData ?? {});
    setLastRefreshed(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reload automatically when a scan job persists new per-chain results
  useEffect(() => {
    const supabase = createClient();
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`monitor-scan-chain-results-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scan_chain_results' }, () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => loadData(), 1500);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'scan_runs' }, () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => loadData(), 1500);
      })
      .subscribe();
    return () => {
      if (debounce) clearTimeout(debounce);
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  // tick for elapsed timers
  useEffect(() => {
    tickRef.current = setInterval(() => setTick((t) => t + 1), 1000);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);

  // auto-refresh toggle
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

  // Trigger global scan (all chains)
  async function triggerGlobalScan() {
    setGlobalTriggerRunning(true);
    setShowResults(true);

    // Initialize all chains as running
    const initial: ChainTriggerResult[] = chains
      .filter((c) => c.enabled !== false)
      .map((c) => ({
        chainId: c.id,
        chainName: c.short_name ?? c.name,
        status: 'running',
        startedAt: Date.now(),
      }));
    setTriggerResults(initial);

    try {
      // Full catalogue scan: all 10 chunks, awaited one by one
      const summary = await startAndRunGlobalScan();
      setLastSummary(summary);
      const now = Date.now();
      if (summary.ok || summary.completedChunks > 0) {
        setTriggerResults((prev) =>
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
        setTriggerResults((prev) =>
          prev.map((r) => ({
            ...r,
            status: 'error',
            finishedAt: now,
            message: summary.errorMessage ?? 'Falha na varredura',
          }))
        );
      }
    } catch (err) {
      const now = Date.now();
      setTriggerResults((prev) =>
        prev.map((r) => ({
          ...r,
          status: 'error',
          finishedAt: now,
          message: String(err),
        }))
      );
    } finally {
      setGlobalTriggerRunning(false);
    }
  }

  // Trigger scan for a single chain
  async function triggerChainScan(chain: Chain) {
    setShowResults(true);
    const startedAt = Date.now();

    setTriggerResults((prev) => {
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

      setTriggerResults((prev) =>
        prev.map((r) =>
          r.chainId === chain.id
            ? {
                ...r,
                status: res.ok ? 'success' : 'error',
                finishedAt: now,
                productsFound: json?.data?.products_found ?? undefined,
                priceChanges: json?.data?.price_changes ?? undefined,
                message: res.ok ? undefined : (json?.error ?? 'Falha'),
              }
            : r
        )
      );

      if (res.ok) setTimeout(() => loadData(), 2000);
    } catch (err) {
      const now = Date.now();
      setTriggerResults((prev) =>
        prev.map((r) =>
          r.chainId === chain.id
            ? { ...r, status: 'error', finishedAt: now, message: String(err) }
            : r
        )
      );
    }
  }

  const enabledChains = chains.filter((c) => c.enabled !== false);
  const successCount = triggerResults.filter((r) => r.status === 'success').length;
  const errorCount = triggerResults.filter((r) => r.status === 'error').length;
  const runningCount = triggerResults.filter((r) => r.status === 'running').length;
  const latestScan = scanRuns[0] ?? null;

  // Suppress unused tick warning — used to force re-render for elapsed timers
  void tick;

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto">
          {/* ── Header ── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Activity size={16} className="text-primary" />
                </div>
                <h1 className="text-xl font-bold text-foreground">Monitor de Varreduras</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Status por rede · atualizações manuais de preço em tempo real
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                aria-pressed={autoRefresh}
                onClick={() => setAutoRefresh((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                  autoRefresh
                    ? 'bg-success/10 text-success border-success/20 hover:bg-success/20'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                }`}
                title={autoRefresh ? 'Auto-refresh ativo (30s)' : 'Ativar auto-refresh'}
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
              <button
                onClick={triggerGlobalScan}
                disabled={globalTriggerRunning || loading || !canTriggerScan}
                title={
                  canTriggerScan
                    ? undefined
                    : 'Apenas o Master Admin pode iniciar varreduras manuais'
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Zap size={13} className={globalTriggerRunning ? 'animate-pulse' : ''} />
                {globalTriggerRunning ? 'Executando...' : 'Varredura Global'}
              </button>
            </div>
          </div>

          {/* ── KPI Strip ── */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            <div className="card p-4">
              <p className="metric-label text-xs mb-1">Redes monitoradas</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {enabledChains.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{chains.length} total</p>
            </div>
            <div className="card p-4">
              <p className="metric-label text-xs mb-1">Última varredura</p>
              <p className="text-sm font-bold text-foreground">{latestScan?.run_date ?? '—'}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{latestScan?.run_time ?? ''}</p>
            </div>
            <div className="card p-4">
              <p className="metric-label text-xs mb-1">Produtos encontrados</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {fmtNum(latestScan?.products_found)}
              </p>
              <p className="text-xs text-success mt-0.5">
                +{fmtNum(latestScan?.new_products)} novos
              </p>
            </div>
            <div className="card p-4">
              <p className="metric-label text-xs mb-1">Inflação média</p>
              <p
                className={`text-2xl font-bold tabular-nums ${(latestScan?.avg_inflation ?? 0) > 0 ? 'text-danger' : 'text-success'}`}
              >
                {fmtPct(latestScan?.avg_inflation)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {fmtNum(latestScan?.price_changes)} mudanças
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* ── Chain Status Grid ── */}
            <div className="lg:col-span-3">
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="section-header">Status por Rede</h2>
                  {lastRefreshed && (
                    <span className="text-xs text-muted-foreground">
                      Atualizado {timeAgo(lastRefreshed.toISOString())}
                    </span>
                  )}
                </div>

                {loading ? (
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-14 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : enabledChains.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground text-sm">
                    Nenhuma rede habilitada encontrada
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {enabledChains.map((chain) => {
                      const result = triggerResults.find((r) => r.chainId === chain.id);
                      const isRunning = result?.status === 'running';
                      return (
                        <div
                          key={chain.id}
                          className={`flex flex-col gap-2 p-3 rounded-lg border transition-all duration-200 ${
                            isRunning
                              ? 'bg-primary/5 border-primary/20'
                              : 'bg-muted/20 border-border hover:bg-muted/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {isRunning ? (
                                <RefreshCw
                                  size={13}
                                  className="text-primary animate-spin flex-shrink-0"
                                />
                              ) : result?.status === 'success' ? (
                                <CheckCircle2 size={13} className="text-success flex-shrink-0" />
                              ) : result?.status === 'error' ? (
                                <XCircle size={13} className="text-danger flex-shrink-0" />
                              ) : (
                                <div
                                  className={`w-2 h-2 rounded-full flex-shrink-0 ${
                                    chain.scan_status === 'success' ||
                                    chain.scan_status === 'completed'
                                      ? 'bg-success'
                                      : chain.scan_status === 'warning' ||
                                          chain.scan_status === 'partial'
                                        ? 'bg-warning'
                                        : chain.scan_status === 'error'
                                          ? 'bg-danger'
                                          : 'bg-muted-foreground/40'
                                  }`}
                                />
                              )}
                              <span className="text-sm font-medium text-foreground truncate">
                                {chain.short_name ?? chain.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {result?.status === 'running' && (
                                <span className="text-xs text-primary tabular-nums">
                                  {elapsed(result.startedAt)}
                                </span>
                              )}
                              {result?.status === 'success' && (
                                <span className="text-xs text-success tabular-nums">
                                  {elapsed(result.startedAt, result.finishedAt)}
                                </span>
                              )}
                              {!result && (chain.last_scan ?? chain.last_scan_at) && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  {timeAgo(chain.last_scan ?? chain.last_scan_at)}
                                </span>
                              )}
                              <button
                                onClick={() => triggerChainScan(chain)}
                                disabled={isRunning || globalTriggerRunning || !canTriggerScan}
                                className="flex items-center gap-1 px-2 py-1 rounded-md bg-primary/10 text-primary text-xs font-medium hover:bg-primary/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                title={
                                  canTriggerScan
                                    ? `Disparar varredura para ${chain.short_name ?? chain.name}`
                                    : 'Apenas o Master Admin pode iniciar varreduras manuais'
                                }
                              >
                                <Play size={10} />
                                {isRunning ? 'Executando' : 'Disparar'}
                              </button>
                            </div>
                          </div>
                          <CoverageBar rate={Math.round(Number(chain.coverage_rate ?? 0))} />
                          {result?.status === 'error' && (
                            <p className="text-xs text-danger">{result.message}</p>
                          )}
                          {!result && chainResults[chain.id] && (
                            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Package size={10} /> {fmtNum(chainResults[chain.id].productsFound)}{' '}
                                produtos
                              </span>
                              <span className="flex items-center gap-1">
                                <TrendingUp size={10} />{' '}
                                {fmtNum(chainResults[chain.id].priceChanges)} mudanças
                              </span>
                              {chainResults[chain.id].avgPrice != null && (
                                <span className="tabular-nums">
                                  Preço médio R${' '}
                                  {Number(chainResults[chain.id].avgPrice)
                                    .toFixed(2)
                                    .replace('.', ',')}
                                </span>
                              )}
                              {chainResults[chain.id].dataSource === 'simulated' && (
                                <span className="px-1.5 py-0.5 rounded bg-warning/10 text-warning border border-warning/20 font-medium">
                                  simulado
                                </span>
                              )}
                              {chainResults[chain.id].resultStatus !== 'success' &&
                                chainResults[chain.id].errorMessage && (
                                  <span
                                    className="text-danger truncate max-w-[220px]"
                                    title={chainResults[chain.id].errorMessage ?? undefined}
                                  >
                                    {chainResults[chain.id].errorMessage}
                                  </span>
                                )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* ── Right Column ── */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              {/* Trigger Results Panel */}
              <GlobalScanReportPanel summary={lastSummary} />
              {showResults && triggerResults.length > 0 && (
                <div className="card p-4">
                  <button
                    aria-expanded={showResults}
                    onClick={() => setShowResults((v) => !v)}
                    className="flex items-center justify-between w-full mb-3"
                  >
                    <div className="flex items-center gap-2">
                      <Zap size={14} className="text-primary" />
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
                      {showResults ? (
                        <ChevronUp size={14} className="text-muted-foreground" />
                      ) : (
                        <ChevronDown size={14} className="text-muted-foreground" />
                      )}
                    </div>
                  </button>
                  <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto scrollbar-thin">
                    {triggerResults.map((r) => (
                      <TriggerResultRow key={r.chainId} result={r} />
                    ))}
                  </div>
                  {triggerResults.length > 0 && runningCount === 0 && (
                    <button
                      onClick={() => setTriggerResults([])}
                      className="mt-3 w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Limpar resultados
                    </button>
                  )}
                </div>
              )}

              {/* Recent Scan History */}
              <div className="card p-4">
                <h2 className="section-header mb-3">Histórico Recente</h2>
                {loading ? (
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-10 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : scanRuns.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    Nenhuma varredura registrada
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {scanRuns.map((scan) => (
                      <div
                        key={scan.id}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <StatusBadge status={scan.run_status} />
                          <span className="text-xs text-muted-foreground tabular-nums truncate">
                            {scan.run_date}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                          <span className="text-xs font-semibold text-foreground tabular-nums">
                            {fmtNum(scan.products_found)}
                          </span>
                          <span className="text-xs text-muted-foreground">produtos</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Next scheduled scan */}
              <div className="card p-4 bg-primary/5 border-primary/15">
                <div className="flex items-center gap-2 mb-2">
                  <Clock size={14} className="text-primary" />
                  <span className="text-sm font-semibold text-primary">
                    Próxima varredura automática
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Sábado às 02:00 (agendamento semanal)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Use &quot;Varredura Global&quot; para disparar manualmente a qualquer momento.
                </p>
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
