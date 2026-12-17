// Testes da busca única (nomes fictícios).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesSearch, normalizeText, relevance, searchRank } from '../src/lib/searchText.ts';

const names = [
  'Achocolatado em Pó com Leite 400g',
  'Biscoito Recheado de Leite 120g',
  'Café Torrado 500g',
  'Leite Integral Italac 1L',
  'Leite Condensado Moça 395g',
  'Doce de Leite Viçosa 400g',
  'Arroz Branco 5kg',
  'Leite em Pó Ninho 400g',
  'Chocolate ao Leite Lacta 90g',
];
const rank = (q: string, limit?: number) => searchRank(names, q, (n) => [n], limit);

test('"leite" com limite pequeno mostra primeiro os nomes que COMEÇAM com leite (bug original)', () => {
  const top3 = rank('leite', 3);
  // os três começam com leite; entre eles, nome mais curto primeiro
  assert.deepEqual(top3, [
    'Leite em Pó Ninho 400g',
    'Leite Integral Italac 1L',
    'Leite Condensado Moça 395g',
  ]);
  // em ordem alfabética pura os 3 primeiros seriam Achocolatado, Biscoito e Chocolate/Doce: nenhum começa com leite
  const alpha = names
    .filter((n) => normalizeText(n).includes('leite'))
    .sort()
    .slice(0, 3);
  assert.ok(alpha.every((n) => !n.startsWith('Leite')));
});

test('ordem das palavras não importa', () => {
  assert.ok(rank('condensado leite').includes('Leite Condensado Moça 395g'));
  assert.equal(rank('condensado leite')[0], 'Leite Condensado Moça 395g');
});

test('acento e maiúscula não importam', () => {
  assert.equal(rank('CAFE')[0], 'Café Torrado 500g');
  assert.equal(rank('moça')[0], 'Leite Condensado Moça 395g');
  assert.equal(rank('moca')[0], 'Leite Condensado Moça 395g');
});

test('palavra que não existe não casa; busca vazia devolve tudo', () => {
  assert.deepEqual(rank('feijao'), []);
  assert.equal(rank('').length, names.length);
});

test('relevance: níveis 0 a 3 e null', () => {
  assert.equal(relevance('Leite Integral', 'leite'), 0);
  assert.equal(relevance('Doce de Leite', 'leite'), 1);
  assert.equal(relevance('Chocolate ao Leite Lacta', 'choc lei'), 2);
  assert.equal(relevance('Achocolatado', 'colat'), 3);
  assert.equal(relevance('Arroz', 'leite'), null);
});

test('campos extras (marca) entram na busca mas o nome domina a ordem', () => {
  const items = [
    { name: 'Leite Integral 1L', brand: 'Italac' },
    { name: 'Biscoito Italac', brand: 'Italac' },
    { name: 'Manteiga 200g', brand: 'Aviação' },
  ];
  const r = searchRank(items, 'italac', (i) => [i.name, i.brand]);
  assert.deepEqual(
    r.map((i) => i.name),
    ['Biscoito Italac', 'Leite Integral 1L']
  );
  assert.equal(searchRank(items, 'aviacao', (i) => [i.name, i.brand])[0].name, 'Manteiga 200g');
});

test('matchesSearch: todas as palavras, sem acento, qualquer ordem, em qualquer campo', () => {
  assert.equal(matchesSearch('leite moca', ['Leite Condensado Moça 395g', 'Nestlé']), true);
  assert.equal(matchesSearch('nestle leite', ['Leite Condensado Moça 395g', 'Nestlé']), true);
  assert.equal(matchesSearch('leite arroz', ['Leite Condensado Moça 395g', 'Nestlé']), false);
  assert.equal(matchesSearch('  ', ['qualquer']), true);
  assert.equal(matchesSearch('789', ['x', '7891000100103']), true);
});
