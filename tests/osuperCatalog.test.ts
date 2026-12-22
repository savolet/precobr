// Adaptador do catálogo osuper (Comper/Fort) -> formato VTEX das regras da cesta. Hits no formato real da API (sense.osuper.com.br).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CESTA_RULES,
  extractReadings,
  aggregateChain,
} from '../supabase/functions/_shared/cestaCollect.ts';
import {
  OSUPER_STORES,
  osuperSearchUrl,
  osuperToVtex,
  type OsuperHit,
} from '../supabase/functions/_shared/osuperCatalog.ts';

const rule = (id: string) => CESTA_RULES.find((r) => r.item_id === id)!;
let seq = 0;
const hit = (name: string, price: number, over: Partial<OsuperHit> = {}): OsuperHit => ({
  id: name,
  iid: String(++seq), // código único por produto (o agregador conta o mesmo código uma vez só)
  name,
  saleUnit: 'UN',
  pricing: { price, promotionalPrice: price },
  quantity: { inStock: 12 },
  ...over,
});

test('osuperSearchUrl: rede, loja e termo codificado', () => {
  assert.equal(
    osuperSearchUrl(335, 1584, 'arroz branco', 0, 12),
    'https://sense.osuper.com.br/335/1584/v2/search?search=arroz%20branco&size=12&from=0&sortField=_score&sortOrder=desc'
  );
});

test('pacote: preço normalizado pela regra da cesta (arroz 5 kg a 22,90 -> 4,58/kg)', () => {
  const r = extractReadings(
    rule('cb-arroz'),
    osuperToVtex([hit('Arroz Branco Dallas Tipo 1 Polido 5kg', 22.9)])
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].price, 4.58);
});

test('promoção: usa o preço promocional quando existe; senão o preço normal', () => {
  const promo = hit('Arroz Branco Tipo 1 1kg', 8, { pricing: { price: 8, promotionalPrice: 6.5 } });
  const semPromo = hit('Arroz Branco Tipo 1 1kg', 8, {
    pricing: { price: 8, promotionalPrice: 0 },
  });
  assert.equal(extractReadings(rule('cb-arroz'), osuperToVtex([promo]))[0].price, 6.5);
  assert.equal(extractReadings(rule('cb-arroz'), osuperToVtex([semPromo]))[0].price, 8);
});

test('sem estoque ou sem preço: descartado (nunca vira preço zero)', () => {
  const semEstoque = hit('Arroz Branco Tipo 1 1kg', 6, { quantity: { inStock: 0 } });
  const semPreco = hit('Arroz Branco Tipo 1 1kg', 0);
  assert.equal(extractReadings(rule('cb-arroz'), osuperToVtex([semEstoque, semPreco])).length, 0);
});

test('peso variável (tomate): só vale quando vendido por KG (saleUnit KG); por unidade/bandeja é descartado', () => {
  assert.equal(
    extractReadings(rule('cb-tomate'), osuperToVtex([hit('Tomate', 7.9, { saleUnit: 'KG' })]))
      .length,
    1
  );
  assert.equal(
    extractReadings(rule('cb-tomate'), osuperToVtex([hit('Tomate', 7.9, { saleUnit: 'UN' })]))
      .length,
    0
  );
});

test('falsos positivos continuam de fora (molho de tomate, arroz integral)', () => {
  const molho = osuperToVtex([hit('Molho de Tomate Pomarola 340g', 3, { saleUnit: 'UN' })]);
  assert.equal(extractReadings(rule('cb-tomate'), molho).length, 0);
  assert.equal(
    extractReadings(rule('cb-arroz'), osuperToVtex([hit('Arroz Integral Tipo 1 1kg', 7)])).length,
    0
  );
});

test('agregação: menor preço do item na rede', () => {
  const prods = osuperToVtex([
    hit('Arroz Branco Marca A 5kg', 30),
    hit('Arroz Branco Marca B 1kg', 4.5),
  ]);
  const rows = aggregateChain('chain-comper-ms', extractReadings(rule('cb-arroz'), prods));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].price, 4.5);
  assert.equal(rows[0].n_products, 2);
});

test('hits inválidos não quebram', () => {
  assert.deepEqual(osuperToVtex([{} as OsuperHit, { name: 'X' } as OsuperHit]).length, 1);
});

test('lojas: uma loja por estado; GO, Fort PR e Fort MS (sem loja virtual no estado) ficam de fora', () => {
  assert.deepEqual(Object.keys(OSUPER_STORES).sort(), [
    'chain-comper-df',
    'chain-comper-ms',
    'chain-comper-mt',
    'chain-comper-sc',
    'chain-fort-rs',
    'chain-fort-sc',
    'chain-fort-sp',
  ]);
});

test('lojas: o estado do id bate com a loja (conferido pelo endereço em 22/12/2026) e não há loja repetida por rede', () => {
  // 'chain-comper-mt' -> MT; cidade/UF de cada loja vem do searchActiveStores do próprio site
  const verificadas: Record<string, string> = {
    '335/1584': 'MS',
    '335/1590': 'MT',
    '335/1587': 'DF',
    '335/1613': 'SC',
    '334/1638': 'SC',
    '334/1694': 'RS',
    '334/1637': 'SP',
  };
  const vistas = new Set<string>();
  for (const [id, cfg] of Object.entries(OSUPER_STORES)) {
    const key = `${cfg.company}/${cfg.store}`;
    assert.equal(
      verificadas[key],
      id.split('-').pop()?.toUpperCase(),
      `${id} aponta para loja de outro estado`
    );
    assert.ok(!vistas.has(key), `loja repetida: ${key}`);
    vistas.add(key);
  }
});

test('leite integral: aceita marca/UHT entre "leite" e "integral" e continua barrando os falsos positivos', () => {
  const aceitos = [
    'Leite Itambé Integral 1 Litro',
    'Leite Aurora Uht Integral 1 Litro',
    'Leite UHT Integral Leitíssimo Garrafa 1l',
  ];
  for (const n of aceitos)
    assert.equal(extractReadings(rule('cb-leite'), osuperToVtex([hit(n, 5.5)])).length, 1, n);
  const barrados = [
    'Leite Condensado Integral Moça 395g',
    'Leite em Pó Integral Ninho 400g',
    'Leite Desnatado Itambé 1 Litro',
    'Leite Zero Lactose Integral Piracanjuba 1 Litro',
    'Leite de Cabra Integral 1 Litro',
    'Leite Fermentado Integral 1 Litro',
  ];
  for (const n of barrados)
    assert.equal(extractReadings(rule('cb-leite'), osuperToVtex([hit(n, 5.5)])).length, 0, n);
});
