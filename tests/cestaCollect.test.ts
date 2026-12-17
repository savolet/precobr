// Coletor da cesta básica: regras de casamento, normalização e agregação (produtos fictícios no formato VTEX).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CESTA_RULES,
  extractReadings,
  aggregateChain,
  parsePackSize,
  normName,
  type VtexProduct,
} from '../supabase/functions/_shared/cestaCollect.ts';

const rule = (id: string) => CESTA_RULES.find((r) => r.item_id === id)!;
const prod = (name: string, price: number, unit = 'un', ean = '789'): VtexProduct => ({
  productName: name,
  items: [
    {
      itemId: name,
      ean: ean + name.length,
      measurementUnit: unit,
      sellers: [{ commertialOffer: { Price: price, AvailableQuantity: 10 } }],
    },
  ],
});

test('parsePackSize: kg, g, ml, l, litro, vírgula decimal', () => {
  assert.deepEqual(parsePackSize('Arroz Branco 5kg'), { value: 5, unit: 'kg' });
  assert.deepEqual(parsePackSize('Café 250g'), { value: 0.25, unit: 'kg' });
  assert.deepEqual(parsePackSize('Óleo de Soja 900ml'), { value: 0.9, unit: 'l' });
  assert.deepEqual(parsePackSize('Leite 1 Litro'), { value: 1, unit: 'l' });
  assert.deepEqual(parsePackSize('Farinha 1,5kg'), { value: 1.5, unit: 'kg' });
  assert.equal(parsePackSize('Arroz sem tamanho'), null);
});

test('pacote: preço normalizado para a base do item (kg, café 500 g, óleo 900 ml, manteiga 200 g)', () => {
  assert.equal(
    extractReadings(rule('cb-arroz'), [prod('Arroz Branco Tipo 1 5kg', 25)])[0].price,
    5
  );
  assert.equal(
    extractReadings(rule('cb-cafe'), [prod('Café Torrado Moído 250g', 10)])[0].price,
    20
  );
  assert.equal(extractReadings(rule('cb-oleo'), [prod('Óleo de Soja Liza 900ml', 7)])[0].price, 7);
  assert.equal(
    extractReadings(rule('cb-manteiga'), [prod('Manteiga com Sal Aviação 500g', 40)])[0].price,
    16
  );
  assert.equal(
    extractReadings(rule('cb-leite'), [prod('Leite UHT Integral Tirol 1 Litro', 4.8)])[0].price,
    4.8
  );
});

test('falsos positivos ficam de fora (limpador Mr Músculo, molho de tomate, batata chips, leite fermentado, arroz integral)', () => {
  assert.equal(
    extractReadings(rule('cb-carne'), [prod('Limpador Mr Musculo Cozinha 500ml', 12.99)]).length,
    0
  );
  assert.equal(
    extractReadings(rule('cb-tomate'), [prod('Tomate Pelado Capellini 400g', 6.48)]).length,
    0
  );
  assert.equal(
    extractReadings(rule('cb-batata'), [prod('Batata Pringles Original 35g', 9, 'un')]).length,
    0
  );
  assert.equal(
    extractReadings(rule('cb-leite'), [prod('Leite Fermentado Yakult 480g', 9)]).length,
    0
  );
  assert.equal(
    extractReadings(rule('cb-arroz'), [prod('Arroz Integral Tio João 1kg', 8)]).length,
    0
  );
});

test('peso variável só vale quando a loja vende POR KG', () => {
  assert.equal(
    extractReadings(rule('cb-tomate'), [prod('Tomate Italiano', 23.9, 'kg')])[0].price,
    23.9
  );
  assert.equal(extractReadings(rule('cb-tomate'), [prod('Tomate Italiano', 23.9, 'un')]).length, 0);
  assert.equal(
    extractReadings(rule('cb-pao'), [prod('Pão Francês Giassi Kg', 16.9, 'kg')])[0].price,
    16.9
  );
  assert.equal(
    extractReadings(rule('cb-carne'), [prod('Músculo Traseiro Bovino sem Osso', 46.8, 'kg')])[0]
      .price,
    46.8
  );
});

test('sem estoque, preço zero e preço fora da faixa plausível são descartados', () => {
  const semEstoque: VtexProduct = {
    productName: 'Arroz Branco 1kg',
    items: [
      { measurementUnit: 'un', sellers: [{ commertialOffer: { Price: 5, AvailableQuantity: 0 } }] },
    ],
  };
  assert.equal(extractReadings(rule('cb-arroz'), [semEstoque]).length, 0);
  assert.equal(extractReadings(rule('cb-arroz'), [prod('Arroz Branco 1kg', 0)]).length, 0);
  assert.equal(extractReadings(rule('cb-arroz'), [prod('Arroz Branco 1kg', 90)]).length, 0); // R$90/kg: erro de cadastro
});

test('agregação: MENOR preço do item por rede (não a mediana, que mede a mistura de marcas); mesmo código conta uma vez', () => {
  const rs = [
    ...extractReadings(rule('cb-cafe'), [
      prod('Café Torrado Moído Premium 500g', 60, 'un', '1'),
      prod('Café Torrado Moído Tradicional 500g', 22, 'un', '2'),
      prod('Café Torrado Moído Extra 500g', 28, 'un', '3'),
    ]),
    ...extractReadings(rule('cb-cafe'), [
      prod('Café Torrado Moído Tradicional 500g', 22, 'un', '2'),
    ]),
  ];
  const rows = aggregateChain('chain-x', rs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].price, 22);
  assert.equal(rows[0].n_products, 3);
});

test('normName tira acento e caixa', () => {
  assert.equal(normName('  Pão  FRANCÊS '), 'pao frances');
});
