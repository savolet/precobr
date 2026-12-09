// Total da cesta básica por rede, igual ao site (computeBasketTotal em
// src/app/cesta-basica/components/cestaBasicaUtils.ts): soma o preço de cada item
// UMA vez. O preço de cesta_basica_chain_prices já é o da embalagem; a quantidade
// da cesta (600 g de café, 900 ml de óleo) NÃO multiplica — multiplicar dava R$ 20 mil+.
// Sem imports de Deno: também é testado pelo `npm test` (tests/basketSummary.test.ts).

export interface BasketItemRef {
  id: string;
  quantity?: number | null;
}

export interface BasketChainPrice {
  item_id: string;
  chain_id: string;
  price: number | string;
}

export interface BasketChainTotal {
  chainId: string;
  /** soma dos preços dos itens da cesta com preço nessa rede, em reais (2 casas) */
  total: number;
  /** quantos itens da cesta têm preço nessa rede */
  covered: number;
}

export function summarizeBasketByChain(
  items: BasketItemRef[],
  prices: BasketChainPrice[]
): BasketChainTotal[] {
  const inBasket = new Set(items.map((i) => i.id));
  const agg = new Map<string, { total: number; covered: number }>();
  for (const p of prices) {
    if (!inBasket.has(p.item_id)) continue;
    const a = agg.get(p.chain_id) ?? { total: 0, covered: 0 };
    a.total += Number(p.price);
    a.covered += 1;
    agg.set(p.chain_id, a);
  }
  return [...agg.entries()]
    .map(([chainId, a]) => ({
      chainId,
      total: Math.round(a.total * 100) / 100,
      covered: a.covered,
    }))
    .sort((x, y) => x.total - y.total);
}
