import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCurrentPrice,
  parseAlertInput,
  summarizeWatchlistPrices,
  validateAlertThresholds,
  type RawChainPrice,
} from '../src/lib/watchlistPrices.ts';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const row = (
  product_id: string,
  chain: string,
  price: number,
  extra: Partial<RawChainPrice> = {}
): RawChainPrice => ({
  product_id,
  price,
  in_stock: true,
  scanned_at: '2026-12-16T10:00:00Z',
  chain_name: chain,
  ...extra,
});

test('isCurrentPrice descarta preço zero, sem estoque, velho ou sem data', () => {
  assert.equal(isCurrentPrice(row('a', 'X', 5), NOW), true);
  assert.equal(isCurrentPrice(row('a', 'X', 0), NOW), false);
  assert.equal(isCurrentPrice(row('a', 'X', 5, { in_stock: false }), NOW), false);
  assert.equal(
    isCurrentPrice(row('a', 'X', 5, { scanned_at: '2026-11-01T00:00:00Z' }), NOW),
    false
  );
  assert.equal(isCurrentPrice(row('a', 'X', 5, { scanned_at: null }), NOW), false);
});

test('min, max e média usam TODAS as redes (a lista exibida não é cortada aqui)', () => {
  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((c, i) => row('p', c, 10 + i));
  const s = summarizeWatchlistPrices(['p'], rows, { p: 1.5 }, NOW)['p'];
  assert.equal(s.chain_count, 7);
  assert.equal(s.min_price, 10);
  assert.equal(s.max_price, 16);
  assert.equal(s.avg_price, 13);
  assert.equal(s.chain_prices.length, 7);
  assert.equal(s.chain_prices[0].price, 10);
  assert.equal(s.weekly_change, 1.5);
});

test('produto sem preço válido fica sem média e sem variação semanal (nada inventado)', () => {
  const rows = [row('p', 'A', 5, { in_stock: false }), row('p', 'B', 0)];
  const s = summarizeWatchlistPrices(['p', 'q'], rows, { p: 8.6, q: 0 }, NOW);
  assert.equal(s['p'].avg_price, null);
  assert.equal(s['p'].weekly_change, null);
  assert.equal(s['p'].chain_count, 0);
  assert.equal(s['q'].avg_price, null);
});

test('validateAlertThresholds', () => {
  assert.equal(validateAlertThresholds(null, null), null);
  assert.equal(validateAlertThresholds(4.5, 8.9), null);
  assert.match(validateAlertThresholds(9, 4) ?? '', /mínimo/);
  assert.match(validateAlertThresholds(NaN, null) ?? '', /inválido/);
  assert.match(validateAlertThresholds(null, -1) ?? '', /inválido/);
  assert.match(validateAlertThresholds(0, null) ?? '', /inválido/);
});

test('parseAlertInput aceita vírgula e vazio', () => {
  assert.equal(parseAlertInput(''), null);
  assert.equal(parseAlertInput('  '), null);
  assert.equal(parseAlertInput('4,50'), 4.5);
  assert.ok(Number.isNaN(parseAlertInput('abc')));
});
