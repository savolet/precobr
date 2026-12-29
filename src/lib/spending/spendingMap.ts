// Mapa apurado dos gastos: agrega linhas de grão fino (mês × categoria × estabelecimento × local × fonte) em
// mensal, trimestral, semestral ou anual. Soma em centavos inteiros para não acumular erro de ponto flutuante.

export type Fonte = 'nota' | 'extrato' | 'manual';
export type Granularity = 'mensal' | 'trimestral' | 'semestral' | 'anual';
export type Dimension = 'categoria' | 'estabelecimento' | 'local';

export interface MapRow {
  fonte: Fonte;
  /** primeiro dia do mês, AAAA-MM-DD */
  mes: string;
  categoria: string;
  estabelecimento: string;
  municipio: string | null;
  uf: string | null;
  valor: number;
  n: number;
}

export const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: 'mensal', label: 'Mensal' },
  { id: 'trimestral', label: 'Trimestral' },
  { id: 'semestral', label: 'Semestral' },
  { id: 'anual', label: 'Anual' },
];

const NO_CATEGORY = new Set(['outros', 'sem categoria']);
export const isUncategorized = (c: string) => NO_CATEGORY.has(c.trim().toLowerCase());

/** Chave ordenável do período: 2026-03 / 2026-T1 / 2026-S2 / 2026. */
export function periodKey(mes: string, g: Granularity): string {
  const y = mes.slice(0, 4);
  const m = Number(mes.slice(5, 7));
  if (g === 'mensal') return `${y}-${String(m).padStart(2, '0')}`;
  if (g === 'trimestral') return `${y}-T${Math.ceil(m / 3)}`;
  if (g === 'semestral') return `${y}-S${m <= 6 ? 1 : 2}`;
  return y;
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function periodLabel(key: string): string {
  const mm = /^(\d{4})-(\d{2})$/.exec(key);
  if (mm) return `${MONTHS[Number(mm[2]) - 1]}/${mm[1].slice(2)}`;
  const t = /^(\d{4})-T(\d)$/.exec(key);
  if (t) return `${t[2]}º tri/${t[1].slice(2)}`;
  const s = /^(\d{4})-S(\d)$/.exec(key);
  if (s) return `${s[2]}º sem/${s[1].slice(2)}`;
  return key;
}

export function dimensionKey(r: MapRow, d: Dimension): string {
  if (d === 'categoria') return r.categoria || 'Sem categoria';
  if (d === 'estabelecimento') return r.estabelecimento || 'Sem nome';
  return r.uf
    ? `${r.municipio?.trim() || 'Município não informado'}/${r.uf}`
    : 'Sem local (Pix e dinheiro)';
}

const cents = (v: number) => Math.round(v * 100);

export interface PivotLine {
  key: string;
  byPeriod: Record<string, number>;
  total: number;
}
export interface Pivot {
  periods: string[];
  lines: PivotLine[];
  totalsByPeriod: Record<string, number>;
  grandTotal: number;
}

export function pivot(rows: MapRow[], g: Granularity, d: Dimension): Pivot {
  const periods = new Set<string>();
  const acc = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  let grand = 0;
  for (const r of rows) {
    const p = periodKey(r.mes, g);
    const k = dimensionKey(r, d);
    const c = cents(r.valor);
    periods.add(p);
    let line = acc.get(k);
    if (!line) acc.set(k, (line = new Map()));
    line.set(p, (line.get(p) ?? 0) + c);
    totals.set(p, (totals.get(p) ?? 0) + c);
    grand += c;
  }
  const lines: PivotLine[] = [...acc.entries()].map(([key, m]) => {
    let total = 0;
    const byPeriod: Record<string, number> = {};
    for (const [p, c] of m) {
      byPeriod[p] = c / 100;
      total += c;
    }
    return { key, byPeriod, total: total / 100 };
  });
  lines.sort((a, b) => b.total - a.total || a.key.localeCompare(b.key, 'pt-BR'));
  return {
    periods: [...periods].sort(),
    lines,
    totalsByPeriod: Object.fromEntries([...totals].map(([p, c]) => [p, c / 100])),
    grandTotal: grand / 100,
  };
}

export interface Quality {
  total: number;
  porFonte: Record<Fonte, number>;
  /** gasto sem categoria definida ("Outros" ou "Sem categoria") */
  semCategoria: number;
  /** de cada fonte, quanto está sem categoria */
  semCategoriaPorFonte: Record<Fonte, number>;
}

export function quality(rows: MapRow[]): Quality {
  const f: Record<Fonte, number> = { nota: 0, extrato: 0, manual: 0 };
  const u: Record<Fonte, number> = { nota: 0, extrato: 0, manual: 0 };
  for (const r of rows) {
    const c = cents(r.valor);
    f[r.fonte] += c;
    if (isUncategorized(r.categoria)) u[r.fonte] += c;
  }
  const div = (x: number) => x / 100;
  const all = f.nota + f.extrato + f.manual;
  return {
    total: div(all),
    porFonte: { nota: div(f.nota), extrato: div(f.extrato), manual: div(f.manual) },
    semCategoria: div(u.nota + u.extrato + u.manual),
    semCategoriaPorFonte: { nota: div(u.nota), extrato: div(u.extrato), manual: div(u.manual) },
  };
}
