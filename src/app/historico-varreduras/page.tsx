'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  RefreshCw,
  Activity,
  Package,
  Timer,
  TrendingUp,
  Gauge,
  ShieldAlert,
  Clock,
  Link2Off,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  SkipForward,
  Target,
  Save,
} from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';

interface ChainResultRow {
  run_id: string;
  chain_id: string;
  chain_name: string;
  products_found: number | null;
  products_attempted: number | null;
  products_matched: number | null;
  prices_saved: number | null;
  products_skipped: number | null;
  price_changes: number | null;
  coverage_rate: number | null;
  duration_ms: number | null;
  finished_at: string | null;
  created_at: string | null;
  result_status: string | null;
  error_message: string | null;
}

interface RunOutcome {
  runId: string;
  at: string | null;
  attempted: number;
  succeeded: number;
  failed: number;
  attemptedProducts: number;
  matched: number;
  saved: number;
  skipped: number;
  rows: ChainResultRow[];
}

type FailureCategory = 'access_denied' | 'timeout' | 'no_url' | 'other';

interface ChainFailure {
  chainId: string;
  chainName: string;
  category: FailureCategory;
  reason: string;
  count: number;
  totalScans: number;
  lastAt: string | null;
}

const FAILURE_META: Record<FailureCategory, { label: string; badge: string }> = {
  access_denied: { label: 'Acesso negado', badge: 'bg-danger/10 text-danger' },
  timeout: { label: 'Timeout', badge: 'bg-warning/10 text-warning' },
  no_url: { label: 'Sem URL', badge: 'bg-muted text-muted-foreground' },
  other: { label: 'Outro erro', badge: 'bg-primary/10 text-primary' },
};

function classifyFailure(message: string | null): FailureCategory {
  const m = (message ?? '').toLowerCase();
  if (
    m.includes('bloque') ||
    m.includes('blocked') ||
    m.includes('http 403') ||
    m.includes('http 401') ||
    m.includes('http 429') ||
    m.includes('negado') ||
    m.includes('denied')
  ) {
    return 'access_denied';
  }
  if (
    m.includes('timeout') ||
    m.includes('timed out') ||
    m.includes('aborted') ||
    m.includes('tempo limite')
  ) {
    return 'timeout';
  }
  if (
    m.includes('sem catálogo') ||
    m.includes('sem catalogo') ||
    m.includes('sem url') ||
    m.includes('no url')
  ) {
    return 'no_url';
  }
  return 'other';
}

interface RunRow {
  id: string;
  run_date: string;
  products_found: number | null;
  price_changes: number | null;
}

interface DayPoint {
  key: string;
  label: string;
  coverage: number;
  products: number;
  durationSec: number;
  priceChanges: number;
}

interface ChainSummary {
  chainId: string;
  chainName: string;
  scans: number;
  avgCoverage: number;
  products: number;
  priceChanges: number;
  avgDurationSec: number;
}

const PERIODS = [
  { id: 'p-7', label: '7 dias', days: 7 },
  { id: 'p-30', label: '30 dias', days: 30 },
  { id: 'p-90', label: '90 dias', days: 90 },
];

const CHAIN_COLORS = [
  '#2563eb',
  '#16a34a',
  '#f59e0b',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
];

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function dayLabel(key: string): string {
  const [, m, d] = key.split('-');
  return `${d}/${m}`;
}

function fmtNum(n: number): string {
  return n.toLocaleString('pt-BR');
}

function fmtDuration(sec: number): string {
  if (sec < 60) return `${sec.toFixed(1)}s`;
  return `${Math.floor(sec / 60)}min ${Math.round(sec % 60)}s`;
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export default function HistoricoVarredurasPage() {
  const { refreshKey } = useRealtimeScanRefresh();
  const [days, setDays] = useState(30);
  const [results, setResults] = useState<ChainResultRow[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failureFilter, setFailureFilter] = useState<'all' | FailureCategory>('all');
  const [selectedRunId, setSelectedRunId] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const sinceIso = since.toISOString();
    const sinceDate = sinceIso.slice(0, 10);

    const [resRes, runRes] = await Promise.all([
      supabase
        .from('scan_chain_results')
        .select(
          'run_id, chain_id, chain_name, products_found, products_attempted, products_matched, prices_saved, products_skipped, price_changes, coverage_rate, duration_ms, finished_at, created_at, result_status, error_message'
        )
        .gte('finished_at', sinceIso)
        .order('finished_at', { ascending: true })
        .limit(5000),
      supabase
        .from('scan_runs')
        .select('id, run_date, products_found, price_changes')
        .gte('run_date', sinceDate)
        .order('run_date', { ascending: true })
        .limit(1000),
    ]);

    if (resRes.error || runRes.error) {
      setError(resRes.error?.message || runRes.error?.message || 'Erro ao carregar histórico');
      setResults([]);
      setRuns([]);
    } else {
      setResults((resRes.data as ChainResultRow[]) ?? []);
      setRuns((runRes.data as RunRow[]) ?? []);
    }
    setLoading(false);
  }, [days]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const dailySeries: DayPoint[] = useMemo(() => {
    const map = new Map<string, { cov: number[]; prod: number; dur: number[]; chg: number }>();
    results.forEach((r) => {
      const ts = r.finished_at || r.created_at;
      if (!ts) return;
      const k = dayKey(ts);
      const entry = map.get(k) ?? { cov: [], prod: 0, dur: [], chg: 0 };
      entry.cov.push(Number(r.coverage_rate ?? 0));
      entry.prod += r.products_found ?? 0;
      entry.chg += r.price_changes ?? 0;
      if (r.duration_ms != null) entry.dur.push(r.duration_ms / 1000);
      map.set(k, entry);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => ({
        key: k,
        label: dayLabel(k),
        coverage: Number(avg(v.cov).toFixed(1)),
        products: v.prod,
        durationSec: Number(avg(v.dur).toFixed(1)),
        priceChanges: v.chg,
      }));
  }, [results]);

  const chainSummaries: ChainSummary[] = useMemo(() => {
    const map = new Map<
      string,
      { name: string; cov: number[]; dur: number[]; prod: number; chg: number; n: number }
    >();
    results.forEach((r) => {
      const entry = map.get(r.chain_id) ?? {
        name: r.chain_name,
        cov: [],
        dur: [],
        prod: 0,
        chg: 0,
        n: 0,
      };
      entry.cov.push(Number(r.coverage_rate ?? 0));
      if (r.duration_ms != null) entry.dur.push(r.duration_ms / 1000);
      entry.prod += r.products_found ?? 0;
      entry.chg += r.price_changes ?? 0;
      entry.n += 1;
      map.set(r.chain_id, entry);
    });
    return Array.from(map.entries())
      .map(([id, v]) => ({
        chainId: id,
        chainName: v.name,
        scans: v.n,
        avgCoverage: avg(v.cov),
        products: v.prod,
        priceChanges: v.chg,
        avgDurationSec: avg(v.dur),
      }))
      .sort((a, b) => b.priceChanges - a.priceChanges);
  }, [results]);

  const chainChangeChart = useMemo(
    () =>
      chainSummaries.slice(0, 10).map((c) => ({
        name: c.chainName,
        priceChanges: c.priceChanges,
      })),
    [chainSummaries]
  );

  const chainCoverageSeries = useMemo(() => {
    const top = chainSummaries.slice(0, 5);
    const topIds = new Set(top.map((c) => c.chainId));
    const byDay = new Map<string, Record<string, number | string>>();
    const acc = new Map<string, number[]>();
    results.forEach((r) => {
      const ts = r.finished_at || r.created_at;
      if (!ts || !topIds.has(r.chain_id)) return;
      const k = `${dayKey(ts)}|${r.chain_name}`;
      const arr = acc.get(k) ?? [];
      arr.push(Number(r.coverage_rate ?? 0));
      acc.set(k, arr);
    });
    acc.forEach((vals, k) => {
      const [d, name] = k.split('|');
      const row = byDay.get(d) ?? { key: d, label: dayLabel(d) };
      row[name] = Number(avg(vals).toFixed(1));
      byDay.set(d, row);
    });
    return {
      names: top.map((c) => c.chainName),
      rows: Array.from(byDay.values()).sort((a, b) => String(a.key).localeCompare(String(b.key))),
    };
  }, [results, chainSummaries]);

  const kpis = useMemo(() => {
    const totalProducts = results.reduce((s, r) => s + (r.products_found ?? 0), 0);
    const totalChanges = results.reduce((s, r) => s + (r.price_changes ?? 0), 0);
    const avgCov = avg(results.map((r) => Number(r.coverage_rate ?? 0)));
    const avgDur = avg(
      results.filter((r) => r.duration_ms != null).map((r) => (r.duration_ms as number) / 1000)
    );
    return { totalProducts, totalChanges, avgCov, avgDur, runCount: runs.length };
  }, [results, runs]);

  const chainFailures: ChainFailure[] = useMemo(() => {
    const totals = new Map<string, number>();
    results.forEach((r) => totals.set(r.chain_id, (totals.get(r.chain_id) ?? 0) + 1));
    const map = new Map<string, ChainFailure>();
    results.forEach((r) => {
      const failed =
        (r.products_found ?? 0) === 0 &&
        (r.result_status === 'error' || r.result_status === 'warning');
      if (!failed) return;
      const category = classifyFailure(r.error_message);
      const reason = r.error_message?.trim() || 'Nenhum produto encontrado';
      const key = `${r.chain_id}|${category}`;
      const ts = r.finished_at || r.created_at;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (ts && (!existing.lastAt || ts > existing.lastAt)) {
          existing.lastAt = ts;
          existing.reason = reason;
        }
      } else {
        map.set(key, {
          chainId: r.chain_id,
          chainName: r.chain_name,
          category,
          reason,
          count: 1,
          totalScans: totals.get(r.chain_id) ?? 1,
          lastAt: ts,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [results]);

  const failureCounts = useMemo(() => {
    const counts: Record<FailureCategory, number> = {
      access_denied: 0,
      timeout: 0,
      no_url: 0,
      other: 0,
    };
    chainFailures.forEach((f) => {
      counts[f.category] += 1;
    });
    return counts;
  }, [chainFailures]);

  const visibleFailures = useMemo(
    () =>
      failureFilter === 'all'
        ? chainFailures
        : chainFailures.filter((f) => f.category === failureFilter),
    [chainFailures, failureFilter]
  );

  const hasData = results.length > 0;

  const runOutcomes: RunOutcome[] = useMemo(() => {
    const map = new Map<string, RunOutcome>();
    results.forEach((r) => {
      const ts = r.finished_at || r.created_at;
      const found = r.products_found ?? 0;
      const matched = r.products_matched ?? found;
      const saved = r.prices_saved ?? found;
      const attempted = r.products_attempted;
      const skipped =
        r.products_skipped ?? (attempted != null ? Math.max(0, attempted - matched) : 0);
      const entry = map.get(r.run_id) ?? {
        runId: r.run_id,
        at: ts,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        attemptedProducts: 0,
        matched: 0,
        saved: 0,
        skipped: 0,
        rows: [],
      };
      entry.attempted += 1;
      if (found > 0) entry.succeeded += 1;
      else entry.failed += 1;
      entry.attemptedProducts += attempted ?? 0;
      entry.matched += matched;
      entry.saved += saved;
      entry.skipped += skipped;
      if (ts && (!entry.at || ts > entry.at)) entry.at = ts;
      entry.rows.push(r);
      map.set(r.run_id, entry);
    });
    return Array.from(map.values()).sort((a, b) =>
      String(b.at ?? '').localeCompare(String(a.at ?? ''))
    );
  }, [results]);

  const activeRun: RunOutcome | null = useMemo(() => {
    if (runOutcomes.length === 0) return null;
    return runOutcomes.find((r) => r.runId === selectedRunId) ?? runOutcomes[0];
  }, [runOutcomes, selectedRunId]);

  const activeRunRows = useMemo(() => {
    if (!activeRun) return [];
    return [...activeRun.rows].sort((a, b) => {
      const af = (a.products_found ?? 0) > 0 ? 1 : 0;
      const bf = (b.products_found ?? 0) > 0 ? 1 : 0;
      if (af !== bf) return af - bf;
      return a.chain_name.localeCompare(b.chain_name);
    });
  }, [activeRun]);

  const fmtRunLabel = (r: RunOutcome): string => {
    if (!r.at) return r.runId.slice(0, 8);
    const d = r.at.slice(0, 10).split('-');
    const t = r.at.slice(11, 16);
    return `${d[2]}/${d[1]} ${t} · ${r.succeeded}/${r.attempted} redes`;
  };

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Activity size={16} className="text-primary" />
                </div>
                <h1 className="text-xl font-bold text-foreground">
                  Histórico de Desempenho das Varreduras
                </h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Tendências de cobertura, produtos encontrados, variações de preço por rede e duração
                das varreduras
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border border-border overflow-hidden">
                {PERIODS.map((p) => (
                  <button
                    aria-pressed={days === p.days}
                    key={p.id}
                    onClick={() => setDays(p.days)}
                    className={`px-3 py-2 text-sm font-medium transition-colors ${
                      days === p.days
                        ? 'bg-primary text-white'
                        : 'bg-card text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                onClick={load}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="card p-4 mb-6 border-l-4 border-l-danger text-sm text-danger"
            >
              Não foi possível carregar o histórico: {error}
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
            {[
              {
                label: 'Varreduras',
                value: fmtNum(kpis.runCount),
                icon: <RefreshCw size={14} />,
                color: 'text-foreground',
              },
              {
                label: 'Cobertura média',
                value: `${kpis.avgCov.toFixed(1)}%`,
                icon: <Gauge size={14} />,
                color: 'text-primary',
              },
              {
                label: 'Produtos encontrados',
                value: fmtNum(kpis.totalProducts),
                icon: <Package size={14} />,
                color: 'text-success',
              },
              {
                label: 'Variações de preço',
                value: fmtNum(kpis.totalChanges),
                icon: <TrendingUp size={14} />,
                color: 'text-warning',
              },
              {
                label: 'Duração média / rede',
                value: fmtDuration(kpis.avgDur),
                icon: <Timer size={14} />,
                color: 'text-foreground',
              },
            ].map((k) => (
              <div key={k.label} className="card p-3 flex flex-col gap-1">
                <div className={`flex items-center gap-1.5 ${k.color}`}>
                  {k.icon}
                  <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
                </div>
                <p className={`text-lg font-bold tabular-nums ${k.color}`}>
                  {loading ? '…' : k.value}
                </p>
              </div>
            ))}
          </div>

          {hasData && activeRun && (
            <div className="card mb-6 overflow-hidden">
              <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Target size={16} className="text-primary" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Resultado da varredura
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Redes tentadas, sucessos e falhas, produtos associados, preços salvos e itens
                    ignorados
                  </p>
                </div>
                <select
                  value={activeRun.runId}
                  onChange={(e) => setSelectedRunId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground max-w-full"
                  aria-label="Selecionar varredura"
                >
                  {runOutcomes.slice(0, 50).map((r) => (
                    <option key={r.runId} value={r.runId}>
                      {fmtRunLabel(r)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 p-4">
                {[
                  {
                    label: 'Redes tentadas',
                    value: activeRun.attempted,
                    icon: <Activity size={14} />,
                    color: 'text-foreground',
                  },
                  {
                    label: 'Redes com sucesso',
                    value: activeRun.succeeded,
                    icon: <CheckCircle2 size={14} />,
                    color: 'text-success',
                  },
                  {
                    label: 'Redes com falha',
                    value: activeRun.failed,
                    icon: <XCircle size={14} />,
                    color: 'text-danger',
                  },
                  {
                    label: 'Produtos associados',
                    value: activeRun.matched,
                    icon: <Package size={14} />,
                    color: 'text-primary',
                  },
                  {
                    label: 'Preços salvos',
                    value: activeRun.saved,
                    icon: <Save size={14} />,
                    color: 'text-success',
                  },
                  {
                    label: 'Itens ignorados',
                    value: activeRun.skipped,
                    icon: <SkipForward size={14} />,
                    color: 'text-warning',
                  },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-lg border border-border p-3 flex flex-col gap-1"
                  >
                    <div className={`flex items-center gap-1.5 ${k.color}`}>
                      {k.icon}
                      <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
                    </div>
                    <p className={`text-lg font-bold tabular-nums ${k.color}`}>{fmtNum(k.value)}</p>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Rede
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Resultado
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Tentados
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Associados
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Preços salvos
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Ignorados
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Motivo da falha
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRunRows.map((r) => {
                      const found = r.products_found ?? 0;
                      const ok = found > 0;
                      const matched = r.products_matched ?? found;
                      const saved = r.prices_saved ?? found;
                      const attempted = r.products_attempted;
                      const skipped =
                        r.products_skipped ??
                        (attempted != null ? Math.max(0, attempted - matched) : null);
                      const cat = classifyFailure(r.error_message);
                      return (
                        <tr key={`${r.run_id}-${r.chain_id}`} className="border-t border-border">
                          <td className="px-4 py-2 font-medium text-foreground">{r.chain_name}</td>
                          <td className="px-4 py-2">
                            {ok ? (
                              <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-success/10 text-success">
                                Sucesso
                              </span>
                            ) : (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${FAILURE_META[cat].badge}`}
                              >
                                {FAILURE_META[cat].label}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {attempted != null ? fmtNum(attempted) : '—'}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">{fmtNum(matched)}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{fmtNum(saved)}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {skipped != null ? fmtNum(skipped) : '—'}
                          </td>
                          <td className="px-4 py-2 text-muted-foreground max-w-md">
                            {ok ? '—' : r.error_message?.trim() || 'Nenhum produto encontrado'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="px-4 py-2 text-xs text-muted-foreground border-t border-border">
                Varreduras anteriores à atualização não têm “Tentados/Ignorados” e mostram “—”.
              </p>
            </div>
          )}

          {hasData && (
            <div className="card mb-6 overflow-hidden">
              <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={16} className="text-warning" />
                    <h2 className="text-sm font-semibold text-foreground">Falhas por rede</h2>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Redes sem dados no período e o motivo registrado na última ocorrência
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      {
                        id: 'all',
                        label: 'Todas',
                        count: chainFailures.length,
                        icon: <AlertTriangle size={12} />,
                      },
                      {
                        id: 'access_denied',
                        label: 'Acesso negado',
                        count: failureCounts.access_denied,
                        icon: <ShieldAlert size={12} />,
                      },
                      {
                        id: 'timeout',
                        label: 'Timeout',
                        count: failureCounts.timeout,
                        icon: <Clock size={12} />,
                      },
                      {
                        id: 'no_url',
                        label: 'Sem URL',
                        count: failureCounts.no_url,
                        icon: <Link2Off size={12} />,
                      },
                      {
                        id: 'other',
                        label: 'Outros',
                        count: failureCounts.other,
                        icon: <AlertTriangle size={12} />,
                      },
                    ] as {
                      id: 'all' | FailureCategory;
                      label: string;
                      count: number;
                      icon: React.ReactNode;
                    }[]
                  ).map((f) => (
                    <button
                      aria-pressed={failureFilter === f.id}
                      key={f.id}
                      onClick={() => setFailureFilter(f.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        failureFilter === f.id
                          ? 'bg-primary text-white border-primary'
                          : 'bg-card text-muted-foreground border-border hover:bg-muted'
                      }`}
                    >
                      {f.icon}
                      {f.label}
                      <span className="tabular-nums">({f.count})</span>
                    </button>
                  ))}
                </div>
              </div>
              {visibleFailures.length === 0 ? (
                <p className="p-6 text-sm text-center text-muted-foreground">
                  Nenhuma falha registrada para este filtro no período.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-muted/50 text-left text-xs text-muted-foreground">
                        <th scope="col" className="px-4 py-2 font-medium">
                          Rede
                        </th>
                        <th scope="col" className="px-4 py-2 font-medium">
                          Tipo
                        </th>
                        <th scope="col" className="px-4 py-2 font-medium">
                          Motivo
                        </th>
                        <th scope="col" className="px-4 py-2 font-medium text-right">
                          Ocorrências
                        </th>
                        <th scope="col" className="px-4 py-2 font-medium text-right">
                          Última
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleFailures.map((f) => (
                        <tr key={`${f.chainId}-${f.category}`} className="border-t border-border">
                          <td className="px-4 py-2 font-medium text-foreground">{f.chainName}</td>
                          <td className="px-4 py-2">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${FAILURE_META[f.category].badge}`}
                            >
                              {FAILURE_META[f.category].label}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-muted-foreground max-w-md">{f.reason}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {fmtNum(f.count)} / {fmtNum(f.totalScans)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                            {f.lastAt ? `${dayLabel(dayKey(f.lastAt))}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {!loading && !hasData && !error && (
            <div className="card p-10 text-center">
              <Activity size={28} className="mx-auto text-muted-foreground mb-3" />
              <p className="text-sm font-semibold text-foreground">
                Nenhum resultado de varredura no período
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Os gráficos aparecem assim que varreduras concluídas gravarem resultados por rede.
              </p>
            </div>
          )}

          {hasData && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-6">
              <div className="card p-4">
                <h2 className="text-sm font-semibold text-foreground mb-1">Taxa de cobertura</h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Média diária entre todas as redes (%)
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart accessibilityLayer data={dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="coverage"
                        name="Cobertura (%)"
                        stroke="#2563eb"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card p-4">
                <h2 className="text-sm font-semibold text-foreground mb-1">Produtos encontrados</h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Total diário somando todas as redes
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart accessibilityLayer data={dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar
                        dataKey="products"
                        name="Produtos"
                        fill="#16a34a"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card p-4">
                <h2 className="text-sm font-semibold text-foreground mb-1">
                  Variações de preço por rede
                </h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Total de variações detectadas no período
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      accessibilityLayer
                      data={chainChangeChart}
                      layout="vertical"
                      margin={{ left: 24 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar
                        dataKey="priceChanges"
                        name="Variações"
                        fill="#f59e0b"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card p-4">
                <h2 className="text-sm font-semibold text-foreground mb-1">
                  Duração das varreduras
                </h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Duração média diária por rede (segundos)
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart accessibilityLayer data={dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} unit="s" />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="durationSec"
                        name="Duração (s)"
                        stroke="#7c3aed"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card p-4 xl:col-span-2">
                <h2 className="text-sm font-semibold text-foreground mb-1">
                  Cobertura por rede ao longo do tempo
                </h2>
                <p className="text-xs text-muted-foreground mb-3">
                  As 5 redes com mais variações de preço (%)
                </p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart accessibilityLayer data={chainCoverageSeries.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                      <Tooltip />
                      <Legend />
                      {chainCoverageSeries.names.map((name, i) => (
                        <Line
                          key={name}
                          type="monotone"
                          dataKey={name}
                          stroke={CHAIN_COLORS[i % CHAIN_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {hasData && (
            <div className="card overflow-hidden">
              <div className="p-4 border-b border-border">
                <h2 className="text-sm font-semibold text-foreground">Resumo por rede</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Rede
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Varreduras
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Cobertura média
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Produtos
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Variações
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium text-right">
                        Duração média
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {chainSummaries.map((c) => (
                      <tr key={c.chainId} className="border-t border-border">
                        <td className="px-4 py-2 font-medium text-foreground">{c.chainName}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtNum(c.scans)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {c.avgCoverage.toFixed(1)}%
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtNum(c.products)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {fmtNum(c.priceChanges)}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {fmtDuration(c.avgDurationSec)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
