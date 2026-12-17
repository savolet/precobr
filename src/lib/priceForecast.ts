/**
 * Previsão de preço de UM item em UMA rede (mesmo EAN, mesma rede) por reta de mínimos quadrados sobre a série DIÁRIA.
 * Regras (auditoria 16/12/2026): o eixo X é o dia real (não o índice da leitura); só usa dados depois da última mudança
 * brusca de preço (|variação| >= 20% entre dias seguidos), porque extrapolar um degrau de promoção por reta gera preço
 * absurdo; mínimo de 7 dias de preço; intervalo = intervalo de PREDIÇÃO de 95% (t de Student); nenhum número é inventado:
 * sem dados suficientes devolve o motivo, e a "confiança" é o R² real (sem piso de 50%).
 */
export interface DailyPoint {
  day: string; // YYYY-MM-DD
  price: number;
}

export const MIN_DAYS = 7;
export const JUMP_PCT = 0.2;
export const MAX_STALE_DAYS = 7; // última leitura mais velha que isso: o preço pode já ter mudado, não projeta

export type ForecastOutcome =
  | { ok: true; forecast: Forecast }
  | { ok: false; reason: string; days: number };

export interface Forecast {
  lastPrice: number;
  lastDay: string;
  predicted: number;
  lower: number;
  upper: number;
  pctChange: number;
  trend: 'up' | 'down' | 'stable';
  r2: number | null; // null = preço constante (R² indefinido)
  days: number;
  horizonDays: number;
  jumpDay: string | null; // dia da última mudança brusca usada como corte
  clampedAtZero: boolean;
}

// t de Student bicaudal 95% por graus de liberdade (1..30); acima de 30 usa 1,96
const T95 = [
  0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16,
  2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052,
  2.048, 2.045, 2.042,
];
export const tQuantile95 = (df: number) => (df >= 1 && df <= 30 ? T95[df] : 1.96);

const dayNumber = (d: string) =>
  Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;
const addDays = (d: string, n: number) =>
  new Date((dayNumber(d) + n) * 86_400_000).toISOString().slice(0, 10);

/** Último preço de cada dia (entrada pode ter várias leituras por dia, em qualquer ordem). */
export function toDaily(rows: { scanned_at: string; price: number }[]): DailyPoint[] {
  const last = new Map<string, { at: string; price: number }>();
  for (const r of rows) {
    if (!(r.price > 0) || !r.scanned_at) continue;
    const day = r.scanned_at.slice(0, 10);
    const cur = last.get(day);
    if (!cur || r.scanned_at > cur.at) last.set(day, { at: r.scanned_at, price: r.price });
  }
  return [...last.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, v]) => ({ day, price: v.price }));
}

export function forecastNextWeek(
  daily: DailyPoint[],
  horizonDays = 7,
  today: string = new Date().toISOString().slice(0, 10)
): ForecastOutcome {
  const pts = [...daily].sort((a, b) => a.day.localeCompare(b.day));
  if (pts.length > 0) {
    const staleDays = Math.round(dayNumber(today) - dayNumber(pts[pts.length - 1].day));
    if (staleDays > MAX_STALE_DAYS) {
      return {
        ok: false,
        days: pts.length,
        reason: `última leitura de preço em ${pts[pts.length - 1].day} (há ${staleDays} dias; máximo ${MAX_STALE_DAYS})`,
      };
    }
  }
  if (pts.length < MIN_DAYS) {
    return {
      ok: false,
      days: pts.length,
      reason: `histórico de ${pts.length} dia(s) com preço (mínimo ${MIN_DAYS})`,
    };
  }
  // corte na última mudança brusca
  let start = 0;
  let jumpDay: string | null = null;
  for (let i = 1; i < pts.length; i++) {
    if (Math.abs(pts[i].price / pts[i - 1].price - 1) >= JUMP_PCT) {
      start = i;
      jumpDay = pts[i].day;
    }
  }
  const use = pts.slice(start);
  if (use.length < MIN_DAYS) {
    return {
      ok: false,
      days: use.length,
      reason: `mudança brusca de preço em ${jumpDay}; só ${use.length} dia(s) depois dela (mínimo ${MIN_DAYS})`,
    };
  }
  const x0 = dayNumber(use[0].day);
  const xs = use.map((p) => dayNumber(p.day) - x0);
  const ys = use.map((p) => p.price);
  const n = ys.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  const ssRes = ys.reduce((a, y, i) => a + (y - (slope * xs[i] + intercept)) ** 2, 0);
  const ssTot = ys.reduce((a, y) => a + (y - my) ** 2, 0);
  const r2 = ssTot === 0 ? null : Math.max(0, 1 - ssRes / ssTot);
  const xTarget = xs[n - 1] + horizonDays;
  const raw = slope * xTarget + intercept;
  const s = Math.sqrt(ssRes / (n - 2));
  const margin = tQuantile95(n - 2) * s * Math.sqrt(1 + 1 / n + (xTarget - mx) ** 2 / (sxx || 1));
  const lastPrice = ys[n - 1];
  const predicted = Math.max(0.01, raw);
  const pctChange = ((predicted - lastPrice) / lastPrice) * 100;
  return {
    ok: true,
    forecast: {
      lastPrice,
      lastDay: use[n - 1].day,
      predicted,
      lower: Math.max(0.01, raw - margin),
      upper: raw + margin,
      pctChange,
      trend: Math.abs(pctChange) < 0.5 ? 'stable' : pctChange > 0 ? 'up' : 'down',
      r2,
      days: n,
      horizonDays,
      jumpDay,
      clampedAtZero: raw < 0.01,
    },
  };
}

export const forecastDay = (lastDay: string, horizonDays = 7) => addDays(lastDay, horizonDays);
