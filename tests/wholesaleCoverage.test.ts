import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareWholesale,
  isWholesaleName,
  summarizeByChain,
  type PriceRow,
} from '../src/lib/wholesaleCoverage.ts';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const row = (
  product_id: string,
  chain_id: string,
  price: number,
  extra: Partial<PriceRow> = {}
): PriceRow => ({
  product_id,
  chain_id,
  price,
  in_stock: true,
  scanned_at: '2026-12-16T12:00:00Z',
  ...extra,
});
const W = new Set(['w1']);

test('reconhece redes de atacado pelo nome e não confunde hipermercado/varejo', () => {
  for (const n of [
    'Atacadão',
    'Assaí Atacadista',
    'Tenda Atacado',
    'Fort Atacadista MS',
    'Macroatacado',
    "Sam's Club",
    'Makro',
  ])
    assert.ok(isWholesaleName(n), n);
  for (const n of ['Grupo Carrefour Brasil', 'Zaffari Supermercados', 'Giassi Supermercados'])
    assert.ok(!isWholesaleName(n), n);
});

test('compara com a média do MESMO produto no varejo; negativo = atacado mais barato', () => {
  const rows = [row('p', 'w1', 8), row('p', 'r1', 10), row('p', 'r2', 10), row('p', 'r3', 10)];
  const [c] = compareWholesale(rows, W, { now: NOW });
  assert.equal(c.retailMean, 10);
  assert.ok(Math.abs(c.diffPct - -20) < 1e-9);
  assert.equal(c.retailChains, 3);
});

test('exige 3 redes de varejo; produto diferente não entra na média', () => {
  const rows = [row('p', 'w1', 8), row('p', 'r1', 10), row('p', 'r2', 10), row('q', 'r3', 10)];
  assert.equal(compareWholesale(rows, W, { now: NOW }).length, 0);
});

test('ignora sem estoque, preço zero, leitura antiga e relação fora de 0,4-2,5', () => {
  const retail = [row('p', 'r1', 10), row('p', 'r2', 10), row('p', 'r3', 10)];
  assert.equal(
    compareWholesale([row('p', 'w1', 8, { in_stock: false }), ...retail], W, { now: NOW }).length,
    0
  );
  assert.equal(compareWholesale([row('p', 'w1', 0), ...retail], W, { now: NOW }).length, 0);
  assert.equal(
    compareWholesale([row('p', 'w1', 8, { scanned_at: '2026-11-01T00:00:00Z' }), ...retail], W, {
      now: NOW,
    }).length,
    0
  );
  assert.equal(compareWholesale([row('p', 'w1', 40), ...retail], W, { now: NOW }).length, 0);
});

test('resumo por rede: rede sem preços fica com null, nunca 0%', () => {
  const rows = [row('p', 'w1', 9), row('p', 'r1', 10), row('p', 'r2', 10), row('p', 'r3', 10)];
  const s = summarizeByChain(compareWholesale(rows, new Set(['w1', 'w2']), { now: NOW }), [
    'w1',
    'w2',
  ]);
  assert.equal(s[0].products, 1);
  assert.ok(Math.abs((s[0].meanDiffPct ?? 0) - -10) < 1e-9);
  assert.equal(s[1].meanDiffPct, null);
});
