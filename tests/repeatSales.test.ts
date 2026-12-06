// Índice de vendas repetidas: dados FICTÍCIOS com resposta conhecida.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pairsFromSeries,
  repeatSalesIndex,
  type PricePair,
} from '../src/lib/inflation/repeatSales.ts';

const near = (a: number | null, b: number, tol = 0.01) => {
  assert.notEqual(a, null);
  assert.ok(Math.abs((a as number) - b) <= tol, `esperado ~${b}, veio ${a}`);
};
// n produtos que sobem exatamente `pct` entre dois períodos
const rise = (from: number, to: number, pct: number, n: number): PricePair[] =>
  Array.from({ length: n }, () => ({ from, to, lr: Math.log(1 + pct) }));
const opt = { minPairs: 3 };

test('vendas repetidas: +10% e +5% em sequência dão 100, 110 e 115,5', () => {
  const r = repeatSalesIndex(3, [...rise(0, 1, 0.1, 5), ...rise(1, 2, 0.05, 5)], opt);
  assert.equal(r[0].confidence, 'base');
  near(r[0].index, 100);
  near(r[1].index, 110);
  near(r[2].index, 115.5);
});

test('vendas repetidas: liga períodos que NENHUM produto liga diretamente (o que o encadeamento estrito perde)', () => {
  // índice verdadeiro: 100, 110, 121, 133,1 (10% ao período). Cada par abaixo pula períodos.
  const pairs: PricePair[] = [
    ...rise(0, 2, 0.21, 4), // 0 -> 2 (1,1^2)
    ...rise(2, 3, 0.1, 4), // 2 -> 3
    ...rise(0, 1, 0.1, 4), // 0 -> 1
    ...rise(1, 3, 0.21, 4), // 1 -> 3
  ];
  const r = repeatSalesIndex(4, pairs, opt);
  near(r[1].index, 110);
  near(r[2].index, 121);
  near(r[3].index, 133.1);
});

test('vendas repetidas: período sem nenhuma observação intermediária continua identificado (janeiro e outubro)', () => {
  // períodos 0 e 9 só se ligam por pares longos; os do meio ficam sem pares
  const r = repeatSalesIndex(10, rise(0, 9, 0.2, 12), { minPairs: 3 });
  near(r[9].index, 120);
  for (let p = 1; p <= 8; p++) {
    assert.equal(r[p].index, null);
    assert.equal(r[p].confidence, 'insuficiente');
    assert.equal(r[p].nPairs, 0);
  }
});

test('vendas repetidas: um par absurdo (3x) entre pares de +10% não distorce o índice (robusto)', () => {
  const pairs = [...rise(0, 1, 0.1, 12), { from: 0, to: 1, lr: Math.log(3) }];
  const r = repeatSalesIndex(2, pairs, { minPairs: 3 });
  near(r[1].index, 110, 0.5);
});

test('vendas repetidas: razão fora de 0,25x–4x é descartada antes do ajuste', () => {
  const pairs = [
    ...rise(0, 1, 0.1, 6),
    { from: 0, to: 1, lr: Math.log(5) },
    { from: 0, to: 1, lr: Math.log(0.1) },
  ];
  const r = repeatSalesIndex(2, pairs, opt);
  assert.equal(r[1].nPairs, 6);
  near(r[1].index, 110);
});

test('vendas repetidas: período com menos pares que o mínimo fica sem valor, e os outros seguem', () => {
  const pairs = [...rise(0, 1, 0.1, 8), ...rise(1, 2, 0.1, 2)];
  const r = repeatSalesIndex(3, pairs, { minPairs: 5 });
  near(r[1].index, 110);
  assert.equal(r[2].index, null);
  assert.equal(r[2].confidence, 'insuficiente');
});

test('vendas repetidas: períodos desconectados do componente principal não recebem número sem âncora', () => {
  // componente grande: 0-1-2; componente pequeno separado: 4-5
  const pairs = [...rise(0, 1, 0.1, 6), ...rise(1, 2, 0.1, 6), ...rise(4, 5, 0.5, 4)];
  const r = repeatSalesIndex(6, pairs, opt);
  near(r[2].index, 121);
  assert.equal(r[3].index, null);
  assert.equal(r[4].index, null);
  assert.equal(r[5].index, null);
});

test('vendas repetidas: confiança alta com muitos pares, média com poucos, base no primeiro período', () => {
  const r = repeatSalesIndex(3, [...rise(0, 1, 0.1, 40), ...rise(1, 2, 0.1, 5)], {
    minPairs: 3,
    highPairs: 30,
  });
  assert.equal(r[0].confidence, 'base');
  assert.equal(r[1].confidence, 'alta');
  assert.equal(r[2].confidence, 'media');
});

test('vendas repetidas: o erro-padrão cai quando há mais pares', () => {
  const noisy = (n: number): PricePair[] =>
    Array.from({ length: n }, (_, i) => ({
      from: 0,
      to: 1,
      lr: Math.log(1.1) + (i % 2 ? 0.02 : -0.02),
    }));
  const few = repeatSalesIndex(2, noisy(6), opt)[1];
  const many = repeatSalesIndex(2, noisy(60), opt)[1];
  assert.ok((many.se as number) < (few.se as number), `${many.se} deveria ser menor que ${few.se}`);
});

test('vendas repetidas: sem pares ou com pares inválidos não inventa índice', () => {
  assert.deepEqual(repeatSalesIndex(0, []), []);
  const none = repeatSalesIndex(3, []);
  assert.ok(none.every((x) => x.index === null && x.confidence === 'insuficiente'));
  const bad = repeatSalesIndex(3, [
    { from: 1, to: 1, lr: 0.1 },
    { from: 2, to: 1, lr: 0.1 },
    { from: 0, to: 9, lr: 0.1 },
    { from: 0, to: 1, lr: NaN },
  ]);
  assert.ok(bad.every((x) => x.index === null));
});

test('pairsFromSeries: pares consecutivos por série, sem contar duas vezes e ignorando período repetido', () => {
  const series = new Map([
    [
      'a',
      [
        { period: 0, price: 10 },
        { period: 2, price: 11 },
        { period: 2, price: 99 }, // mesmo período: ignorado como par
        { period: 5, price: 12.1 },
      ],
    ],
    ['b', [{ period: 1, price: 5 }]], // uma observação só: sem par
    [
      'c',
      [
        { period: 3, price: 0 },
        { period: 4, price: 4 },
      ],
    ], // preço 0 descartado
  ]);
  const pairs = pairsFromSeries(series);
  assert.equal(pairs.length, 2);
  assert.deepEqual(
    pairs.map((p) => [p.from, p.to]),
    [
      [0, 2],
      [2, 5],
    ]
  );
  near(Math.exp(pairs[0].lr), 1.1, 1e-9);
});
