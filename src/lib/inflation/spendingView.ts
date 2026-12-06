/**
 * Funções PURAS da tela "Meus Gastos": pivô mensal por rede e inflação por categoria (índice de vendas repetidas sobre os pares de
 * preço das notas do próprio usuário). Sem acesso a banco ou rede.
 */
import { repeatSalesFromRows, type PairRow } from './indexView.ts';

export interface MonthlyRow {
  month: string;
  rede: string;
  gasto: number | string;
  n_notas: number;
  dias_com_compra: number;
}

export interface CategoryRow {
  category: string;
  gasto: number | string;
  n_itens: number;
  share: number | string;
}

export interface MonthPivot {
  months: string[];
  redes: string[];
  /** gasto[mes][rede] */
  gasto: Record<string, Record<string, number>>;
  /** compras (notas) [mes][rede] */
  compras: Record<string, Record<string, number>>;
  totalByMonth: Record<string, number>;
  comprasByMonth: Record<string, number>;
  totalYear: number;
  comprasYear: number;
}

const num = (v: number | string): number => Number(v);

export function pivotMonthly(rows: MonthlyRow[]): MonthPivot {
  const months = Array.from(new Set(rows.map((r) => String(r.month).slice(0, 10)))).sort();
  const totalByRede = new Map<string, number>();
  for (const r of rows) totalByRede.set(r.rede, (totalByRede.get(r.rede) ?? 0) + num(r.gasto));
  // redes por gasto decrescente (as de maior peso primeiro)
  const redes = Array.from(totalByRede.keys()).sort(
    (a, b) => (totalByRede.get(b) ?? 0) - (totalByRede.get(a) ?? 0) || a.localeCompare(b)
  );
  const gasto: MonthPivot['gasto'] = {};
  const compras: MonthPivot['compras'] = {};
  const totalByMonth: Record<string, number> = {};
  const comprasByMonth: Record<string, number> = {};
  for (const m of months) {
    gasto[m] = {};
    compras[m] = {};
    totalByMonth[m] = 0;
    comprasByMonth[m] = 0;
  }
  for (const r of rows) {
    const m = String(r.month).slice(0, 10);
    gasto[m][r.rede] = Math.round(((gasto[m][r.rede] ?? 0) + num(r.gasto)) * 100) / 100;
    compras[m][r.rede] = (compras[m][r.rede] ?? 0) + r.n_notas;
    totalByMonth[m] = Math.round((totalByMonth[m] + num(r.gasto)) * 100) / 100;
    comprasByMonth[m] += r.n_notas;
  }
  const totalYear = Math.round(months.reduce((s, m) => s + totalByMonth[m], 0) * 100) / 100;
  const comprasYear = months.reduce((s, m) => s + comprasByMonth[m], 0);
  return { months, redes, gasto, compras, totalByMonth, comprasByMonth, totalYear, comprasYear };
}

export interface CategoryInflation {
  category: string;
  gasto: number;
  share: number;
  nItens: number;
  /** variação do ano em %, null quando não há pares suficientes */
  pct: number | null;
  /** quanto a inflação acrescentou ao gasto da categoria, em R$ (estimativa) */
  extraReais: number | null;
  nPairs: number;
  confidence: 'media' | 'alta' | 'insuficiente';
}

/**
 * Inflação por categoria: índice de vendas repetidas por categoria (primeiro ao último mês com índice) sobre os pares do próprio usuário.
 * Categoria com menos de `minPairs` pares no último período fica "insuficiente" (nunca um número solto). O efeito em R$ é
 * gasto × (1 − 100/índice final): quanto a mais foi pago, no ano, por causa da variação de preço dos mesmos produtos.
 */
export function categoryInflation(
  categories: CategoryRow[],
  pairs: { category: string; period_from: string; period_to: string; ln_ratio: number | string }[],
  minPairs = 3
): CategoryInflation[] {
  const byCat = new Map<string, PairRow[]>();
  for (const p of pairs) {
    const arr = byCat.get(p.category) ?? [];
    arr.push({ period_from: p.period_from, period_to: p.period_to, ln_ratio: p.ln_ratio });
    byCat.set(p.category, arr);
  }
  return categories.map((c) => {
    const gasto = num(c.gasto);
    const rows = byCat.get(c.category) ?? [];
    const { results } = repeatSalesFromRows(rows, { minPairs });
    const withIndex = results.filter((r) => r.index !== null && r.confidence !== 'base');
    const last = withIndex[withIndex.length - 1];
    const base: CategoryInflation = {
      category: c.category,
      gasto,
      share: num(c.share),
      nItens: c.n_itens,
      pct: null,
      extraReais: null,
      nPairs: rows.length,
      confidence: 'insuficiente',
    };
    if (!last || last.index === null) return base;
    const idx = last.index;
    return {
      ...base,
      pct: Math.round((idx / 100 - 1) * 10000) / 100,
      extraReais: Math.round(gasto * (1 - 100 / idx) * 100) / 100,
      confidence: last.confidence === 'alta' ? 'alta' : 'media',
    };
  });
}
