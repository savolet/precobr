/**
 * Pure helpers for the inflation KPI presentation and the cron gate.
 * No Deno/Supabase/React imports: unit-testable with `node --test`.
 */

export interface KpiWindowView {
  value: number | null;
  spanDays: number | null;
  partial: boolean;
  insufficient?: boolean;
}

/** "Sem dados suficientes" / "Histórico insuficiente (N dias)" / "+5.00%" — never "0.00%" for NULL. */
export function formatKpiValue(w: KpiWindowView): string {
  if (w.insufficient) return `Histórico insuficiente (${w.spanDays ?? 0} dias)`;
  if (w.value === null) return 'Sem dados suficientes';
  return w.value >= 0 ? `+${w.value.toFixed(2)}%` : `${w.value.toFixed(2)}%`;
}

/** "Parcial · N dias de histórico" badge, only when a number is shown and flagged partial. */
export function partialBadge(w: KpiWindowView): string | undefined {
  return w.partial && w.value !== null
    ? `Parcial · ${w.spanDays ?? 0} dias de histórico`
    : undefined;
}

/** "Dados de DD/MM, desatualizados" (deterministic, no locale/timezone dependency). */
export function staleLabel(computedAtIso: string | null): string {
  const m = computedAtIso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(computedAtIso) : null;
  return `Dados de ${m ? `${m[3]}/${m[2]}` : '—'}, desatualizados`;
}

/** Same rule as the SQL: stale when computed_at is older than 36 hours. */
export function isStaleCache(computedAtIso: string | null, nowMs: number): boolean {
  if (!computedAtIso) return false;
  return new Date(computedAtIso).getTime() < nowMs - 36 * 60 * 60 * 1000;
}

/** Constant-time string comparison (mirrors the edge functions). */
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export type CronGate = { allowed: true } | { allowed: false; status: 401 };

/**
 * Cron gate decision, evaluated BEFORE any side effect. A cron-style request (x-scan-secret header
 * or body.source === 'cron') is allowed only with a non-empty SCAN_CRON_SECRET and a matching header.
 */
export function evaluateCronGate(input: {
  providedSecret: string;
  cronSecret: string;
  bodySource?: string;
}): CronGate {
  const cronStyle = input.providedSecret.length > 0 || input.bodySource === 'cron';
  if (!cronStyle) return { allowed: true };
  const ok = input.cronSecret.length > 0 && timingSafeEqual(input.providedSecret, input.cronSecret);
  return ok ? { allowed: true } : { allowed: false, status: 401 };
}

/** Recompute policy (Problem 3): who runs the heavy recalculation, and when. */
export function shouldRecomputeInChunk(input: {
  manual: boolean;
  chunkDefined: boolean;
  chunk: number;
  totalChunks: number;
}): boolean {
  const manualChunkRun = input.manual && input.chunkDefined;
  if (manualChunkRun) return false; // globalScan.ts recalculates once, at the end
  return input.chunk === input.totalChunks - 1; // cron: last chunk only
}
