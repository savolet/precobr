// Unit tests for the duplicate scoring rules (fictitious products only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreGroup, scorePair, nameSimilarity } from '../src/lib/duplicateScore.ts';

const p = (name: string, brand: string | null, ean: string | null, unit: string | null) => ({
  name,
  brand,
  ean,
  unit,
});

test('different brands with the same name are NOT duplicates (the real-world bug)', () => {
  const a = p('Açúcar Cristal 1kg', 'Marca A', '7890000000001', '1kg');
  const b = p('Açúcar Cristal 1kg', 'Marca B', '7890000000002', '1kg');
  assert.equal(scorePair(a, b), null);
});

test('different sizes are NOT duplicates', () => {
  const a = p('Arroz Branco 1kg', 'Marca A', null, '1kg');
  const b = p('Arroz Branco 5kg', 'Marca A', null, '5kg');
  assert.equal(scorePair(a, b), null);
});

test('same EAN is certain, even with slightly different names', () => {
  const a = p('Feijão Preto 1kg', 'Marca A', '7890000000010', '1kg');
  const b = p('Feijao Preto Tipo 1 1kg', 'Marca A', '7890000000010', '1kg');
  const s = scorePair(a, b);
  assert.ok(s);
  assert.equal(s.confidence, 98);
  assert.ok(s.reasons.includes('EAN idêntico'));
});

test('same brand + same name + different EANs stays below the 85 "high" level', () => {
  const a = p('Macarrão Espaguete 500g', 'Marca A', '7890000000020', '500g');
  const b = p('Macarrão Espaguete 500g', 'Marca A', '7890000000021', '500g');
  const s = scorePair(a, b);
  assert.ok(s);
  assert.equal(s.confidence, 82);
  assert.ok(s.reasons.includes('EANs diferentes (conferir)'));
});

test('same brand + same name without EANs is high but capped below certain', () => {
  const a = p('Leite Integral 1L', 'Marca A', null, '1L');
  const b = p('Leite Integral 1L', 'marca a', null, '1 L');
  const s = scorePair(a, b);
  assert.ok(s);
  assert.equal(s.confidence, 92);
});

test('missing brand on one side: weak evidence only (max 70)', () => {
  const a = p('Óleo de Soja 900ml', null, null, '900ml');
  const b = p('Óleo de Soja 900ml', 'Marca A', null, '900ml');
  const s = scorePair(a, b);
  assert.ok(s);
  assert.ok(s.confidence <= 70);
});

test('low name similarity is not a candidate', () => {
  assert.equal(
    scorePair(
      p('Café Torrado 500g', 'Marca A', null, '500g'),
      p('Sabão em Pó 1kg', 'Marca A', null, '1kg')
    ),
    null
  );
});

test('group confidence is the WEAKEST pair', () => {
  const primary = p('Farinha de Trigo 1kg', 'Marca A', '7890000000030', '1kg');
  const strong = p('Farinha de Trigo 1kg', 'Marca A', '7890000000030', '1kg'); // same EAN -> 98
  const weak = p('Farinha de Trigo 1kg', 'Marca A', '7890000000031', '1kg'); // EAN conflict -> 82
  assert.equal(scoreGroup(primary, [strong, weak]).confidence, 82);
});

test('nameSimilarity ignores accents and case', () => {
  assert.equal(nameSimilarity('Açúcar Cristal 1kg', 'ACUCAR CRISTAL 1KG'), 100);
});
