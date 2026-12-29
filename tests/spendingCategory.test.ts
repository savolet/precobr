import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCategoryName, findExistingCategory } from '../src/lib/spendingCategory.ts';

test('cleanCategoryName: limpa espaços, capitaliza e respeita 2 a 60 caracteres', () => {
  assert.equal(cleanCategoryName('  comida   japonesa '), 'Comida japonesa');
  assert.equal(cleanCategoryName('a'), null);
  assert.equal(cleanCategoryName(''), null);
  assert.equal(cleanCategoryName('x'.repeat(61)), null);
  assert.equal(cleanCategoryName('x'.repeat(60))?.length, 60);
});

test('cleanCategoryName: "Outros" não pode ser escolha (é o que falta classificar)', () => {
  assert.equal(cleanCategoryName('outros'), null);
  assert.equal(cleanCategoryName('OUTROS'), null);
});

test('findExistingCategory: reaproveita a categoria existente sem diferenciar maiúscula nem acento', () => {
  const ex = ['Pães e padaria', 'Água', 'Café'];
  assert.equal(findExistingCategory('agua', ex), 'Água');
  assert.equal(findExistingCategory('CAFE', ex), 'Café');
  assert.equal(findExistingCategory('paes e padaria', ex), 'Pães e padaria');
  assert.equal(findExistingCategory('Congelados', ex), null);
});
