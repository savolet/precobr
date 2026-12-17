// Unit tests for the basket comparison rules (fictitious chains and prices only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildComparison, type PriceRow } from '../src/lib/cestaComparison.ts';

const rows = (chain: string, prices: Record<string, number>): PriceRow[] =>
  Object.entries(prices).map(([item_id, price]) => ({
    item_id,
    chain_id: chain,
    price,
    in_stock: true,
  }));

const FULL = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };

test('chains with too few items are not compared', () => {
  const data = [
    ...rows('c1', FULL),
    ...rows('c2', { ...FULL, a: 2 }),
    ...rows('weak', { a: 1, b: 1 }),
  ];
  const r = buildComparison(data);
  assert.deepEqual(r.chainIds.sort(), ['c1', 'c2']);
});

test('totals are only comparable over items EVERY chain has', () => {
  const data = [
    ...rows('c1', { a: 1, b: 2, c: 3, d: 4, e: 5 }),
    ...rows('c2', { a: 2, b: 3, c: 4, d: 5 }),
    ...rows('c3', { a: 3, b: 4, c: 5, d: 6, f: 7 }),
  ];
  const r = buildComparison(data);
  assert.deepEqual(r.commonItemIds, ['a', 'b', 'c', 'd']);
  assert.equal(r.chainIds.length, 3);
});

test('regional duplicates with identical prices are merged into the chain with most stores', () => {
  const data = [
    ...rows('muffato', FULL),
    ...rows('muffato-mt', FULL),
    ...rows('muffato-pe', FULL),
    ...rows('other', { ...FULL, a: 9 }),
  ];
  const r = buildComparison(data, { muffato: 5, 'muffato-mt': 40, 'muffato-pe': 2, other: 10 });
  assert.deepEqual(r.chainIds.sort(), ['muffato-mt', 'other']);
  assert.equal(r.mergedInto['muffato'], 'muffato-mt');
  assert.equal(r.mergedInto['muffato-pe'], 'muffato-mt');
});

test('too small a common set drops the chain with the fewest items (down to 3 chains)', () => {
  const data = [
    ...rows('c1', { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 }),
    ...rows('c2', { a: 2, b: 2, c: 2, d: 2, e: 2 }),
    ...rows('c3', { a: 3, b: 3, c: 3, d: 3 }),
    ...rows('c4', { a: 4, x: 4, y: 4, z: 4 }), // shares only 'a' with everyone
  ];
  const r = buildComparison(data);
  assert.ok(!r.chainIds.includes('c4'));
  assert.ok(r.commonItemIds.length >= 3);
});

test('out-of-stock and non-positive prices are ignored', () => {
  const data: PriceRow[] = [
    ...rows('c1', FULL),
    { item_id: 'a', chain_id: 'c2', price: 5, in_stock: false },
    { item_id: 'b', chain_id: 'c2', price: 0, in_stock: true },
  ];
  assert.deepEqual(buildComparison(data).chainIds, ['c1']);
});

test('empty input is safe', () => {
  assert.deepEqual(buildComparison([]), { chainIds: [], commonItemIds: [], mergedInto: {} });
});

test('cobertura real de 17/12: 10 redes com 7-12 itens => fica com 6 redes e 8 itens comuns (antes: 3 itens)', () => {
  const sets: Record<string, string[]> = {
    giassi: [
      'acucar',
      'arroz',
      'batata',
      'cafe',
      'carne',
      'farinha',
      'feijao',
      'leite',
      'manteiga',
      'oleo',
      'pao',
      'tomate',
    ],
    gbarbosa: [
      'acucar',
      'arroz',
      'batata',
      'cafe',
      'carne',
      'farinha',
      'feijao',
      'manteiga',
      'oleo',
      'pao',
      'tomate',
    ],
    prezunic: [
      'acucar',
      'arroz',
      'batata',
      'cafe',
      'carne',
      'farinha',
      'feijao',
      'manteiga',
      'oleo',
      'pao',
      'tomate',
    ],
    supernosso: [
      'acucar',
      'arroz',
      'batata',
      'cafe',
      'farinha',
      'feijao',
      'leite',
      'manteiga',
      'oleo',
      'pao',
      'tomate',
    ],
    zaffari: [
      'acucar',
      'arroz',
      'batata',
      'cafe',
      'carne',
      'farinha',
      'leite',
      'manteiga',
      'oleo',
      'pao',
      'tomate',
    ],
    savegnago: [
      'acucar',
      'arroz',
      'cafe',
      'carne',
      'farinha',
      'feijao',
      'leite',
      'manteiga',
      'oleo',
      'tomate',
    ],
    atacadao: ['acucar', 'batata', 'carne', 'farinha', 'feijao', 'manteiga', 'pao', 'tomate'],
    bistek: ['acucar', 'arroz', 'cafe', 'farinha', 'feijao', 'leite', 'manteiga', 'oleo'],
    muffato: ['acucar', 'arroz', 'cafe', 'farinha', 'feijao', 'manteiga', 'oleo', 'tomate'],
    oba: ['acucar', 'cafe', 'farinha', 'feijao', 'leite', 'manteiga', 'oleo'],
  };
  const data = Object.entries(sets).flatMap(([c, items]) =>
    rows(c, Object.fromEntries(items.map((i) => [i, 5])))
  );
  const r = buildComparison(data);
  assert.ok(r.commonItemIds.length >= 6, `base comum ${r.commonItemIds.length}`);
  assert.ok(!r.chainIds.includes('oba'));
  assert.ok(r.chainIds.length >= 5);
});
