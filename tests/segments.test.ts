// Unit tests for the market-segment helpers (fictitious input only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSegments, segmentLabel, parseSegmentParam } from '../src/lib/segments.ts';

const all = [
  { id: 'outros', nome: 'Outros', ordem: 999, sensivel: false },
  { id: 'farmacia', nome: 'Farmácia', ordem: 20, sensivel: true },
  { id: 'supermercado', nome: 'Supermercado', ordem: 10, sensivel: false },
];

test('sortSegments ordena por ordem', () => {
  assert.deepEqual(
    sortSegments(all).map((s) => s.id),
    ['supermercado', 'farmacia', 'outros']
  );
});

test('sortSegments desempata por nome pt-BR e não muta a entrada', () => {
  const rows = [
    { id: 'b', nome: 'Ótica', ordem: 5, sensivel: false },
    { id: 'a', nome: 'Academia', ordem: 5, sensivel: false },
  ];
  assert.deepEqual(
    sortSegments(rows).map((s) => s.id),
    ['a', 'b']
  );
  assert.equal(rows[0].id, 'b');
});

test('segmentLabel', () => {
  assert.equal(segmentLabel('farmacia', all), 'Farmácia');
  assert.equal(segmentLabel('x', all), 'x');
});

test('parseSegmentParam', () => {
  assert.equal(parseSegmentParam('farmacia', ['supermercado', 'farmacia']), 'farmacia');
  assert.equal(parseSegmentParam('hack', ['farmacia']), 'farmacia');
  assert.equal(parseSegmentParam(null, []), 'supermercado');
  assert.equal(parseSegmentParam(null, ['farmacia', 'supermercado']), 'supermercado');
});
