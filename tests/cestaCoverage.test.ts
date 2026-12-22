// Quadro de cobertura da cesta: toda rede habilitada aparece, com contagem real e motivo; nada é inventado.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCoverage,
  CHAIN_COVERAGE_NOTES,
  UNINVESTIGATED_NOTE,
  type CoverageChain,
} from '../src/lib/cestaCoverage.ts';

const items = [
  { id: 'cb-arroz', name: 'Arroz' },
  { id: 'cb-feijao', name: 'Feijão' },
  { id: 'cb-banana', name: 'Banana' },
];
const chain = (id: string, short: string): CoverageChain => ({
  id,
  name: short,
  short_name: short,
});

test('toda rede habilitada aparece, inclusive a sem nenhum preço', () => {
  const rows = buildCoverage(
    items,
    [{ item_id: 'cb-arroz', chain_id: 'a', in_stock: true }],
    [chain('a', 'A'), chain('b', 'B')]
  );
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.chain.id === 'b')!.covered, 0);
});

test('conta só itens em estoque e lista os que faltam pelo nome', () => {
  const rows = buildCoverage(
    items,
    [
      { item_id: 'cb-arroz', chain_id: 'a', in_stock: true },
      { item_id: 'cb-feijao', chain_id: 'a', in_stock: false },
    ],
    [chain('a', 'A')]
  );
  assert.equal(rows[0].covered, 1);
  assert.equal(rows[0].total, 3);
  assert.deepEqual(rows[0].missing, ['Feijão', 'Banana']);
});

test('ordena da mais completa para a menos completa', () => {
  const rows = buildCoverage(
    items,
    [
      { item_id: 'cb-arroz', chain_id: 'b', in_stock: true },
      { item_id: 'cb-feijao', chain_id: 'b', in_stock: true },
      { item_id: 'cb-arroz', chain_id: 'a', in_stock: true },
    ],
    [chain('a', 'A'), chain('b', 'B'), chain('c', 'C')]
  );
  assert.deepEqual(
    rows.map((r) => r.chain.id),
    ['b', 'a', 'c']
  );
});

test('sem preço: usa o motivo verificado da rede; sem motivo conhecido, diz que não foi investigado', () => {
  const rows = buildCoverage(
    items,
    [],
    [chain('chain-bretas-go', 'Bretas'), chain('chain-nova', 'Nova')]
  );
  assert.equal(
    rows.find((r) => r.chain.id === 'chain-bretas-go')!.note,
    CHAIN_COVERAGE_NOTES['chain-bretas-go']
  );
  assert.equal(rows.find((r) => r.chain.id === 'chain-nova')!.note, UNINVESTIGATED_NOTE);
});

test('rede que coleta normalmente não recebe nota', () => {
  const rows = buildCoverage(
    items,
    [{ item_id: 'cb-arroz', chain_id: 'a', in_stock: true }],
    [chain('a', 'A')]
  );
  assert.equal(rows[0].note, null);
});

test('sem itens não quebra', () => {
  assert.deepEqual(
    buildCoverage([], [], [chain('a', 'A')]).map((r) => [r.covered, r.total]),
    [[0, 0]]
  );
});
