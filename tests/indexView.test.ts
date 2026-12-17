// Funções puras da tela Inflação por Rede: dados FICTÍCIOS com resposta conhecida.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accumulatedPct,
  movingAverage,
  repeatSalesFromRows,
  toPoints,
  type IndexRow,
  type PairRow,
} from '../src/lib/inflation/indexView.ts';

const row = (
  bucket: string,
  index: number | string | null,
  step: number | string | null,
  conf = 'alta'
): IndexRow => ({
  bucket,
  n_series: 20,
  n_comparables: 15,
  step,
  index_value: index,
  confidence: conf,
});

test('movingAverage: janela, nulos ignorados e mínimo de valores válidos', () => {
  assert.deepEqual(movingAverage([10, 20, 30, 40], 2), [10, 15, 25, 35]);
  assert.deepEqual(movingAverage([10, null, 30], 3, 2), [null, null, 20]);
  assert.deepEqual(movingAverage([], 7), []);
});

test('toPoints: aceita número ou texto (PostgREST), calcula variação do período em % e preserva nulos', () => {
  const pts = toPoints([
    row('2026-01-01', '100.000', null, 'base'),
    row('2026-02-01', '101.5', '1.015'),
    row('2026-03-01', null, null, 'insuficiente'),
  ]);
  assert.equal(pts[0].index, 100);
  assert.equal(pts[0].stepPct, null);
  assert.equal(pts[1].index, 101.5);
  assert.equal(pts[1].stepPct, 1.5);
  assert.equal(pts[2].index, null);
  assert.equal(pts[2].confidence, 'insuficiente');
  assert.equal(pts[2].bucket, '2026-03-01');
});

test('toPoints: média móvel só quando pedida, e só com 3+ pontos válidos na janela (ou menos que a janela)', () => {
  const rows = ['01', '02', '03', '04', '05'].map((d, i) => row(`2026-12-${d}`, 100 + i, 1.01));
  assert.ok(toPoints(rows).every((p) => p.ma === null));
  const ma = toPoints(rows, 3);
  assert.equal(ma[0].ma, null); // 1 valor < mínimo 3
  assert.equal(ma[1].ma, null); // 2 valores < 3
  assert.equal(ma[2].ma, 101); // (100+101+102)/3
  assert.equal(ma[4].ma, 103); // (102+103+104)/3
});

test('accumulatedPct: último sobre primeiro ponto com índice; null com menos de dois pontos', () => {
  const pts = toPoints([
    row('a', 100, null, 'base'),
    row('b', null, null, 'insuficiente'),
    row('c', 104.5, 1.045),
  ]);
  assert.equal(accumulatedPct(pts), 4.5);
  assert.equal(accumulatedPct(toPoints([row('a', 100, null, 'base')])), null);
  assert.equal(accumulatedPct([]), null);
});

test('repeatSalesFromRows: mapeia períodos por data e recupera o índice (+10% por período)', () => {
  const lr = Math.log(1.1);
  const rows: PairRow[] = [];
  for (let i = 0; i < 6; i++)
    rows.push({ period_from: '2026-01-01', period_to: '2026-02-01', ln_ratio: String(lr) });
  for (let i = 0; i < 6; i++)
    rows.push({ period_from: '2026-02-01', period_to: '2026-03-01', ln_ratio: lr });
  const { periods, results } = repeatSalesFromRows(rows, { minPairs: 3 });
  assert.deepEqual(periods, ['2026-01-01', '2026-02-01', '2026-03-01']);
  assert.equal(results[0].index, 100);
  assert.ok(Math.abs((results[1].index as number) - 110) < 0.01);
  assert.ok(Math.abs((results[2].index as number) - 121) < 0.01);
});

test('repeatSalesFromRows: sem linhas devolve vazio; linhas com razão inválida são ignoradas', () => {
  assert.deepEqual(repeatSalesFromRows([]), { periods: [], results: [] });
  const r = repeatSalesFromRows([
    { period_from: '2026-01-01', period_to: '2026-02-01', ln_ratio: 'x' },
  ]);
  assert.ok(r.results.every((x) => x.index === null));
});

test('periodEnd e isPeriodOpen: fim de cada janela e período em andamento', async () => {
  const { periodEnd, isPeriodOpen } = await import('../src/lib/inflation/indexView.ts');
  assert.equal(periodEnd('2026-12-14', 'week'), '2026-12-20');
  assert.equal(periodEnd('2026-12-01', 'month'), '2026-12-31');
  assert.equal(periodEnd('2026-02-01', 'month'), '2026-02-28');
  assert.equal(periodEnd('2026-12-16', 'fortnight'), '2026-12-31');
  assert.equal(periodEnd('2026-12-01', 'fortnight'), '2026-12-15');
  assert.equal(periodEnd('2026-10-01', 'quarter'), '2026-12-31');
  assert.equal(periodEnd('2026-07-01', 'semester'), '2026-12-31');
  assert.equal(periodEnd('2026-01-01', 'year'), '2026-12-31');
  assert.equal(periodEnd('2026-12-17', 'day'), '2026-12-17');
  assert.equal(isPeriodOpen('2026-12-14', 'week', '2026-12-17'), true);
  assert.equal(isPeriodOpen('2026-12-07', 'week', '2026-12-17'), false);
  assert.equal(isPeriodOpen('2026-12-17', 'day', '2026-12-17'), true);
});
