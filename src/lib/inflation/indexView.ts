/**
 * Funções PURAS da tela "Inflação por Rede": médias móveis, variação acumulada e ligação do estimador de vendas repetidas
 * às linhas devolvidas por price_series_pairs() (só admin). Sem acesso a banco ou rede.
 */
import {
  repeatSalesIndex,
  type PeriodResult,
  type PricePair,
  type RepeatSalesOptions,
} from './repeatSales.ts';

export type Granularity = 'day' | 'week' | 'fortnight' | 'month' | 'quarter' | 'semester' | 'year';
export type Source = 'coleta' | 'nfe';

export const GRANULARITY_LABEL: Record<Granularity, string> = {
  day: 'Diária',
  week: 'Semanal',
  fortnight: 'Quinzenal',
  month: 'Mensal',
  quarter: 'Trimestral',
  semester: 'Semestral',
  year: 'Anual',
};

/** Linha devolvida por price_index(). Valores numéricos chegam como número ou texto, conforme o PostgREST. */
export interface IndexRow {
  bucket: string;
  n_series: number | null;
  n_comparables: number | null;
  step: number | string | null;
  index_value: number | string | null;
  confidence: string;
}

export interface IndexPoint {
  bucket: string;
  index: number | null;
  /** variação do período em % (step − 1) */
  stepPct: number | null;
  /** média móvel do índice (só preenchida quando pedida) */
  ma: number | null;
  nComparables: number | null;
  nSeries: number | null;
  confidence: string;
}

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Média móvel simples de janela `window`, ignorando valores nulos; precisa de pelo menos `minValid` valores na janela. */
export function movingAverage(
  values: (number | null)[],
  window: number,
  minValid = 1
): (number | null)[] {
  return values.map((_, i) => {
    const slice = values
      .slice(Math.max(0, i - window + 1), i + 1)
      .filter((v): v is number => v !== null);
    if (slice.length < minValid) return null;
    return Math.round((slice.reduce((s, v) => s + v, 0) / slice.length) * 1000) / 1000;
  });
}

export function toPoints(rows: IndexRow[], maWindow = 0): IndexPoint[] {
  const idx = rows.map((r) => num(r.index_value));
  const ma =
    maWindow > 1 ? movingAverage(idx, maWindow, Math.min(maWindow, 3)) : idx.map(() => null);
  return rows.map((r, i) => {
    const step = num(r.step);
    return {
      bucket: String(r.bucket).slice(0, 10),
      index: idx[i],
      stepPct: step === null ? null : Math.round((step - 1) * 10000) / 100,
      ma: ma[i],
      nComparables: r.n_comparables,
      nSeries: r.n_series,
      confidence: r.confidence,
    };
  });
}

/** Último dia (YYYY-MM-DD) do período que começa em `bucket`, conforme a janela. */
export function periodEnd(bucket: string, g: Granularity): string {
  const [y, m, d] = bucket.slice(0, 10).split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const next = new Date(start);
  switch (g) {
    case 'day':
      next.setUTCDate(next.getUTCDate() + 1);
      break;
    case 'week':
      next.setUTCDate(next.getUTCDate() + 7);
      break;
    case 'fortnight':
      // quinzenas: dia 1 a 15 e dia 16 ao fim do mês
      if (d <= 15) next.setUTCDate(16);
      else {
        next.setUTCMonth(next.getUTCMonth() + 1);
        next.setUTCDate(1);
      }
      break;
    case 'month':
      next.setUTCMonth(next.getUTCMonth() + 1);
      break;
    case 'quarter':
      next.setUTCMonth(next.getUTCMonth() + 3);
      break;
    case 'semester':
      next.setUTCMonth(next.getUTCMonth() + 6);
      break;
    case 'year':
      next.setUTCFullYear(next.getUTCFullYear() + 1);
      break;
  }
  next.setUTCDate(next.getUTCDate() - 1);
  return next.toISOString().slice(0, 10);
}

/** O período ainda não terminou em `today` (YYYY-MM-DD): o índice dele usa dados parciais. */
export function isPeriodOpen(bucket: string, g: Granularity, today: string): boolean {
  return periodEnd(bucket, g) >= today;
}

/** Variação acumulada (%) entre o primeiro e o último ponto com índice. null se não houver dois pontos. */
export function accumulatedPct(points: IndexPoint[]): number | null {
  const valid = points.filter((p) => p.index !== null);
  if (valid.length < 2) return null;
  const first = valid[0].index as number;
  const last = valid[valid.length - 1].index as number;
  return Math.round((last / first - 1) * 10000) / 100;
}

/** Linha devolvida por price_series_pairs(). */
export interface PairRow {
  period_from: string;
  period_to: string;
  ln_ratio: number | string;
}

/** Converte as linhas de pares no índice de vendas repetidas, devolvendo também a lista de períodos (ordenada). */
export function repeatSalesFromRows(
  rows: PairRow[],
  options?: RepeatSalesOptions
): { periods: string[]; results: PeriodResult[] } {
  const periods = Array.from(
    new Set(
      rows.flatMap((r) => [String(r.period_from).slice(0, 10), String(r.period_to).slice(0, 10)])
    )
  ).sort();
  const at = new Map(periods.map((p, i) => [p, i]));
  const pairs: PricePair[] = [];
  for (const r of rows) {
    const lr = num(r.ln_ratio);
    const from = at.get(String(r.period_from).slice(0, 10));
    const to = at.get(String(r.period_to).slice(0, 10));
    if (lr === null || from === undefined || to === undefined) continue;
    pairs.push({ from, to, lr });
  }
  return { periods, results: repeatSalesIndex(periods.length, pairs, options) };
}

export const CONFIDENCE_LABEL: Record<string, string> = {
  base: 'Base (100)',
  alta: 'Alta',
  media: 'Média',
  insuficiente: 'Dados insuficientes',
};
