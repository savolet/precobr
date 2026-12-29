// Agregação do mapa apurado. SÓ dados fictícios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  periodKey,
  periodLabel,
  pivot,
  quality,
  type MapRow,
} from '../src/lib/spending/spendingMap.ts';

const row = (o: Partial<MapRow>): MapRow => ({
  fonte: 'nota',
  mes: '2026-01-01',
  categoria: 'Frutas',
  estabelecimento: 'Mercado A',
  municipio: 'Cidade X',
  uf: 'SP',
  valor: 10,
  n: 1,
  ...o,
});

test('periodKey: limites de trimestre e semestre', () => {
  assert.equal(periodKey('2026-03-01', 'trimestral'), '2026-T1');
  assert.equal(periodKey('2026-04-01', 'trimestral'), '2026-T2');
  assert.equal(periodKey('2026-06-01', 'semestral'), '2026-S1');
  assert.equal(periodKey('2026-07-01', 'semestral'), '2026-S2');
  assert.equal(periodKey('2026-12-01', 'anual'), '2026');
  assert.equal(periodKey('2026-02-01', 'mensal'), '2026-02');
  assert.equal(periodLabel('2026-T3'), '3º tri/26');
});

test('pivot: o total anual é igual à soma dos meses (sem perder nem duplicar centavos)', () => {
  const rows = [
    row({ mes: '2026-01-01', valor: 0.1 }),
    row({ mes: '2026-02-01', valor: 0.2 }),
    row({ mes: '2026-03-01', valor: 0.3 }),
  ];
  const m = pivot(rows, 'mensal', 'categoria');
  const a = pivot(rows, 'anual', 'categoria');
  assert.equal(m.grandTotal, 0.6);
  assert.equal(a.grandTotal, 0.6);
  assert.equal(pivot(rows, 'trimestral', 'categoria').lines[0].byPeriod['2026-T1'], 0.6);
});

test('pivot: ordena por maior gasto e agrupa por dimensão', () => {
  const rows = [
    row({ categoria: 'Frutas', valor: 5 }),
    row({ categoria: 'Carnes', valor: 50 }),
    row({ categoria: 'Frutas', valor: 7, mes: '2026-05-01' }),
  ];
  const p = pivot(rows, 'mensal', 'categoria');
  assert.deepEqual(
    p.lines.map((l) => [l.key, l.total]),
    [
      ['Carnes', 50],
      ['Frutas', 12],
    ]
  );
  assert.deepEqual(p.periods, ['2026-01', '2026-05']);
});

test('local: nota tem município/UF; Pix e dinheiro caem em "Sem local"', () => {
  const rows = [row({ valor: 10 }), row({ fonte: 'extrato', municipio: null, uf: null, valor: 4 })];
  const p = pivot(rows, 'anual', 'local');
  assert.deepEqual(
    p.lines.map((l) => l.key),
    ['Cidade X/SP', 'Sem local (Pix e dinheiro)']
  );
});

test('quality: separa por fonte e conta "Outros" e "Sem categoria" como sem categoria', () => {
  const q = quality([
    row({ valor: 100 }),
    row({ categoria: 'Outros', valor: 20 }),
    row({ fonte: 'extrato', categoria: 'Sem categoria', valor: 30 }),
    row({ fonte: 'manual', categoria: 'Serviços diversos', valor: 50 }),
  ]);
  assert.equal(q.total, 200);
  assert.deepEqual(q.porFonte, { nota: 120, extrato: 30, manual: 50 });
  assert.equal(q.semCategoria, 50);
  assert.equal(q.semCategoriaPorFonte.extrato, 30);
});
