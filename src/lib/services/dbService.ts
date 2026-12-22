'use client';

import { createClient } from '@/lib/supabase/client';
import { fetchAllRows, fetchAllRowsResult } from '@/lib/fetchAllRows';
import { chainStatesIn, stateOrReachFilter } from '@/lib/chainStates';
import { buildComparison, type PriceRow } from '@/lib/cestaComparison';
import {
  summarizeWatchlistPrices,
  type RawChainPrice,
  type WatchlistPriceSummary,
} from '@/lib/watchlistPrices';

function isSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  if (e.code && typeof e.code === 'string') {
    const cls = e.code.substring(0, 2);
    if (cls === '42' || cls === '08') return true;
    if (cls === '23') return false;
  }
  if (e.message) {
    return /relation.*does not exist|column.*does not exist|function.*does not exist|syntax error/i.test(
      e.message
    );
  }
  return false;
}

// ── Chains ──────────────────────────────────────────────────
export async function fetchChains() {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('supermarket_chains')
      .select('*')
      .order('stores', { ascending: false });
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchChains error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchChains schema error:', (e as Error).message);
    return null;
  }
}

export async function updateChainEnabled(chainId: string, enabled: boolean) {
  const supabase = createClient();
  const { error } = await supabase
    .from('supermarket_chains')
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq('id', chainId);
  if (error) console.info('updateChainEnabled error:', error.message);
}

// ── Manual Product Insert ─────────────────────────────────────
export async function insertManualProduct(product: {
  name: string;
  brand: string | null;
  category: string | null;
  ean: string | null;
  unit: string | null;
  avg_price: number | null;
}) {
  const supabase = createClient();
  const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { data, error } = await supabase
    .from('products')
    .insert({
      id,
      ...product,
      product_status: 'new',
      scan_count: 0,
      discovered_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      last_updated: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) {
    console.info('insertManualProduct error:', error.message);
    return null;
  }
  return data;
}

// ── Products ─────────────────────────────────────────────────
export async function fetchTopMovers(limit = 10) {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .neq('product_status', 'archived')
      .not('weekly_change', 'is', null)
      .order('weekly_change', { ascending: false })
      .limit(limit);
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchTopMovers error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchTopMovers schema error:', (e as Error).message);
    return null;
  }
}

// ── Scan Runs ─────────────────────────────────────────────────
export async function fetchScanHistory(limit = 5) {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('scan_runs')
      .select('*')
      .order('run_date', { ascending: false })
      .limit(limit);
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchScanHistory error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchScanHistory schema error:', (e as Error).message);
    return null;
  }
}

// ── Scan health (silent-failure detection) ────────────────────
export interface ScanHealthAlert {
  code: 'stale_data' | 'incomplete_run' | 'chain_no_data' | 'stuck_run' | 'low_collection';
  severity: 'critical' | 'warning';
  title: string;
  detail?: string;
  run_id?: string;
  chains?: Array<{ chain_id: string; chain_name: string; runs: number; reason: string | null }>;
}

export interface ScanHealth {
  checked_at: string;
  last_price_saved_at: string | null;
  hours_since_last_price: number | null;
  stale_after_hours: number;
  status_counts_30d: Record<string, number>;
  alerts: ScanHealthAlert[];
  healthy: boolean;
}

export async function fetchScanHealth(staleHours = 48): Promise<ScanHealth | null> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase.rpc('get_scan_health', {
      p_stale_hours: staleHours,
      p_chain_runs: 3,
    });
    if (error) {
      console.info('fetchScanHealth error:', error.message);
      return null;
    }
    return (data as ScanHealth) ?? null;
  } catch (e: unknown) {
    console.info('fetchScanHealth schema error:', (e as Error).message);
    return null;
  }
}

export async function closeStaleScanRuns(): Promise<number> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('close_stale_scan_runs');
  if (error) {
    console.info('closeStaleScanRuns error:', error.message);
    return 0;
  }
  return Number(data ?? 0);
}

// ── Latest scan run: products & prices (from scan results) ────
export interface LatestScanRunInfo {
  runId: string;
  runDate: string;
  runTime: string | null;
  runStatus: string | null;
  productsSaved: number;
  chainsWithData: number;
}

export interface LatestScanRunProduct {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  ean: string | null;
  product_status: string | null;
  avg_price: number;
  min_price: number;
  max_price: number;
  price_spread: number;
  weekly_change: number | null;
  monthly_change: number | null;
  yearly_change: number | null;
  chains_count: number;
  cheapest_chain: string | null;
  most_expensive_chain: string | null;
}

export interface LatestScanRunProductsResult {
  run: LatestScanRunInfo | null;
  products: LatestScanRunProduct[];
}

/**
 * Products and prices saved by the most recent scan run that actually persisted prices.
 * Source: scan_runs + scan_chain_results (run window) + chain_prices (scanned_at inside that window).
 */
export async function fetchLatestScanRunProducts(
  limit = 500
): Promise<LatestScanRunProductsResult | null> {
  const supabase = createClient();
  try {
    // 1. Recent runs, newest first
    const { data: runs, error: runsError } = await supabase
      .from('scan_runs')
      .select('id, run_date, run_time, run_status, created_at')
      .order('created_at', { ascending: false })
      .limit(15);
    if (runsError) {
      if (isSchemaError(runsError)) throw runsError;
      console.info('fetchLatestScanRunProducts runs error:', runsError.message);
      return null;
    }
    if (!runs || runs.length === 0) return { run: null, products: [] };

    // 2. Pick the most recent run that saved at least one price
    const runIds = runs.map((r) => r.id as string);
    // Paginated: 15 runs x up to ~80 chains can exceed the ~1000-row cap of a single PostgREST response.
    const { data: results, error: resultsError } = await fetchAllRowsResult<
      Record<string, unknown>
    >((from, to) =>
      supabase
        .from('scan_chain_results')
        .select('run_id, chain_id, prices_saved, products_found, started_at, finished_at')
        .in('run_id', runIds)
        .order('id', { ascending: true })
        .range(from, to)
    );
    if (resultsError) {
      if (isSchemaError(resultsError)) throw resultsError;
      console.info('fetchLatestScanRunProducts results error:', resultsError.message);
      return null;
    }

    const byRun = new Map<string, Array<Record<string, unknown>>>();
    for (const row of (results ?? []) as Array<Record<string, unknown>>) {
      const key = String(row.run_id);
      const list = byRun.get(key) ?? [];
      list.push(row);
      byRun.set(key, list);
    }
    const savedOf = (row: Record<string, unknown>) =>
      Number(row.prices_saved ?? row.products_found ?? 0);

    const chosen = runs.find((r) =>
      (byRun.get(r.id as string) ?? []).some((row) => savedOf(row) > 0)
    );
    if (!chosen) return { run: null, products: [] };

    const chosenRows = byRun.get(chosen.id as string) ?? [];
    const chainsWithData = new Set(
      chosenRows.filter((row) => savedOf(row) > 0).map((row) => String(row.chain_id))
    );
    const productsSaved = chosenRows.reduce((s, row) => s + savedOf(row), 0);

    // 3. Time window of the run: run created_at .. latest finished_at (+ small margin)
    const startMs = Math.min(
      new Date(chosen.created_at as string).getTime(),
      ...chosenRows
        .map((row) => (row.started_at ? new Date(String(row.started_at)).getTime() : NaN))
        .filter((n) => Number.isFinite(n))
    );
    const finishedTimes = chosenRows
      .map((row) => (row.finished_at ? new Date(String(row.finished_at)).getTime() : NaN))
      .filter((n) => Number.isFinite(n));
    const endMs = (finishedTimes.length > 0 ? Math.max(...finishedTimes) : Date.now()) + 5000;
    const windowStart = new Date(startMs - 2000).toISOString();
    const windowEnd = new Date(endMs).toISOString();

    // 4. Prices saved during that run (PostgREST caps one response at 1000 rows: page through)
    const prices: Array<{
      product_id: string;
      chain_id: string;
      price: number;
      in_stock: boolean;
      scanned_at: string;
    }> = [];
    let pricesError: { message: string } | null = null;
    for (let from = 0; from < 50000; from += 1000) {
      const { data: page, error: pageErr } = await supabase
        .from('chain_prices')
        .select('product_id, chain_id, price, in_stock, scanned_at')
        .gte('scanned_at', windowStart)
        .lte('scanned_at', windowEnd)
        .order('scanned_at', { ascending: true })
        .order('product_id', { ascending: true })
        .range(from, from + 999);
      if (pageErr) {
        pricesError = pageErr;
        break;
      }
      prices.push(...((page ?? []) as typeof prices));
      if (!page || page.length < 1000) break;
    }
    if (pricesError) {
      if (isSchemaError(pricesError)) throw pricesError;
      console.info('fetchLatestScanRunProducts prices error:', pricesError.message);
      return null;
    }

    const runInfo: LatestScanRunInfo = {
      runId: chosen.id as string,
      runDate: String(chosen.run_date),
      runTime: (chosen.run_time as string | null) ?? null,
      runStatus: (chosen.run_status as string | null) ?? null,
      productsSaved,
      chainsWithData: chainsWithData.size,
    };

    if (!prices || prices.length === 0) return { run: runInfo, products: [] };

    // 5. Group prices per product
    const grouped = new Map<string, Array<{ chain_id: string; price: number }>>();
    for (const p of prices) {
      const list = grouped.get(p.product_id as string) ?? [];
      list.push({ chain_id: p.chain_id as string, price: Number(p.price) });
      grouped.set(p.product_id as string, list);
    }
    const productIds = [...grouped.keys()];

    // 6. Product catalogue + chain names
    // Product ids are fetched in chunks: a single .in() with 1000 ids makes a very long URL and silently dropped ids beyond 1000.
    const productChunks: string[][] = [];
    for (let i = 0; i < productIds.length; i += 200)
      productChunks.push(productIds.slice(i, i + 200));
    const [productsRes, { data: chainRows }] = await Promise.all([
      Promise.all(
        productChunks.map((ids) =>
          supabase
            .from('products')
            .select(
              'id, name, brand, category, subcategory, ean, product_status, weekly_change, monthly_change, yearly_change'
            )
            .in('id', ids)
        )
      ),
      supabase.from('supermarket_chains').select('id, name, short_name'),
    ]);
    const productsError = productsRes.find((r) => r.error)?.error ?? null;
    const productRows = productsRes.flatMap((r) => r.data ?? []);
    if (productsError) {
      if (isSchemaError(productsError)) throw productsError;
      console.info('fetchLatestScanRunProducts products error:', productsError.message);
      return null;
    }
    const chainName = new Map(
      (chainRows ?? []).map((c) => [c.id as string, (c.short_name as string) || (c.name as string)])
    );

    const products: LatestScanRunProduct[] = (productRows ?? []).map((prod) => {
      const list = grouped.get(prod.id as string) ?? [];
      const values = list.map((l) => l.price);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const cheapest = list.find((l) => l.price === min);
      const priciest = list.find((l) => l.price === max);
      return {
        id: prod.id as string,
        name: prod.name as string,
        brand: (prod.brand as string | null) ?? null,
        category: (prod.category as string | null) ?? null,
        subcategory: (prod.subcategory as string | null) ?? null,
        ean: (prod.ean as string | null) ?? null,
        product_status: (prod.product_status as string | null) ?? null,
        avg_price: Math.round(avg * 100) / 100,
        min_price: min,
        max_price: max,
        price_spread: min > 0 ? Math.round(((max - min) / min) * 1000) / 10 : 0,
        weekly_change: prod.weekly_change == null ? null : Number(prod.weekly_change),
        monthly_change: prod.monthly_change == null ? null : Number(prod.monthly_change),
        yearly_change: prod.yearly_change == null ? null : Number(prod.yearly_change),
        chains_count: new Set(list.map((l) => l.chain_id)).size,
        cheapest_chain: cheapest ? (chainName.get(cheapest.chain_id) ?? null) : null,
        most_expensive_chain: priciest ? (chainName.get(priciest.chain_id) ?? null) : null,
      };
    });

    products.sort((a, b) => Math.abs(b.weekly_change ?? 0) - Math.abs(a.weekly_change ?? 0));
    return { run: runInfo, products: products.slice(0, limit) };
  } catch (e: unknown) {
    console.info('fetchLatestScanRunProducts schema error:', (e as Error).message);
    return null;
  }
}

export async function insertScanRun(payload: {
  id: string;
  run_date: string;
  run_time: string;
  chains_scanned: number;
}) {
  const supabase = createClient();
  const { error } = await supabase.from('scan_runs').insert({
    ...payload,
    products_found: 0,
    new_products: 0,
    price_changes: 0,
    avg_inflation: 0,
    run_status: 'running',
  });
  if (error) console.info('insertScanRun error:', error.message);
  return !error;
}

// ── Per-chain scan results (persisted when scan jobs complete) ──
export interface ScanChainResult {
  id: string;
  runId: string;
  chainId: string;
  chainName: string;
  resultStatus: 'success' | 'warning' | 'error';
  dataSource: 'live' | 'simulated';
  productsFound: number;
  priceChanges: number;
  avgPrice: number | null;
  coverageRate: number;
  durationMs: number | null;
  errorMessage: string | null;
  finishedAt: string | null;
}

function mapScanChainResult(row: Record<string, unknown>): ScanChainResult {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    chainId: String(row.chain_id),
    chainName: String(row.chain_name ?? ''),
    resultStatus: (row.result_status as ScanChainResult['resultStatus']) ?? 'success',
    dataSource: (row.data_source as ScanChainResult['dataSource']) ?? 'live',
    productsFound: Number(row.products_found ?? 0),
    priceChanges: Number(row.price_changes ?? 0),
    avgPrice: row.avg_price == null ? null : Number(row.avg_price),
    coverageRate: Number(row.coverage_rate ?? 0),
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    errorMessage: (row.error_message as string | null) ?? null,
    finishedAt: (row.finished_at as string | null) ?? null,
  };
}

/** Per-chain results for a specific scan run. */
export async function fetchScanChainResults(runId: string): Promise<ScanChainResult[]> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('scan_chain_results')
      .select('*')
      .eq('run_id', runId)
      .order('chain_name', { ascending: true });
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchScanChainResults error:', error.message);
      return [];
    }
    return (data ?? []).map((r) => mapScanChainResult(r as Record<string, unknown>));
  } catch (e: unknown) {
    console.info('fetchScanChainResults schema error:', (e as Error).message);
    return [];
  }
}

/** Most recent persisted result for every chain (one row per chain). */
export async function fetchLatestChainResults(): Promise<Record<string, ScanChainResult>> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('scan_chain_results')
      .select('*')
      .order('finished_at', { ascending: false })
      .limit(600);
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchLatestChainResults error:', error.message);
      return {};
    }
    const latest: Record<string, ScanChainResult> = {};
    for (const row of data ?? []) {
      const mapped = mapScanChainResult(row as Record<string, unknown>);
      if (!latest[mapped.chainId]) latest[mapped.chainId] = mapped;
    }
    return latest;
  } catch (e: unknown) {
    console.info('fetchLatestChainResults schema error:', (e as Error).message);
    return {};
  }
}

// ── Inflation Metrics ─────────────────────────────────────────
// Weekly series: rows are written by the refresh_inflation_metrics() RPC (computed in the
// database from chain_price_history). Nothing is extrapolated or estimated on the client.
export async function fetchInflationMetrics(limit = 52) {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('inflation_metrics')
      .select('week_date, week_label, inflacao, ipca, produtos')
      .order('week_date', { ascending: false })
      .limit(limit);
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchInflationMetrics error:', error.message);
      return null;
    }
    return data ? [...data].reverse() : data;
  } catch (e: unknown) {
    console.info('fetchInflationMetrics schema error:', (e as Error).message);
    return null;
  }
}

/**
 * Recomputes the weekly inflation series in the database (admin only) from real scraped prices.
 * p_weeks defaults to 3 (cheap). Longer backfills must use backfillInflationHistory (batched).
 */
export async function refreshInflationMetrics(weeks = 3): Promise<{
  ok: boolean;
  weeksWritten?: number;
  weeksUnchanged?: number;
  weeksSkipped?: number;
  error?: string;
}> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase.rpc('refresh_inflation_metrics', { p_weeks: weeks });
    if (error) {
      return {
        ok: false,
        error: isTimeoutMessage(error.code, error.message)
          ? 'Tempo esgotado no banco de dados ao recalcular o histórico. Use o recálculo em lotes.'
          : error.message,
      };
    }
    const res = (data ?? {}) as {
      weeks_written?: number;
      weeks_unchanged?: number;
      weeks_skipped?: number;
    };
    return {
      ok: true,
      weeksWritten: Number(res.weeks_written ?? 0),
      weeksUnchanged: Number(res.weeks_unchanged ?? 0),
      weeksSkipped: Number(res.weeks_skipped ?? 0),
    };
  } catch (e: unknown) {
    return { ok: false, error: (e as Error).message };
  }
}

export const isTimeoutMessage = (code: string | undefined, message: string): boolean =>
  code === '57014' || /statement timeout|canceling statement|timeout/i.test(message);

export interface InflationRecomputeResult {
  ok: boolean;
  error?: string;
  regionsRefreshed: number;
  regionsTotal: number;
}

/**
 * One recompute per scan: weekly series (last 3 weeks) + KPI cache, ONE REGION PER CALL so that no
 * single statement depends on a larger timeout. Errors are collected and returned, never swallowed.
 */
export async function refreshInflationMetricsAndCache(
  onRegion?: (done: number, total: number, region: string) => void
): Promise<InflationRecomputeResult> {
  const supabase = createClient();
  const errors: string[] = [];

  const { error: metricsErr } = await supabase.rpc('refresh_inflation_metrics', { p_weeks: 3 });
  if (metricsErr) {
    errors.push(
      isTimeoutMessage(metricsErr.code, metricsErr.message)
        ? 'métricas semanais: tempo esgotado no banco de dados'
        : `métricas semanais: ${metricsErr.message}`
    );
  }

  const cache = await refreshInflationKpiCacheByRegion(onRegion);
  if (cache.error) errors.push(cache.error);

  return {
    ok: errors.length === 0,
    error: errors.length > 0 ? errors.join('; ') : undefined,
    regionsRefreshed: cache.regionsRefreshed,
    regionsTotal: cache.regionsTotal,
  };
}

/** Lists the regions (one cheap RPC) and recomputes the KPI cache one region per call. */
export async function refreshInflationKpiCacheByRegion(
  onRegion?: (done: number, total: number, region: string) => void
): Promise<InflationRecomputeResult> {
  const supabase = createClient();
  const errors: string[] = [];
  const { data: listed, error: listErr } = await supabase.rpc('refresh_inflation_kpi_cache');
  if (listErr) {
    return {
      ok: false,
      error: `lista de regiões: ${listErr.message}`,
      regionsRefreshed: 0,
      regionsTotal: 0,
    };
  }
  const regions = ((listed as { regions?: string[] } | null)?.regions ?? []) as string[];
  let done = 0;
  for (const region of regions) {
    const { error } = await supabase.rpc('refresh_inflation_kpi_cache_region', {
      p_region: region,
    });
    if (error) {
      errors.push(
        isTimeoutMessage(error.code, error.message)
          ? `região ${region}: tempo esgotado no banco de dados`
          : `região ${region}: ${error.message}`
      );
    } else {
      done += 1;
    }
    onRegion?.(done, regions.length, region);
  }
  return {
    ok: errors.length === 0,
    error: errors.length > 0 ? errors.join('; ') : undefined,
    regionsRefreshed: done,
    regionsTotal: regions.length,
  };
}

export interface InflationBackfillProgress {
  batch: number;
  totalBatches: number;
  percent: number;
  weeksWritten: number;
  weeksUnchanged: number;
  weeksSkipped: number;
}

export interface InflationBackfillResult {
  ok: boolean;
  error?: string;
  weeksWritten: number;
  weeksUnchanged: number;
  weeksSkipped: number;
  batchesDone: number;
  totalBatches: number;
  regionsRefreshed: number;
  regionsTotal: number;
}

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
function mondayOf(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

/**
 * Explicit backfill, executed by the client in batches (default 13 weeks per call) so that no
 * single RPC depends on a larger statement_timeout. Walks forward from `totalWeeks` ago to now,
 * passing p_start_week for each batch, then refreshes the KPI cache region by region.
 */
export async function backfillInflationHistory(
  totalWeeks = 104,
  batchWeeks = 13,
  onProgress?: (p: InflationBackfillProgress) => void,
  signal?: AbortSignal
): Promise<InflationBackfillResult> {
  const supabase = createClient();
  const currentMonday = mondayOf(new Date());
  const firstMonday = new Date(currentMonday.getTime());
  firstMonday.setUTCDate(firstMonday.getUTCDate() - (totalWeeks - 1) * 7);
  const totalBatches = Math.ceil(totalWeeks / batchWeeks);
  const acc: InflationBackfillResult = {
    ok: true,
    weeksWritten: 0,
    weeksUnchanged: 0,
    weeksSkipped: 0,
    batchesDone: 0,
    totalBatches,
    regionsRefreshed: 0,
    regionsTotal: 0,
  };

  for (let b = 0; b < totalBatches; b++) {
    if (signal?.aborted) {
      return { ...acc, ok: false, error: 'Recalculo cancelado.' };
    }
    const start = new Date(firstMonday.getTime());
    start.setUTCDate(start.getUTCDate() + b * batchWeeks * 7);
    const weeksInBatch = Math.min(batchWeeks, totalWeeks - b * batchWeeks);
    const { data, error } = await supabase.rpc('refresh_inflation_metrics', {
      p_weeks: weeksInBatch,
      p_start_week: start.toISOString().slice(0, 10),
    });
    if (error) {
      const msg = isTimeoutMessage(error.code, error.message)
        ? `Lote ${b + 1}/${totalBatches}: tempo esgotado no banco de dados. Reduza o tamanho do lote ou peça ao dono do projeto para aumentar o statement_timeout do papel.`
        : `Lote ${b + 1}/${totalBatches}: ${error.message}`;
      return { ...acc, ok: false, error: msg };
    }
    const res = (data ?? {}) as {
      weeks_written?: number;
      weeks_unchanged?: number;
      weeks_skipped?: number;
    };
    acc.weeksWritten += Number(res.weeks_written ?? 0);
    acc.weeksUnchanged += Number(res.weeks_unchanged ?? 0);
    acc.weeksSkipped += Number(res.weeks_skipped ?? 0);
    acc.batchesDone = b + 1;
    onProgress?.({
      batch: b + 1,
      totalBatches,
      percent: Math.round(((b + 1) / (totalBatches + 1)) * 100),
      weeksWritten: acc.weeksWritten,
      weeksUnchanged: acc.weeksUnchanged,
      weeksSkipped: acc.weeksSkipped,
    });
  }

  // Keep the dashboard snapshot consistent, one region per call
  const cache = await refreshInflationKpiCacheByRegion();
  acc.regionsRefreshed = cache.regionsRefreshed;
  acc.regionsTotal = cache.regionsTotal;
  if (!cache.ok) {
    return { ...acc, ok: false, error: cache.error };
  }
  onProgress?.({
    batch: totalBatches,
    totalBatches,
    percent: 100,
    weeksWritten: acc.weeksWritten,
    weeksUnchanged: acc.weeksUnchanged,
    weeksSkipped: acc.weeksSkipped,
  });
  return acc;
}

export interface InflationCoverage {
  productsWithHistory: number;
  pairsWithHistory: number;
  newestObservation: string | null;
}

/** Products/pairs with at least two observations (usable for inflation). */
export async function fetchInflationCoverage(): Promise<InflationCoverage | null> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase.rpc('get_inflation_coverage');
    if (error) {
      console.info('fetchInflationCoverage error:', error.message);
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      products_with_history?: number;
      pairs_with_history?: number;
      newest_observation?: string | null;
    } | null;
    if (!row) return null;
    return {
      productsWithHistory: Number(row.products_with_history ?? 0),
      pairsWithHistory: Number(row.pairs_with_history ?? 0),
      newestObservation: row.newest_observation ?? null,
    };
  } catch (e: unknown) {
    console.info('fetchInflationCoverage schema error:', (e as Error).message);
    return null;
  }
}

export interface LastSuccessfulScan {
  lastSuccessAt: string | null;
  lastRunStatus: string | null;
  lastRunReason: string | null;
}

export async function fetchLastSuccessfulScan(): Promise<LastSuccessfulScan | null> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase.rpc('get_last_successful_scan');
    if (error) {
      console.info('fetchLastSuccessfulScan error:', error.message);
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      last_success_at?: string | null;
      last_run_status?: string | null;
      last_run_reason?: string | null;
    } | null;
    if (!row) return null;
    return {
      lastSuccessAt: row.last_success_at ?? null,
      lastRunStatus: row.last_run_status ?? null,
      lastRunReason: row.last_run_reason ?? null,
    };
  } catch (e: unknown) {
    console.info('fetchLastSuccessfulScan schema error:', (e as Error).message);
    return null;
  }
}

// ── Scan Config ───────────────────────────────────────────────
export async function fetchScanConfig() {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('scan_config')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchScanConfig error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchScanConfig schema error:', (e as Error).message);
    return null;
  }
}

export async function saveScanConfig(config: {
  scan_day: number;
  scan_hour: number;
  max_concurrent: number;
  retry_on_error: boolean;
  notify_on_complete: boolean;
  sms_alerts_enabled: boolean;
}) {
  const supabase = createClient();
  const { error } = await supabase
    .from('scan_config')
    .upsert({ id: 1, ...config, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) console.info('saveScanConfig error:', error.message);
  return !error;
}

// ── Scan Intervals & Coverage Alert Settings ──────────────────
export interface ScanGlobalSettings {
  global_interval_hours: number;
  coverage_warning_pct: number;
  coverage_critical_pct: number;
  coverage_drop_pct: number;
  coverage_window_days: number;
  alert_email_enabled: boolean;
  alert_in_app_enabled: boolean;
  alert_cooldown_hours: number;
}

export interface ChainScanPreference {
  chain_id: string;
  use_global_interval: boolean;
  interval_hours: number;
  priority: 'low' | 'normal' | 'high';
  alert_drop_pct: number | null;
  alert_min_coverage_pct: number | null;
  alerts_enabled: boolean;
}

export async function fetchScanGlobalSettings(): Promise<ScanGlobalSettings | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('scan_global_settings')
    .select(
      'global_interval_hours, coverage_warning_pct, coverage_critical_pct, coverage_drop_pct, coverage_window_days, alert_email_enabled, alert_in_app_enabled, alert_cooldown_hours'
    )
    .eq('id', 1)
    .maybeSingle();
  if (error) {
    console.info('fetchScanGlobalSettings error:', error.message);
    return null;
  }
  if (!data) return null;
  return {
    global_interval_hours: Number(data.global_interval_hours),
    coverage_warning_pct: Number(data.coverage_warning_pct),
    coverage_critical_pct: Number(data.coverage_critical_pct),
    coverage_drop_pct: Number(data.coverage_drop_pct),
    coverage_window_days: Number(data.coverage_window_days),
    alert_email_enabled: !!data.alert_email_enabled,
    alert_in_app_enabled: !!data.alert_in_app_enabled,
    alert_cooldown_hours: Number(data.alert_cooldown_hours),
  };
}

export async function saveScanGlobalSettings(
  settings: ScanGlobalSettings
): Promise<{ ok: boolean; error?: string }> {
  const supabase = createClient();
  const { error } = await supabase
    .from('scan_global_settings')
    .upsert({ id: 1, ...settings, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) {
    console.info('saveScanGlobalSettings error:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function fetchChainScanPreferences(): Promise<ChainScanPreference[] | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('chain_scan_preferences')
    .select(
      'chain_id, use_global_interval, interval_hours, priority, alert_drop_pct, alert_min_coverage_pct, alerts_enabled'
    );
  if (error) {
    console.info('fetchChainScanPreferences error:', error.message);
    return null;
  }
  return (data ?? []).map((r) => ({
    chain_id: String(r.chain_id),
    use_global_interval: !!r.use_global_interval,
    interval_hours: Number(r.interval_hours),
    priority: (r.priority as ChainScanPreference['priority']) ?? 'normal',
    alert_drop_pct: r.alert_drop_pct === null ? null : Number(r.alert_drop_pct),
    alert_min_coverage_pct:
      r.alert_min_coverage_pct === null ? null : Number(r.alert_min_coverage_pct),
    alerts_enabled: !!r.alerts_enabled,
  }));
}

export async function saveChainScanPreferences(
  prefs: ChainScanPreference[]
): Promise<{ ok: boolean; error?: string }> {
  if (prefs.length === 0) return { ok: true };
  const supabase = createClient();
  const now = new Date().toISOString();
  const { error } = await supabase.from('chain_scan_preferences').upsert(
    prefs.map((p) => ({ ...p, updated_at: now })),
    { onConflict: 'chain_id' }
  );
  if (error) {
    console.info('saveChainScanPreferences error:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

// ── Chain Store Configs (store URL + scraper per chain) ───────
export interface ChainScraperOptions {
  search_path?: string;
  item_regex?: string;
  name_regex?: string;
  price_regex?: string;
  link_regex?: string;
}

export interface ChainStoreConfig {
  chain_id: string;
  store_url: string | null;
  scraper_type:
    | 'vtex'
    | 'magento'
    | 'html_regex'
    | 'carrefour'
    | 'assai'
    | 'pao_de_acucar'
    | 'custom'
    | 'none';
  scraper_options: ChainScraperOptions | null;
  is_active: boolean;
  request_delay_ms: number;
  max_requests: number;
  notes: string | null;
  last_test_status: 'ok' | 'blocked' | 'error' | null;
  last_test_at: string | null;
  last_test_message: string | null;
}

export async function fetchChainStoreConfigs(): Promise<ChainStoreConfig[] | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('chain_store_configs')
    .select(
      'chain_id, store_url, scraper_type, scraper_options, is_active, request_delay_ms, max_requests, notes, last_test_status, last_test_at, last_test_message'
    );
  if (error) {
    console.info('fetchChainStoreConfigs error:', error.message);
    return null;
  }
  return (data ?? []).map((r) => ({
    chain_id: String(r.chain_id),
    store_url: (r.store_url as string | null) ?? null,
    scraper_type: ((r.scraper_type as string) ?? 'vtex') as ChainStoreConfig['scraper_type'],
    scraper_options:
      r.scraper_options && typeof r.scraper_options === 'object'
        ? (r.scraper_options as ChainScraperOptions)
        : null,
    is_active: r.is_active !== false,
    request_delay_ms: Number(r.request_delay_ms ?? 150),
    max_requests: Number(r.max_requests ?? 80),
    notes: (r.notes as string | null) ?? null,
    last_test_status: (r.last_test_status as ChainStoreConfig['last_test_status']) ?? null,
    last_test_at: (r.last_test_at as string | null) ?? null,
    last_test_message: (r.last_test_message as string | null) ?? null,
  }));
}

export async function saveChainStoreConfigs(
  configs: ChainStoreConfig[]
): Promise<{ ok: boolean; error?: string }> {
  if (configs.length === 0) return { ok: true };
  const supabase = createClient();
  const now = new Date().toISOString();
  const { error } = await supabase.from('chain_store_configs').upsert(
    configs.map((c) => ({
      chain_id: c.chain_id,
      store_url: c.store_url && c.store_url.trim() ? c.store_url.trim() : null,
      scraper_type: c.scraper_type,
      scraper_options: c.scraper_options ?? null,
      is_active: c.is_active,
      request_delay_ms: c.request_delay_ms,
      max_requests: c.max_requests,
      notes: c.notes && c.notes.trim() ? c.notes.trim() : null,
      updated_at: now,
    })),
    { onConflict: 'chain_id' }
  );
  if (error) {
    console.info('saveChainStoreConfigs error:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export interface StoreTestCheck {
  label: string;
  level: 'ok' | 'warn' | 'error';
  detail: string;
}

export interface StoreTestSample {
  name: string;
  price: number;
  url: string;
}

export interface StoreTestDetails {
  checks: StoreTestCheck[];
  samples: StoreTestSample[];
  testedUrl?: string;
  term?: string;
  durationMs?: number;
}

export async function testChainStoreConfig(
  chainId: string,
  storeUrl: string,
  scraperType?: ChainStoreConfig['scraper_type'],
  scraperOptions?: ChainScraperOptions | null,
  term?: string
): Promise<{
  ok: boolean;
  status: 'ok' | 'blocked' | 'error';
  message: string;
  details?: StoreTestDetails;
}> {
  try {
    const res = await fetch('/api/test-store-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chainId, storeUrl, scraperType, scraperOptions, term }),
    });
    const json = (await res.json().catch(() => null)) as {
      status?: 'ok' | 'blocked' | 'error';
      message?: string;
      error?: string;
      checks?: StoreTestCheck[];
      samples?: StoreTestSample[];
      testedUrl?: string;
      term?: string;
      durationMs?: number;
    } | null;
    if (!res.ok || !json?.status) {
      return {
        ok: false,
        status: 'error',
        message: json?.error ?? `Falha ao testar (HTTP ${res.status})`,
      };
    }
    return {
      ok: json.status === 'ok',
      status: json.status,
      message: json.message ?? '',
      details: {
        checks: json.checks ?? [],
        samples: json.samples ?? [],
        testedUrl: json.testedUrl,
        term: json.term,
        durationMs: json.durationMs,
      },
    };
  } catch (e: unknown) {
    return { ok: false, status: 'error', message: e instanceof Error ? e.message : 'Erro de rede' };
  }
}

// ── Subscriber Gate ───────────────────────────────────────────
export async function fetchSubscriptionGateStatus(): Promise<boolean> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('scan_config')
      .select('accept_new_subscribers')
      .eq('id', 1)
      .maybeSingle();
    if (error) {
      console.info('fetchSubscriptionGateStatus error:', error.message);
      return false;
    }
    return data?.accept_new_subscribers ?? false;
  } catch (e: unknown) {
    console.info('fetchSubscriptionGateStatus schema error:', (e as Error).message);
    return false;
  }
}

export async function updateSubscriptionGateStatus(open: boolean): Promise<boolean> {
  const supabase = createClient();
  const { error } = await supabase
    .from('scan_config')
    .upsert(
      { id: 1, accept_new_subscribers: open, updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );
  if (error) {
    console.info('updateSubscriptionGateStatus error:', error.message);
    return false;
  }
  return true;
}

// ── Price Alerts ──────────────────────────────────────────────
export async function fetchPriceAlerts() {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('price_alerts')
      .select('*')
      .eq('alert_status', 'active')
      .order('created_at', { ascending: false });
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchPriceAlerts error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchPriceAlerts schema error:', (e as Error).message);
    return null;
  }
}

export async function createPriceAlert(alert: {
  product_name: string;
  chain_name?: string;
  threshold_pct: number;
  phone_number: string;
}) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('price_alerts')
    .insert({ ...alert, alert_status: 'active' })
    .select()
    .single();
  if (error) {
    console.info('createPriceAlert error:', error.message);
    return null;
  }
  return data;
}

export async function deletePriceAlert(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('price_alerts').delete().eq('id', id);
  if (error) console.info('deletePriceAlert error:', error.message);
  return !error;
}

// ── Price Thresholds ──────────────────────────────────────────
export async function fetchPriceThresholds() {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('price_thresholds')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchPriceThresholds error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchPriceThresholds schema error:', (e as Error).message);
    return null;
  }
}

export async function createPriceThreshold(threshold: {
  label: string;
  target_type: 'product' | 'category' | 'inflation';
  product_id: string | null;
  product_name: string | null;
  category: string | null;
  threshold_type: 'pct' | 'brl';
  threshold_value: number;
}) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('price_thresholds')
    .insert({ ...threshold, active: true })
    .select()
    .single();
  if (error) {
    console.info('createPriceThreshold error:', error.message);
    return null;
  }
  return data;
}

export async function deletePriceThreshold(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('price_thresholds').delete().eq('id', id);
  if (error) console.info('deletePriceThreshold error:', error.message);
  return !error;
}

export async function togglePriceThreshold(id: string, active: boolean) {
  const supabase = createClient();
  const { error } = await supabase
    .from('price_thresholds')
    .update({ active, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) console.info('togglePriceThreshold error:', error.message);
  return !error;
}

// ── Threshold Alerts ──────────────────────────────────────────
export async function fetchThresholdAlerts(includeAll = true) {
  const supabase = createClient();
  try {
    let query = supabase
      .from('threshold_alerts')
      .select('*')
      .order('triggered_at', { ascending: false })
      .limit(100);
    if (!includeAll) {
      query = query.eq('dismissed', false);
    }
    const { data, error } = await query;
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchThresholdAlerts error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchThresholdAlerts schema error:', (e as Error).message);
    return null;
  }
}

export async function fetchUndismissedAlertCount(): Promise<number> {
  const supabase = createClient();
  try {
    const { count, error } = await supabase
      .from('threshold_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('dismissed', false);
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function dismissThresholdAlert(id: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from('threshold_alerts')
    .update({ dismissed: true })
    .eq('id', id);
  if (error) console.info('dismissThresholdAlert error:', error.message);
  return !error;
}

// ── Products (for threshold form selector) ────────────────────
/** Categorias reais do catálogo (não arquivados), com contagem, da maior para a menor. */
export async function fetchProductCategories(): Promise<string[]> {
  const supabase = createClient();
  try {
    const rows = await fetchAllRows<{ id: string; category: string | null }>((from, to) =>
      supabase
        .from('products')
        .select('id, category')
        .neq('product_status', 'archived')
        .order('id')
        .range(from, to)
        .then((r) => ({
          data: r.data as { id: string; category: string | null }[] | null,
          error: r.error,
        }))
    );
    const count = new Map<string, number>();
    for (const r of rows) if (r.category) count.set(r.category, (count.get(r.category) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  } catch (e: unknown) {
    console.info('fetchProductCategories error:', (e as Error).message);
    return [];
  }
}

export async function fetchProducts(limit = 200) {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('products')
      .select('id, name, category')
      .order('name', { ascending: true })
      .limit(limit);
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchProducts error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchProducts schema error:', (e as Error).message);
    return null;
  }
}

// ── Dashboard KPIs ────────────────────────────────────────────
// Inflation figures are null when there is not enough real price history (never 0).
// *Partial: the real history span is below 70% of the nominal window (7d/30d/365d).
export interface DashboardKPIs {
  /** custo médio da cesta básica entre as redes comparáveis (0 = sem dados suficientes) */
  avgPrice: number;
  cestaChains: number;
  cestaItems: number;
  weeklyInflation: number | null;
  weeklyInflationDelta: number | null;
  weeklySamples: number;
  weeklySpanDays: number | null;
  weeklyPartial: boolean;
  monthlyInflation: number | null;
  monthlyInflationDelta: number | null;
  monthlySamples: number;
  monthlySpanDays: number | null;
  monthlyPartial: boolean;
  annualInflation: number | null;
  annualInflationDelta: number | null;
  annualSamples: number;
  annualSpanDays: number | null;
  annualPartial: boolean;
  annualInsufficient: boolean;
  newestObservation: string | null;
  kpiComputedAt: string | null;
  kpiIsStale: boolean;
  totalProducts: number;
  newProductsThisWeek: number;
  activeChains: number;
  totalChains: number;
  failedChain: string | null;
  weeklySource?: string;
  monthlySource?: string;
  annualSource?: string;
}

interface InflationKpiRow {
  weekly: number | null;
  weekly_delta: number | null;
  weekly_samples: number | null;
  weekly_span_days: number | null;
  weekly_partial: boolean | null;
  monthly: number | null;
  monthly_delta: number | null;
  monthly_samples: number | null;
  monthly_span_days: number | null;
  monthly_partial: boolean | null;
  annual: number | null;
  annual_delta: number | null;
  annual_samples: number | null;
  annual_span_days: number | null;
  annual_partial: boolean | null;
  annual_insufficient: boolean | null;
  newest_observation: string | null;
  computed_at: string | null;
  is_stale: boolean | null;
}

const round2 = (v: number | null | undefined): number | null =>
  v === null || v === undefined || !Number.isFinite(Number(v))
    ? null
    : Math.round(Number(v) * 100) / 100;

const spanOf = (v: number | null | undefined): number | null =>
  v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v));

export async function fetchDashboardKPIs(region?: string | null): Promise<DashboardKPIs | null> {
  const supabase = createClient();
  try {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // Build chains query — filter by coverage_region when region is set
    let chainsQuery = supabase
      .from('supermarket_chains')
      .select('id, name, scan_status, enabled, last_scan');
    if (region && region !== 'Nacional') {
      chainsQuery = chainsQuery.eq('coverage_region', region);
    }

    const regionParam = region && region !== 'Nacional' ? region : null;

    // "Média Nacional" = custo médio da cesta básica entre as redes comparáveis, nos itens que TODAS elas têm
    // (mesma regra de cobertura da página /cesta-basica, via buildComparison). A média simples de avg_price de
    // todos os produtos misturava arroz com perfume e deixou de fazer sentido com o catálogo real.
    const fetchAvgPrice = async (): Promise<{ cost: number; chains: number; items: number }> => {
      const [pricesRes, chainsRes2] = await Promise.all([
        supabase.from('cesta_basica_chain_prices').select('item_id, chain_id, price, in_stock'),
        (() => {
          let q = supabase.from('supermarket_chains').select('id, stores').eq('enabled', true);
          if (region && region !== 'Nacional') q = q.eq('coverage_region', region);
          return q;
        })(),
      ]);
      if (pricesRes.error || chainsRes2.error) {
        const err = pricesRes.error ?? chainsRes2.error;
        if (err && isSchemaError(err)) throw err;
        console.info('fetchDashboardKPIs cesta cost error:', err?.message);
        return { cost: 0, chains: 0, items: 0 };
      }
      const chainRows = chainsRes2.data ?? [];
      const allowed = new Set(chainRows.map((c) => c.id as string));
      const stores = Object.fromEntries(
        chainRows.map((c) => [c.id as string, Number(c.stores ?? 0)])
      );
      const rows = ((pricesRes.data ?? []) as PriceRow[]).filter((r) => allowed.has(r.chain_id));
      const cmp = buildComparison(rows, stores);
      if (!cmp.chainIds.length || !cmp.commonItemIds.length)
        return { cost: 0, chains: 0, items: 0 };
      const common = new Set(cmp.commonItemIds);
      let sum = 0;
      for (const chainId of cmp.chainIds) {
        for (const r of rows) {
          if (r.chain_id === chainId && r.in_stock && r.price > 0 && common.has(r.item_id))
            sum += Number(r.price);
        }
      }
      return { cost: sum / cmp.chainIds.length, chains: cmp.chainIds.length, items: common.size };
    };

    const [totalRes, newRes, cestaCost, chainsResult, kpiRes] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .gte('discovered_at', weekAgo),
      fetchAvgPrice(),
      chainsQuery,
      // All inflation figures come from the database, aggregated over chain_price_history (no row cap)
      supabase.rpc('get_inflation_kpis', { p_region: regionParam }),
    ]);

    const { data: chains, error: chainError } = chainsResult;
    if (totalRes.error && isSchemaError(totalRes.error)) throw totalRes.error;
    if (chainError) {
      if (isSchemaError(chainError)) throw chainError;
      console.info('fetchDashboardKPIs chains error:', chainError.message);
    }
    if (kpiRes.error) {
      if (isSchemaError(kpiRes.error)) throw kpiRes.error;
      console.info('fetchDashboardKPIs inflation rpc error:', kpiRes.error.message);
    }

    const kpiRow = (
      Array.isArray(kpiRes.data) ? kpiRes.data[0] : kpiRes.data
    ) as InflationKpiRow | null;

    const weeklySamples = Number(kpiRow?.weekly_samples ?? 0);
    const monthlySamples = Number(kpiRow?.monthly_samples ?? 0);
    const annualSamples = Number(kpiRow?.annual_samples ?? 0);
    const weeklyInflation = round2(kpiRow?.weekly);
    const monthlyInflation = round2(kpiRow?.monthly);
    const annualInflation = round2(kpiRow?.annual);
    const weeklySpanDays = spanOf(kpiRow?.weekly_span_days);
    const monthlySpanDays = spanOf(kpiRow?.monthly_span_days);
    const annualSpanDays = spanOf(kpiRow?.annual_span_days);
    const weeklyPartial = Boolean(kpiRow?.weekly_partial) && weeklyInflation !== null;
    const monthlyPartial = Boolean(kpiRow?.monthly_partial) && monthlyInflation !== null;
    const annualPartial = Boolean(kpiRow?.annual_partial) && annualInflation !== null;
    const annualInsufficient = Boolean(kpiRow?.annual_insufficient);

    // Footnote always carries the real span in days and the pair count
    const describe = (
      window: string,
      value: number | null,
      samples: number,
      span: number | null,
      partial: boolean,
      insufficient = false
    ) => {
      const spanTxt = span === null ? '' : `${span} dias`;
      if (insufficient) {
        return `Histórico insuficiente (${spanTxt || '0 dias'}) · ${samples} pares · janela de ${window} incompleta`;
      }
      if (value === null) return `Sem dados suficientes · ${window} · ${samples} pares`;
      if (partial) {
        return `chain_price_history · variação em ${spanTxt} (janela de ${window} ainda incompleta) · ${samples} pares`;
      }
      return `chain_price_history · ${window} · ${spanTxt} de histórico · ${samples} pares`;
    };

    // ── Products count ──
    const totalProducts = totalRes.count ?? 0;
    const newProductsThisWeek = newRes.count ?? 0;

    // ── Chains ──
    const enabledChains = chains?.filter((c) => c.enabled) ?? [];
    const activeChains = enabledChains.filter(
      (c) => c.scan_status !== 'error' && c.last_scan && String(c.last_scan) >= weekAgo
    ).length;
    const totalChains = enabledChains.length;
    const failedChain = enabledChains.find((c) => c.scan_status === 'error')?.name ?? null;

    return {
      avgPrice: Math.round(cestaCost.cost * 100) / 100,
      cestaChains: cestaCost.chains,
      cestaItems: cestaCost.items,
      weeklyInflation,
      weeklyInflationDelta: round2(kpiRow?.weekly_delta),
      weeklySamples,
      weeklySpanDays,
      weeklyPartial,
      monthlyInflation,
      monthlyInflationDelta: round2(kpiRow?.monthly_delta),
      monthlySamples,
      monthlySpanDays,
      monthlyPartial,
      annualInflation,
      annualInflationDelta: round2(kpiRow?.annual_delta),
      annualSamples,
      annualSpanDays,
      annualPartial,
      annualInsufficient,
      newestObservation: kpiRow?.newest_observation ?? null,
      kpiComputedAt: kpiRow?.computed_at ?? null,
      kpiIsStale: Boolean(kpiRow?.is_stale),
      totalProducts,
      newProductsThisWeek,
      activeChains,
      totalChains,
      failedChain,
      weeklySource: describe('7d', weeklyInflation, weeklySamples, weeklySpanDays, weeklyPartial),
      monthlySource: describe(
        '30d',
        monthlyInflation,
        monthlySamples,
        monthlySpanDays,
        monthlyPartial
      ),
      annualSource: describe(
        '365d',
        annualInflation,
        annualSamples,
        annualSpanDays,
        annualPartial,
        annualInsufficient
      ),
    };
  } catch (e: unknown) {
    console.info('fetchDashboardKPIs error:', (e as Error).message);
    return null;
  }
}

// ── Chain Price Index ─────────────────────────────────────────
export interface ChainPriceIndexRow {
  chainId: string;
  chainName: string;
  shortName: string;
  state: string;
  /** Estados selecionados em que a rede atua (state + reach_states); redes de vários estados repetem o mesmo índice em cada um. */
  states: string[];
  /** Base 100 = mediana entre redes, comparando o MESMO item (EAN) em >= 3 redes. */
  index: number;
  /** Itens iguais comparados (a rede só aparece com >= 30). */
  itemsCompared: number;
  color: string;
}

/**
 * Nível de preço relativo por rede (RPC get_chain_price_level): razão preço/mediana do mesmo item entre redes,
 * média geométrica por rede. Nunca média de preços de cestas diferentes. Redes sem itens comparáveis suficientes
 * não aparecem (a tela mostra "dados insuficientes").
 */
export async function fetchChainPriceIndex(
  region?: string | null,
  states?: string[] | null
): Promise<ChainPriceIndexRow[] | null> {
  const supabase = createClient();
  try {
    let chainsQuery = supabase
      .from('supermarket_chains')
      .select('id, name, short_name, color, state, reach_states')
      .eq('enabled', true);
    if (region && region !== 'Nacional') {
      chainsQuery = chainsQuery.eq('coverage_region', region);
    }
    if (states && states.length > 0) {
      chainsQuery = chainsQuery.or(stateOrReachFilter(states));
    }

    const [chainsRes, levelRes] = await Promise.all([
      chainsQuery,
      supabase.rpc('get_chain_price_level', { p_max_age_days: 3 }),
    ]);

    if (chainsRes.error) {
      if (isSchemaError(chainsRes.error)) throw chainsRes.error;
      console.info('fetchChainPriceIndex chains error:', chainsRes.error.message);
      return null;
    }
    if (levelRes.error) {
      console.info('fetchChainPriceIndex level error:', levelRes.error.message);
      return null;
    }

    const chains = chainsRes.data ?? [];
    const byId = new Map(chains.map((c) => [c.id, c]));
    const levels =
      (
        levelRes.data as {
          redes?: {
            chain_id: string;
            nome: string;
            cor: string | null;
            itens: number;
            indice: number | null;
          }[];
        } | null
      )?.redes ?? [];

    return levels
      .filter((r) => r.indice !== null && r.indice !== undefined && byId.has(r.chain_id))
      .map((r) => {
        const c = byId.get(r.chain_id)!;
        return {
          chainId: r.chain_id,
          chainName: c.name,
          shortName: c.short_name ?? c.name,
          state:
            (states && states.length > 0 ? chainStatesIn(c, states)[0] : undefined) ??
            c.state ??
            '',
          states: states && states.length > 0 ? chainStatesIn(c, states) : c.state ? [c.state] : [],
          index: Math.round(Number(r.indice) * 1000) / 10,
          itemsCompared: Number(r.itens ?? 0),
          color: r.cor ?? c.color ?? '#6B7280',
        };
      })
      .sort((a, b) => b.index - a.index);
  } catch (e: unknown) {
    console.info('fetchChainPriceIndex error:', (e as Error).message);
    return null;
  }
}

// ── Watchlist ─────────────────────────────────────────────────

export interface WatchlistItem {
  id: string;
  user_id: string;
  product_id: string;
  product_name: string;
  product_category: string | null;
  product_ean: string | null;
  added_at: string;
  notes: string | null;
  alert_min: number | null;
  alert_max: number | null;
  alert_triggered: boolean;
  alert_triggered_at: string | null;
  alert_triggered_chain: string | null;
  alert_triggered_price: number | null;
}

export async function fetchWatchlist(): Promise<WatchlistItem[] | null> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('watchlist')
      .select('*')
      .order('added_at', { ascending: false });
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchWatchlist error:', error.message);
      return null;
    }
    return data;
  } catch (e: unknown) {
    console.info('fetchWatchlist schema error:', (e as Error).message);
    return null;
  }
}

export async function addToWatchlist(item: {
  product_id: string;
  product_name: string;
  product_category?: string | null;
  product_ean?: string | null;
  notes?: string | null;
}): Promise<WatchlistItem | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('watchlist')
    .upsert({ ...item, user_id: user.id }, { onConflict: 'user_id,product_id' })
    .select()
    .single();
  if (error) {
    console.info('addToWatchlist error:', error.message);
    return null;
  }
  return data;
}

export async function removeFromWatchlist(productId: string): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { error } = await supabase
    .from('watchlist')
    .delete()
    .eq('user_id', user.id)
    .eq('product_id', productId);
  if (error) {
    console.info('removeFromWatchlist error:', error.message);
    return false;
  }
  return true;
}

export async function isInWatchlist(productId: string): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data, error } = await supabase
    .from('watchlist')
    .select('id')
    .eq('user_id', user.id)
    .eq('product_id', productId)
    .maybeSingle();
  if (error) return false;
  return !!data;
}

export async function updateWatchlistAlert(
  productId: string,
  alertMin: number | null,
  alertMax: number | null
): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { error } = await supabase
    .from('watchlist')
    .update({
      alert_min: alertMin,
      alert_max: alertMax,
      // Reset triggered state when thresholds change
      alert_triggered: false,
      alert_triggered_at: null,
      alert_triggered_chain: null,
      alert_triggered_price: null,
    })
    .eq('user_id', user.id)
    .eq('product_id', productId);
  if (error) {
    console.info('updateWatchlistAlert error:', error.message);
    return false;
  }
  return true;
}

export async function dismissWatchlistAlert(productId: string): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { error } = await supabase
    .from('watchlist')
    .update({
      alert_triggered: false,
      alert_triggered_at: null,
      alert_triggered_chain: null,
      alert_triggered_price: null,
    })
    .eq('user_id', user.id)
    .eq('product_id', productId);
  if (error) {
    console.info('dismissWatchlistAlert error:', error.message);
    return false;
  }
  return true;
}

/**
 * Checks current chain prices against watchlist alert thresholds for the
 * logged-in user and flags any items where a threshold has been crossed.
 * Returns the number of newly triggered alerts.
 */
export async function checkAndFlagWatchlistAlerts(
  chainPricesMap: Record<string, { chain_name: string; price: number }[]>
): Promise<number> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;

  const { data: items, error } = await supabase
    .from('watchlist')
    .select('id, product_id, alert_min, alert_max, alert_triggered')
    .eq('user_id', user.id)
    .or('alert_min.not.is.null,alert_max.not.is.null');

  if (error || !items) return 0;

  let triggered = 0;
  for (const item of items) {
    if (item.alert_triggered) continue; // already flagged, skip until dismissed
    const chains = chainPricesMap[item.product_id] ?? [];
    if (chains.length === 0) continue;

    let triggerChain: string | null = null;
    let triggerPrice: number | null = null;

    for (const cp of chains) {
      const p = cp.price;
      if (item.alert_min != null && p <= item.alert_min) {
        triggerChain = cp.chain_name;
        triggerPrice = p;
        break;
      }
      if (item.alert_max != null && p >= item.alert_max) {
        triggerChain = cp.chain_name;
        triggerPrice = p;
        break;
      }
    }

    if (triggerChain && triggerPrice != null) {
      await supabase
        .from('watchlist')
        .update({
          alert_triggered: true,
          alert_triggered_at: new Date().toISOString(),
          alert_triggered_chain: triggerChain,
          alert_triggered_price: triggerPrice,
        })
        .eq('id', item.id);
      triggered++;
    }
  }
  return triggered;
}

/**
 * Preços atuais (em estoque, recentes, > 0) dos produtos monitorados, todas as redes.
 * Regras em src/lib/watchlistPrices.ts. Usado pelo Monitor de Produtos e pelo widget do Painel.
 */
export async function fetchWatchlistPriceSummaries(
  productIds: string[]
): Promise<Record<string, WatchlistPriceSummary>> {
  if (productIds.length === 0) return {};
  const supabase = createClient();
  const { data: products } = await supabase
    .from('products')
    .select('id, weekly_change')
    .in('id', productIds);
  const weeklyById: Record<string, number | null> = {};
  for (const p of products ?? []) {
    weeklyById[p.id as string] = p.weekly_change == null ? null : Number(p.weekly_change);
  }
  const rows = await fetchAllRows<{
    id: string;
    product_id: string;
    price: number;
    in_stock: boolean | null;
    scanned_at: string | null;
    supermarket_chains: { name?: string; color?: string } | null;
  }>((from, to) =>
    supabase
      .from('chain_prices')
      .select('id, product_id, price, in_stock, scanned_at, supermarket_chains(name, color)')
      .in('product_id', productIds)
      .order('id')
      .range(from, to)
      .then((r) => ({
        data: r.data as unknown as
          | {
              id: string;
              product_id: string;
              price: number;
              in_stock: boolean | null;
              scanned_at: string | null;
              supermarket_chains: { name?: string; color?: string } | null;
            }[]
          | null,
        error: r.error,
      }))
  );
  const raw: RawChainPrice[] = rows.map((r) => ({
    product_id: r.product_id,
    price: r.price,
    in_stock: r.in_stock,
    scanned_at: r.scanned_at,
    chain_name: r.supermarket_chains?.name ?? null,
    color: r.supermarket_chains?.color ?? null,
  }));
  return summarizeWatchlistPrices(productIds, raw, weeklyById);
}

// ── Chain Prices for Product Detail ──────────────────────────
export interface ChainPriceRow {
  chainId: string;
  chainName: string;
  shortName: string;
  color: string;
  stores: number;
  price: number;
  priceChange: number | null;
  inStock: boolean;
  url: string | null;
  lastSeen: string;
}

export async function fetchChainPricesForProduct(
  productId: string,
  region?: string | null
): Promise<ChainPriceRow[] | null> {
  const supabase = createClient();
  try {
    let chainsQuery = supabase
      .from('supermarket_chains')
      .select('id, name, short_name, color, stores, state, coverage_region')
      .eq('enabled', true);
    if (region && region !== 'Nacional') {
      chainsQuery = chainsQuery.eq('coverage_region', region);
    }

    const [chainsRes, pricesRes] = await Promise.all([
      chainsQuery,
      supabase
        .from('chain_prices')
        .select('chain_id, price, price_change, in_stock, url, scanned_at')
        .eq('product_id', productId)
        .eq('in_stock', true)
        .order('scanned_at', { ascending: false }),
    ]);

    if (chainsRes.error) {
      if (isSchemaError(chainsRes.error)) throw chainsRes.error;
      console.info('fetchChainPricesForProduct chains error:', chainsRes.error.message);
      return null;
    }
    if (pricesRes.error) {
      if (isSchemaError(pricesRes.error)) throw pricesRes.error;
      console.info('fetchChainPricesForProduct prices error:', pricesRes.error.message);
      return null;
    }

    const chains = chainsRes.data ?? [];
    const prices = pricesRes.data ?? [];

    const latestByChain: Record<string, (typeof prices)[0]> = {};
    for (const p of prices) {
      if (!latestByChain[p.chain_id]) {
        latestByChain[p.chain_id] = p;
      }
    }

    const result: ChainPriceRow[] = [];
    for (const chain of chains) {
      const p = latestByChain[chain.id];
      if (!p) continue;
      const d = p.scanned_at ? new Date(p.scanned_at) : null;
      const lastSeen = d
        ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
        : '—';
      result.push({
        chainId: chain.id,
        chainName: chain.name,
        shortName: chain.short_name ?? chain.name,
        color: chain.color ?? '#6B7280',
        stores: chain.stores ?? 0,
        price: Number(p.price),
        priceChange: p.price_change != null ? Number(p.price_change) : null,
        inStock: p.in_stock,
        url: p.url ?? null,
        lastSeen,
      });
    }

    return result.sort((a, b) => a.price - b.price);
  } catch (e: unknown) {
    console.info('fetchChainPricesForProduct error:', (e as Error).message);
    return null;
  }
}

// ── Product by ID ─────────────────────────────────────────────
export interface ProductDetail {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  ean: string | null;
  unit: string | null;
  avg_price: number | null;
  min_price: number | null;
  max_price: number | null;
  weekly_change: number | null;
  monthly_change: number | null;
  yearly_change: number | null;
  price_spread: number | null;
  cheapest_chain: string | null;
  most_expensive_chain: string | null;
  product_status: string | null;
  scan_count: number;
  discovered_at: string | null;
  last_updated: string | null;
}

export async function fetchProductById(productId: string): Promise<ProductDetail | null> {
  const supabase = createClient();
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .maybeSingle();
    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchProductById error:', error.message);
      return null;
    }
    return data as ProductDetail | null;
  } catch (e: unknown) {
    console.info('fetchProductById schema error:', (e as Error).message);
    return null;
  }
}

// ── Product Scan History (from scan_runs + chain_prices) ──────
export interface ProductScanHistoryEntry {
  id: string;
  date: string;
  time: string;
  avgPrice: number;
  prevAvg: number | null;
  change: number | null;
  chainsFound: number;
  priceChanges: number;
  status: string;
}

export async function fetchProductScanHistory(
  productId: string,
  limit = 10
): Promise<ProductScanHistoryEntry[] | null> {
  const supabase = createClient();
  try {
    // Snapshots of every scan (chain_price_history), falling back to chain_prices
    let { data, error } = await supabase
      .from('chain_price_history')
      .select('chain_id, price, price_change, scanned_at')
      .eq('product_id', productId)
      .order('scanned_at', { ascending: false })
      .limit(limit * 40); // fetch enough rows to group by date

    if (error) {
      const fallback = await supabase
        .from('chain_prices')
        .select('chain_id, price, price_change, scanned_at')
        .eq('product_id', productId)
        .order('scanned_at', { ascending: false })
        .limit(limit * 20);
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      if (isSchemaError(error)) throw error;
      console.info('fetchProductScanHistory error:', error.message);
      return null;
    }

    if (!data || data.length === 0) return [];

    // Group by date (day)
    const byDate: Record<string, { prices: number[]; changes: number[]; chains: Set<string> }> = {};
    for (const row of data) {
      const d = new Date(row.scanned_at);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (!byDate[dateKey]) byDate[dateKey] = { prices: [], changes: [], chains: new Set() };
      byDate[dateKey].prices.push(Number(row.price));
      if (row.price_change != null) byDate[dateKey].changes.push(Number(row.price_change));
      byDate[dateKey].chains.add(row.chain_id);
    }

    const entries = Object.entries(byDate)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, limit);

    const result: ProductScanHistoryEntry[] = entries.map(([dateKey, info], idx) => {
      const d = new Date(dateKey + 'T00:00:00');
      const avgPrice = info.prices.reduce((a, b) => a + b, 0) / info.prices.length;
      const priceChanges = info.changes.filter((c) => c !== 0).length;
      // Compute change vs previous entry
      const prevEntry = entries[idx + 1];
      let prevAvg: number | null = null;
      let change: number | null = null;
      if (prevEntry) {
        prevAvg = prevEntry[1].prices.reduce((a, b) => a + b, 0) / prevEntry[1].prices.length;
        change = prevAvg > 0 ? ((avgPrice - prevAvg) / prevAvg) * 100 : null;
      }
      return {
        id: `scan-${dateKey}`,
        date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`,
        time: '—',
        avgPrice: Math.round(avgPrice * 100) / 100,
        prevAvg: prevAvg != null ? Math.round(prevAvg * 100) / 100 : null,
        change: change != null ? Math.round(change * 10) / 10 : null,
        chainsFound: info.chains.size,
        priceChanges,
        status: 'completed',
      };
    });

    return result;
  } catch (e: unknown) {
    console.info('fetchProductScanHistory schema error:', (e as Error).message);
    return null;
  }
}

// ── Product Price History (weekly snapshots from chain_prices) ────────────────
export interface ProductPriceHistoryPoint {
  date: string;
  [chainShortName: string]: number | string;
}

export async function fetchProductPriceHistory(
  productId: string,
  weeks = 12
): Promise<ProductPriceHistoryPoint[] | null> {
  const supabase = createClient();
  try {
    const since = new Date();
    since.setDate(since.getDate() - weeks * 7);

    // Paginated: PostgREST caps a single response at ~1000 rows, which silently dropped the newest prices.
    const [chainsRes, prices] = await Promise.all([
      supabase.from('supermarket_chains').select('id, short_name, name').eq('enabled', true),
      fetchAllRows<{ chain_id: string; price: number; scanned_at: string }>((from, to) =>
        supabase
          .from('chain_price_history')
          .select('chain_id, price, scanned_at')
          .eq('product_id', productId)
          .gte('scanned_at', since.toISOString())
          .order('scanned_at', { ascending: true })
          .order('chain_id', { ascending: true })
          .range(from, to)
      ),
    ]);

    if (chainsRes.error) return null;

    const chains = chainsRes.data ?? [];

    if (prices.length === 0) return null;

    // Group by week (ISO week label) and chain
    const weekMap: Record<string, Record<string, number[]>> = {};
    for (const p of prices) {
      const d = new Date(p.scanned_at);
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(d.setDate(diff));
      const weekLabel = `${String(monday.getDate()).padStart(2, '0')}/${String(monday.getMonth() + 1).padStart(2, '0')}`;
      if (!weekMap[weekLabel]) weekMap[weekLabel] = {};
      if (!weekMap[weekLabel][p.chain_id]) weekMap[weekLabel][p.chain_id] = [];
      weekMap[weekLabel][p.chain_id].push(Number(p.price));
    }

    const chainMap: Record<string, string> = {};
    for (const c of chains) {
      chainMap[c.id] = c.short_name ?? c.name;
    }

    const result: ProductPriceHistoryPoint[] = Object.entries(weekMap).map(
      ([date, chainPrices]) => {
        const point: ProductPriceHistoryPoint = { date };
        let sum = 0;
        let count = 0;
        for (const [chainId, vals] of Object.entries(chainPrices)) {
          const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
          const shortName = chainMap[chainId];
          if (shortName) {
            point[shortName] = Math.round(avg * 100) / 100;
            sum += avg;
            count++;
          }
        }
        if (count > 0) point['Média'] = Math.round((sum / count) * 100) / 100;
        return point;
      }
    );

    return result;
  } catch (e: unknown) {
    console.info('fetchProductPriceHistory error:', (e as Error).message);
    return null;
  }
}

// ── Top Threshold Alerts (for AlertBanner) ────────────────────
export interface TopAlertInfo {
  count: number;
  items: Array<{ product_name: string; change_pct: number | null; chain_name: string | null }>;
}

export async function fetchTopAlerts(): Promise<TopAlertInfo | null> {
  const supabase = createClient();
  try {
    const { data, error, count } = await supabase
      .from('threshold_alerts')
      .select('product_name, change_pct, chain_name', { count: 'exact' })
      .eq('dismissed', false)
      .order('triggered_at', { ascending: false })
      .limit(5);

    if (error) {
      if (isSchemaError(error)) throw error;
      return null;
    }

    return {
      count: count ?? data?.length ?? 0,
      items: (data ?? []).map((d) => ({
        product_name: d.product_name,
        change_pct: d.change_pct != null ? Number(d.change_pct) : null,
        chain_name: d.chain_name ?? null,
      })),
    };
  } catch (e: unknown) {
    console.info('fetchTopAlerts error:', (e as Error).message);
    return null;
  }
}
