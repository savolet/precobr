import { createClient } from '@/lib/supabase/client';
import { refreshInflationMetricsAndCache } from '@/lib/services/dbService';

export const GLOBAL_SCAN_TOTAL_CHUNKS = 20;

export interface GlobalScanChunkResult {
  chunk: number;
  ok: boolean;
  skipped?: boolean;
  message?: string;
  pricesUpdated?: number;
  chainsWithData?: number;
  runId?: string;
}

export interface GlobalScanChainFailure {
  chainId: string;
  chainName: string;
  failureKind: string | null;
  message: string | null;
}

// Per-chain transparency: prices saved, products attempted, failure reason and time spent
export interface GlobalScanChainDetail {
  chainId: string;
  chainName: string;
  pricesSaved: number;
  productsAttempted: number;
  durationMs: number;
  failureKind: string | null;
  message: string | null;
}

export interface GlobalScanReport {
  pricesSaved: number;
  chainsWithData: number;
  chainsFailed: number;
  failures: GlobalScanChainFailure[];
  chainDetails?: GlobalScanChainDetail[];
  productsWithHistory: number | null;
  pairsWithHistory: number | null;
  metricsRefreshed: boolean;
  metricsError?: string;
  regionsRefreshed?: number;
  regionsTotal?: number;
}

export interface GlobalScanSummary {
  ok: boolean;
  cancelled: boolean;
  completedChunks: number;
  totalChunks: number;
  pricesUpdated: number;
  errorMessage?: string;
  results: GlobalScanChunkResult[];
  report?: GlobalScanReport;
}

export interface RunGlobalScanOptions {
  onProgress?: (completedChunks: number, totalChunks: number, last: GlobalScanChunkResult) => void;
  signal?: AbortSignal;
}

export const FAILURE_KIND_LABELS: Record<string, string> = {
  blocked: 'Bloqueio anti-bot',
  timeout: 'Tempo esgotado',
  network: 'Falha de rede / erro 5xx',
  no_match: 'Sem catálogo / nenhum produto encontrado',
  not_configured: 'Sem catálogo configurado',
  budget: 'Tempo limite do lote',
  save_error: 'Erro ao gravar',
  unknown: 'Erro desconhecido',
};

async function getFreshToken(): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const expiresAt = data.session?.expires_at ?? 0;
  // Refresh when the token expires in less than 2 minutes (long scans outlive a token)
  if (!data.session || expiresAt * 1000 - Date.now() < 120_000) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed.session?.access_token ?? data.session?.access_token ?? null;
  }
  return data.session.access_token;
}

async function isStillRunning(): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase
    .from('scan_progress')
    .select('status')
    .eq('scan_id', 'latest')
    .maybeSingle();
  return data?.status === 'running';
}

/**
 * After the last chunk: recompute the weekly inflation series in the database from the real
 * price history, then collect per-chain results of this scan for transparency.
 */
async function buildReport(
  results: GlobalScanChunkResult[],
  pricesSaved: number
): Promise<GlobalScanReport> {
  const supabase = createClient();
  const report: GlobalScanReport = {
    pricesSaved,
    chainsWithData: 0,
    chainsFailed: 0,
    failures: [],
    productsWithHistory: null,
    pairsWithHistory: null,
    metricsRefreshed: false,
  };

  // 1. Inflation recompute runs ONCE, here, region by region (admin only, idempotent).
  //    Each RPC call is its own statement, so the default role timeout applies per region.
  try {
    const metrics = await refreshInflationMetricsAndCache();
    report.metricsRefreshed = metrics.ok;
    if (!metrics.ok) report.metricsError = metrics.error;
    report.regionsRefreshed = metrics.regionsRefreshed;
    report.regionsTotal = metrics.regionsTotal;
  } catch (e) {
    report.metricsError = e instanceof Error ? e.message : String(e);
  }

  // 1b. Persist the outcome on the last chunk's scan_runs row: avg_inflation only here, read from the
  //     cache that was just refreshed (NULL when unavailable); a recompute failure is recorded, never hidden.
  const lastRunId = [...results].reverse().find((r) => r.runId)?.runId;
  if (lastRunId) {
    try {
      let avg: number | null = null;
      if (report.metricsRefreshed) {
        const { data: kpiRows } = await supabase.rpc('get_inflation_kpis', { p_region: null });
        const kpi = (Array.isArray(kpiRows) ? kpiRows[0] : kpiRows) as {
          weekly?: number | null;
        } | null;
        avg =
          kpi?.weekly !== null && kpi?.weekly !== undefined
            ? Math.round(Number(kpi.weekly) * 100) / 100
            : null;
      }
      const update: Record<string, unknown> = { avg_inflation: avg };
      if (report.metricsError) {
        update.error_summary =
          `falha ao atualizar métricas de inflação: ${report.metricsError}`.slice(0, 500);
      }
      await supabase.from('scan_runs').update(update).eq('id', lastRunId);
    } catch {
      /* the failure is still shown in the report panel */
    }
  }

  // 2. Per-chain results of this scan (aggregated over the chunk runs)
  const runIds = results.map((r) => r.runId).filter((id): id is string => Boolean(id));
  if (runIds.length > 0) {
    const { data: rows } = await supabase
      .from('scan_chain_results')
      .select(
        'run_id, chain_id, chain_name, result_status, prices_saved, products_attempted, duration_ms, failure_kind, error_message'
      )
      .in('run_id', runIds);
    const perChain = new Map<
      string,
      {
        name: string;
        saved: number;
        attempted: number;
        durationMs: number;
        kind: string | null;
        message: string | null;
      }
    >();
    for (const row of (rows ?? []) as Array<{
      chain_id: string;
      chain_name: string | null;
      prices_saved: number | null;
      products_attempted: number | null;
      duration_ms: number | null;
      failure_kind: string | null;
      error_message: string | null;
    }>) {
      const cur = perChain.get(row.chain_id) ?? {
        name: row.chain_name ?? row.chain_id,
        saved: 0,
        attempted: 0,
        durationMs: 0,
        kind: null,
        message: null,
      };
      cur.saved += Number(row.prices_saved ?? 0);
      cur.attempted += Number(row.products_attempted ?? 0);
      cur.durationMs += Number(row.duration_ms ?? 0);
      if (row.failure_kind && !cur.kind) {
        cur.kind = row.failure_kind;
        cur.message = row.error_message;
      }
      perChain.set(row.chain_id, cur);
    }
    report.chainDetails = [];
    for (const [chainId, c] of perChain) {
      report.chainDetails.push({
        chainId,
        chainName: c.name,
        pricesSaved: c.saved,
        productsAttempted: c.attempted,
        durationMs: c.durationMs,
        failureKind: c.kind,
        message: c.message,
      });
      if (c.saved > 0) report.chainsWithData += 1;
      else {
        // No chain is ever "ok" with zero prices
        report.chainsFailed += 1;
        report.failures.push({
          chainId,
          chainName: c.name,
          failureKind: c.kind ?? 'no_match',
          message: c.message ?? 'Nenhum preço foi gravado para esta rede',
        });
      }
    }
    report.chainDetails.sort((a, b) => b.pricesSaved - a.pricesSaved);
  }

  // 3. Products usable for inflation (>= 2 observations)
  try {
    const { data } = await supabase.rpc('get_inflation_coverage');
    const row = (Array.isArray(data) ? data[0] : data) as {
      products_with_history?: number;
      pairs_with_history?: number;
    } | null;
    if (row) {
      report.productsWithHistory = Number(row.products_with_history ?? 0);
      report.pairsWithHistory = Number(row.pairs_with_history ?? 0);
    }
  } catch {
    /* best-effort */
  }
  return report;
}

/** Tells every dashboard widget to re-fetch (KPIs + chart) without a page reload. */
function notifyScanFinished(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('precobr:scan-finished'));
}

/**
 * Initialises scan_progress as the logged-in admin (RLS) and runs the full scan.
 * Used by screens where admins (not only master_admin) trigger a "Varredura Global".
 */
export async function startAndRunGlobalScan(
  options: RunGlobalScanOptions = {}
): Promise<GlobalScanSummary> {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from('scan_progress').upsert(
    {
      scan_id: 'latest',
      triggered_by: userData.user?.id ?? null,
      total_chunks: GLOBAL_SCAN_TOTAL_CHUNKS,
      completed_chunks: 0,
      status: 'running',
      started_at: new Date().toISOString(),
      completed_at: null,
      error_message: null,
    },
    { onConflict: 'scan_id' }
  );
  if (error) {
    return {
      ok: false,
      cancelled: false,
      completedChunks: 0,
      totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
      pricesUpdated: 0,
      errorMessage: `Não foi possível iniciar a varredura: ${error.message}`,
      results: [],
    };
  }
  return runGlobalScan(options);
}

/**
 * Runs the whole catalogue scan: all chunks (0..GLOBAL_SCAN_TOTAL_CHUNKS-1) of the daily-price-scan edge function,
 * one after another, from the browser. Each chunk is awaited, so the run lasts as long
 * as the real work takes and scan_progress reflects what really finished.
 * Must be called after /api/trigger-full-scan has initialised scan_progress.
 */
export async function runGlobalScan(
  options: RunGlobalScanOptions = {}
): Promise<GlobalScanSummary> {
  const supabase = createClient();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const results: GlobalScanChunkResult[] = [];
  let pricesUpdated = 0;
  let completed = 0;

  const finish = async (status: 'completed' | 'error', errorMessage?: string): Promise<void> => {
    await supabase
      .from('scan_progress')
      .update({
        status,
        completed_chunks: completed,
        completed_at: new Date().toISOString(),
        error_message: errorMessage ?? null,
      })
      .eq('scan_id', 'latest')
      .eq('status', 'running');
  };

  for (let chunk = 0; chunk < GLOBAL_SCAN_TOTAL_CHUNKS; chunk++) {
    if (options.signal?.aborted || !(await isStillRunning())) {
      return {
        ok: false,
        cancelled: true,
        completedChunks: completed,
        totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
        pricesUpdated,
        results,
      };
    }

    const token = await getFreshToken();
    if (!token) {
      const msg = 'Sessão expirada. Faça login novamente.';
      await finish('error', msg);
      return {
        ok: false,
        cancelled: false,
        completedChunks: completed,
        totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
        pricesUpdated,
        errorMessage: msg,
        results,
      };
    }

    let result: GlobalScanChunkResult;
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/daily-price-scan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({ chunk, manual: true, fullScan: true }),
        signal: options.signal,
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        skipped?: boolean;
        error?: string;
        message?: string;
        pricesUpdated?: number;
        chainsWithData?: number;
        runId?: string;
      };
      const ok = res.ok && json.success !== false && !json.skipped;
      result = {
        chunk,
        ok,
        skipped: json.skipped === true,
        message: ok ? undefined : (json.error ?? json.message ?? `HTTP ${res.status}`),
        pricesUpdated: json.pricesUpdated ?? 0,
        chainsWithData: json.chainsWithData ?? 0,
        runId: json.runId,
      };
    } catch (err) {
      if (options.signal?.aborted) {
        return {
          ok: false,
          cancelled: true,
          completedChunks: completed,
          totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
          pricesUpdated,
          results,
        };
      }
      result = { chunk, ok: false, message: err instanceof Error ? err.message : String(err) };
    }

    results.push(result);

    if (!result.ok) {
      // Auth/permission/skip problems affect every chunk: stop and report honestly
      const msg = `Lote ${chunk + 1}/${GLOBAL_SCAN_TOTAL_CHUNKS} falhou: ${result.message ?? 'erro desconhecido'}`;
      await finish('error', msg);
      options.onProgress?.(completed, GLOBAL_SCAN_TOTAL_CHUNKS, result);
      // Chunks that already saved prices still feed the inflation series
      if (pricesUpdated > 0) {
        const report = await buildReport(results, pricesUpdated);
        notifyScanFinished();
        return {
          ok: false,
          cancelled: false,
          completedChunks: completed,
          totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
          pricesUpdated,
          errorMessage: msg,
          results,
          report,
        };
      }
      return {
        ok: false,
        cancelled: false,
        completedChunks: completed,
        totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
        pricesUpdated,
        errorMessage: msg,
        results,
      };
    }

    completed = chunk + 1;
    pricesUpdated += result.pricesUpdated ?? 0;
    await supabase
      .from('scan_progress')
      .update({ completed_chunks: completed })
      .eq('scan_id', 'latest')
      .eq('status', 'running');
    options.onProgress?.(completed, GLOBAL_SCAN_TOTAL_CHUNKS, result);
  }

  // All chunks done: a scan that saved zero prices is a failure, never a success
  if (pricesUpdated === 0) {
    const msg =
      'A varredura terminou sem gravar nenhum preço. Verifique bloqueios e catálogos das redes.';
    await finish('error', msg);
    const report = await buildReport(results, 0);
    notifyScanFinished();
    return {
      ok: false,
      cancelled: false,
      completedChunks: completed,
      totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
      pricesUpdated,
      errorMessage: msg,
      results,
      report,
    };
  }

  await finish('completed');
  const report = await buildReport(results, pricesUpdated);
  notifyScanFinished();
  return {
    ok: true,
    cancelled: false,
    completedChunks: completed,
    totalChunks: GLOBAL_SCAN_TOTAL_CHUNKS,
    pricesUpdated,
    results,
    report,
  };
}
