// Contas do Planejador de Orçamento (dados fictícios).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseSize,
  monthlyFactor,
  monthlyCost,
  chainMonthlyTotal,
  rankChains,
  itemSavings,
  budgetLeft,
  type BudgetItem,
  type BudgetPrice,
} from '../src/lib/budgetPlanner.ts';

const it = (id: string, name: string, unit: string, quantity: number): BudgetItem => ({
  id,
  name,
  category: 'x',
  unit,
  quantity,
});
const ITEMS = [
  it('a', 'Açúcar Cristal', 'kg', 3),
  it('c', 'Café em Pó Torrado', 'g', 600),
  it('o', 'Óleo de Soja', 'ml', 900),
  it('m', 'Manteiga com Sal', 'g', 750),
];
const P = (item_id: string, chain_id: string, price: number, in_stock = true): BudgetPrice => ({
  item_id,
  chain_id,
  price,
  in_stock,
});

test('tamanho-base e fator mensal: café 500 g, óleo 900 ml, manteiga 200 g, kg/L = 1', () => {
  assert.equal(baseSize(ITEMS[1]), 500);
  assert.equal(baseSize(ITEMS[2]), 900);
  assert.equal(baseSize(ITEMS[3]), 200);
  assert.equal(baseSize(ITEMS[0]), 1);
  assert.equal(monthlyFactor(ITEMS[1]), 1.2); // 600 g / 500 g
  assert.equal(monthlyFactor(ITEMS[2]), 1); // 900 ml / 900 ml
  assert.equal(monthlyFactor(ITEMS[3]), 3.75); // 750 g / 200 g
  assert.equal(monthlyFactor(ITEMS[0]), 3);
});

test('custo mensal do item = preço × fator (não é o preço unitário)', () => {
  assert.equal(monthlyCost(ITEMS[0], 4), 12); // 4 R$/kg × 3 kg
  assert.equal(monthlyCost(ITEMS[1], 30), 36); // 30 R$/500 g × 1,2
  assert.equal(monthlyCost(ITEMS[3], 10), 37.5);
});

test('total da rede só existe se ela tem TODOS os itens pedidos', () => {
  const prices = [P('a', 'X', 4), P('c', 'X', 30), P('a', 'Y', 5)];
  assert.equal(chainMonthlyTotal(ITEMS, prices, 'X', ['a', 'c']), 48);
  assert.equal(chainMonthlyTotal(ITEMS, prices, 'Y', ['a', 'c']), null); // Y não tem café
  assert.equal(chainMonthlyTotal(ITEMS, [P('a', 'X', 4, false)], 'X', ['a']), null); // sem estoque
  assert.equal(chainMonthlyTotal(ITEMS, [P('a', 'X', 0)], 'X', ['a']), null); // preço inválido
});

test('ranking: rede com menos itens não parece mais barata (fica de fora)', () => {
  const prices = [
    P('a', 'X', 4),
    P('c', 'X', 30),
    P('a', 'Y', 3),
    P('c', 'Y', 40),
    P('a', 'Z', 1), // Z só tem açúcar baratíssimo
  ];
  const r = rankChains(ITEMS, prices, ['X', 'Y', 'Z'], ['a', 'c']);
  assert.deepEqual(
    r.map((x) => x.chainId),
    ['X', 'Y']
  );
  assert.deepEqual(rankChains(ITEMS, prices, ['X'], []), []);
});

test('economia por item: só itens em 2+ redes; vs preço médio; ordenada', () => {
  const prices = [
    P('a', 'X', 4),
    P('a', 'Y', 6),
    P('a', 'Z', 5),
    P('c', 'X', 30),
    P('o', 'X', 8),
    P('o', 'Y', 10),
  ];
  const s = itemSavings(ITEMS, prices, ['X', 'Y', 'Z']);
  assert.deepEqual(
    s.map((x) => x.item.id),
    ['a', 'o'] // café só em 1 rede: fora
  );
  const a = s[0];
  assert.equal(a.bestChainId, 'X');
  assert.equal(a.chains, 3);
  assert.equal(a.monthlySavingVsMean, 3); // (5 - 4) × 3 kg
  assert.equal(a.monthlySpread, 6); // (6 - 4) × 3 kg
  assert.equal(s[1].monthlySavingVsMean, 1); // (9 - 8) × 1
});

test('economia ignora redes fora da comparação', () => {
  const prices = [P('a', 'X', 4), P('a', 'Y', 6), P('a', 'W', 1)];
  assert.equal(itemSavings(ITEMS, prices, ['X', 'Y'])[0].bestChainId, 'X');
});

test('folga do orçamento pode ser negativa', () => {
  assert.equal(budgetLeft(1000, 250.5), 749.5);
  assert.equal(budgetLeft(100, 130), -30);
});
