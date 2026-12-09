import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBasketByChain } from '../supabase/functions/_shared/basketSummary.ts';

// Dados fictícios. O preço guardado em cesta_basica_chain_prices é o da embalagem
// (ex.: pacote de café), não o preço por grama — a quantidade da cesta (600 g) não multiplica.
const items = [
  { id: 'cafe', quantity: 600 },
  { id: 'leite', quantity: 7.5 },
];

test('soma o preço de cada item uma vez, sem multiplicar pela quantidade (igual ao site)', () => {
  const rows = summarizeBasketByChain(items, [
    { item_id: 'cafe', chain_id: 'rede-a', price: 34.98 },
    { item_id: 'leite', chain_id: 'rede-a', price: 5.59 },
  ]);
  assert.deepEqual(rows, [{ chainId: 'rede-a', total: 40.57, covered: 2 }]);
});

test('ordena da rede mais barata para a mais cara', () => {
  const rows = summarizeBasketByChain(items, [
    { item_id: 'cafe', chain_id: 'cara', price: 50 },
    { item_id: 'cafe', chain_id: 'barata', price: 20 },
  ]);
  assert.deepEqual(
    rows.map((r) => r.chainId),
    ['barata', 'cara']
  );
});

test('ignora preço de item que não está na cesta', () => {
  const rows = summarizeBasketByChain(items, [
    { item_id: 'cafe', chain_id: 'rede-a', price: 10 },
    { item_id: 'fora-da-cesta', chain_id: 'rede-a', price: 999 },
  ]);
  assert.deepEqual(rows, [{ chainId: 'rede-a', total: 10, covered: 1 }]);
});
