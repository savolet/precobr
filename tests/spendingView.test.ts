// Funções puras da tela Meus Gastos: dados FICTÍCIOS com resposta conhecida.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categoryInflation,
  pivotMonthly,
  type CategoryRow,
  type MonthlyRow,
} from '../src/lib/inflation/spendingView.ts';

const m = (
  month: string,
  rede: string,
  gasto: number | string,
  n: number,
  dias = n
): MonthlyRow => ({
  month,
  rede,
  gasto,
  n_notas: n,
  dias_com_compra: dias,
});

test('pivotMonthly: totais por mês, por ano e ordem das redes por gasto', () => {
  const p = pivotMonthly([
    m('2026-01-01', 'Rede A', '100.50', 1),
    m('2026-01-01', 'Rede B', 300, 2),
    m('2026-02-01', 'Rede A', 50, 1),
    m('2026-02-01', 'Rede B', 49.5, 1),
  ]);
  assert.deepEqual(p.months, ['2026-01-01', '2026-02-01']);
  assert.deepEqual(p.redes, ['Rede B', 'Rede A']); // 349,5 contra 150,5
  assert.equal(p.totalByMonth['2026-01-01'], 400.5);
  assert.equal(p.comprasByMonth['2026-01-01'], 3);
  assert.equal(p.gasto['2026-02-01']['Rede A'], 50);
  assert.equal(p.totalYear, 500);
  assert.equal(p.comprasYear, 5);
});

test('pivotMonthly: sem linhas devolve estrutura vazia e zero', () => {
  const p = pivotMonthly([]);
  assert.deepEqual(p.months, []);
  assert.equal(p.totalYear, 0);
  assert.equal(p.comprasYear, 0);
});

const cats: CategoryRow[] = [
  { category: 'Hortifrúti', gasto: '1000', n_itens: 50, share: '40' },
  { category: 'Bebidas', gasto: 500, n_itens: 20, share: 20 },
];
const pair = (category: string, from: string, to: string, pct: number, n: number) =>
  Array.from({ length: n }, () => ({
    category,
    period_from: from,
    period_to: to,
    ln_ratio: Math.log(1 + pct),
  }));

test('categoryInflation: +10% em Hortifrúti dá 10% e R$ 90,91 a mais sobre R$ 1.000 (gasto × (1 − 100/110))', () => {
  const r = categoryInflation(cats, pair('Hortifrúti', '2026-01-01', '2026-02-01', 0.1, 6));
  const h = r.find((x) => x.category === 'Hortifrúti')!;
  assert.equal(h.pct, 10);
  assert.equal(h.extraReais, 90.91);
  assert.equal(h.confidence, 'media');
  assert.equal(h.gasto, 1000);
});

test('categoryInflation: categoria sem pares suficientes fica insuficiente, sem número', () => {
  const r = categoryInflation(cats, [
    ...pair('Hortifrúti', '2026-01-01', '2026-02-01', 0.1, 6),
    ...pair('Bebidas', '2026-01-01', '2026-02-01', 0.3, 2),
  ]);
  const b = r.find((x) => x.category === 'Bebidas')!;
  assert.equal(b.pct, null);
  assert.equal(b.extraReais, null);
  assert.equal(b.confidence, 'insuficiente');
  assert.equal(b.nPairs, 2);
});

test('categoryInflation: categoria sem nenhum par e lista vazia não quebram', () => {
  assert.equal(
    categoryInflation(cats, []).every((x) => x.pct === null),
    true
  );
  assert.deepEqual(categoryInflation([], []), []);
});

test('categoryInflation: usa o ÚLTIMO mês com índice (+10% depois +5% = 15,5%)', () => {
  const pairs = [
    ...pair('Hortifrúti', '2026-01-01', '2026-02-01', 0.1, 5),
    ...pair('Hortifrúti', '2026-02-01', '2026-03-01', 0.05, 5),
  ];
  const h = categoryInflation(cats, pairs).find((x) => x.category === 'Hortifrúti')!;
  assert.ok(Math.abs((h.pct as number) - 15.5) < 0.05, `veio ${h.pct}`);
});
