// Checagem de duplicidade (valor igual + nome semelhante, janela de 3 meses). SÓ dados fictícios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nameSimilarity,
  findDuplicates,
  windowRange,
  type PoolItem,
  type Candidate,
} from '../src/lib/spending/duplicates.ts';

const nota = (id: string, data: string, valor: number, nome: string): PoolItem => ({
  id,
  data,
  valor,
  nome,
  origem: 'nota',
});
const cand = (key: string, data: string, valor: number, nome: string): Candidate => ({
  key,
  data,
  valor,
  nome,
});

test('nameSimilarity: ignora ruído de extrato e do tipo societário', () => {
  assert.ok(nameSimilarity('PIX ENVIADO MERCADO EXEMPLO LTDA', 'Supermercado Exemplo') >= 0.9);
  assert.ok(nameSimilarity('PIX ENVIADO Padaria Estrela', 'PADARIA ESTRELA DO SUL LTDA') >= 0.5);
  assert.ok(nameSimilarity('PIX JOAO SILVA', 'Supermercado Exemplo') < 0.3);
  assert.equal(nameSimilarity('', 'Exemplo'), 0);
  assert.equal(nameSimilarity('PIX ENVIADO', 'PIX RECEBIDO'), 0); // só palavras vazias
});

test('valor igual + nome muito semelhante => provável, mesmo meses diferentes dentro da janela', () => {
  const m = findDuplicates(
    [cand('a', '2026-12-03', 45.9, 'PIX ENVIADO MERCADO EXEMPLO')],
    [nota('n1', '2026-11-28', 45.9, 'Supermercado Exemplo Ltda')]
  );
  const r = m.get('a')!;
  assert.equal(r.length, 1);
  assert.equal(r[0].level, 'provavel');
  assert.equal(r[0].dias, 5);
});

test('valor diferente por 1 centavo NÃO é duplicata', () => {
  const m = findDuplicates(
    [cand('a', '2026-12-03', 45.9, 'MERCADO EXEMPLO')],
    [nota('n1', '2026-12-03', 45.91, 'Mercado Exemplo')]
  );
  assert.equal(m.size, 0);
});

test('janela: mês anterior e posterior entram; dois meses de distância não', () => {
  const pool = [
    nota('ant', '2026-11-30', 20, 'Padaria Estrela'),
    nota('pos', '2027-01-02', 20, 'Padaria Estrela'),
    nota('longe', '2026-10-31', 20, 'Padaria Estrela'),
    nota('longe2', '2027-02-01', 20, 'Padaria Estrela'),
  ];
  const r = findDuplicates([cand('a', '2026-12-15', 20, 'PIX Padaria Estrela')], pool).get('a')!;
  assert.deepEqual(r.map((x) => x.item.id).sort(), ['ant', 'pos']);
});

test('nome diferente: só vira "possível" se a data for praticamente a mesma (até 3 dias)', () => {
  const pool = [
    nota('perto', '2026-12-04', 80, 'Casa de Carnes Alfa'),
    nota('longe', '2026-12-20', 80, 'Casa de Carnes Alfa'),
  ];
  const r = findDuplicates([cand('a', '2026-12-03', 80, 'PIX JOSE FICTICIO')], pool).get('a')!;
  assert.deepEqual(
    r.map((x) => [x.item.id, x.level]),
    [['perto', 'possivel']]
  );
});

test('ordena: provável antes de possível, depois o mais próximo no tempo', () => {
  const pool = [
    nota('pos', '2026-12-03', 50, 'Loja Zeta'),
    nota('prov-longe', '2026-11-20', 50, 'Mercado Exemplo'),
    nota('prov-perto', '2026-12-01', 50, 'Mercado Exemplo'),
  ];
  const r = findDuplicates([cand('a', '2026-12-03', 50, 'PIX MERCADO EXEMPLO')], pool).get('a')!;
  assert.deepEqual(
    r.map((x) => x.item.id),
    ['prov-perto', 'prov-longe', 'pos']
  );
});

test('sem valor igual no banco, nenhum indício', () => {
  assert.equal(
    findDuplicates([cand('a', '2026-12-03', 10, 'X Y')], [nota('n', '2026-12-03', 11, 'X Y')]).size,
    0
  );
});

test('windowRange: do 1º dia do mês anterior ao último dia do mês posterior', () => {
  assert.deepEqual(windowRange(['2026-12-15', '2026-12-03']), {
    from: '2026-11-01',
    to: '2027-01-31',
  });
  assert.deepEqual(windowRange(['2026-01-10', '2026-03-05']), {
    from: '2025-12-01',
    to: '2026-04-30',
  });
  assert.deepEqual(windowRange(['2026-02-10']), { from: '2026-01-01', to: '2026-03-31' });
  assert.equal(windowRange([]), null);
});
