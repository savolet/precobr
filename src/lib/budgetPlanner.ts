/**
 * Planejador de Orçamento: contas puras (testadas em tests/budgetPlanner.test.ts).
 *
 * Fatos do banco (cesta_basica_chain_prices, ver migração 20261204140000):
 *  - o preço de cada item vem normalizado: kg e L por unidade; café por 500 g, óleo por 900 ml, manteiga por 200 g;
 *  - `quantity` do item é a quantidade MENSAL da cesta DIEESE, na unidade do item (6 kg, 7,5 L, 600 g, 900 ml, 750 g...);
 *  - 12 dos 13 itens têm preço coletado (banana é por dúzia, sem conversão); cada rede cobre um subconjunto.
 * Por isso: custo mensal do item = preço × quantidade ÷ tamanho-base do preço, e redes só se comparam nos itens que
 * TODAS as redes comparadas têm (src/lib/cestaComparison.ts). Somar "o que cada rede tem" faria a rede com menos itens
 * parecer a mais barata; somar preço unitário sem quantidade não é custo mensal e não pode ser confrontado com orçamento.
 */
export interface BudgetItem {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  quantity: number;
}

export interface BudgetPrice {
  item_id: string;
  chain_id: string;
  price: number;
  in_stock: boolean;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tamanho-base do preço, na unidade do item (1 = o preço já é por kg / L / dz). */
export function baseSize(item: Pick<BudgetItem, 'name' | 'unit'>): number {
  const u = norm(item.unit);
  const n = norm(item.name);
  if (u === 'g') return /manteiga/.test(n) ? 200 : 500; // café 500 g, manteiga 200 g
  if (u === 'ml') return 900; // óleo 900 ml
  return 1;
}

/** Quantas "unidades de preço" a família consome por mês. */
export function monthlyFactor(item: BudgetItem): number {
  const q = Number(item.quantity);
  return q > 0 ? q / baseSize(item) : 0;
}

export const monthlyCost = (item: BudgetItem, price: number): number =>
  Math.round(price * monthlyFactor(item) * 100) / 100;

/** Custo mensal de uma rede sobre os itens indicados; null se faltar preço de algum deles. */
export function chainMonthlyTotal(
  items: BudgetItem[],
  prices: BudgetPrice[],
  chainId: string,
  itemIds: string[]
): number | null {
  let total = 0;
  for (const id of itemIds) {
    const item = items.find((i) => i.id === id);
    const p = prices.find((x) => x.item_id === id && x.chain_id === chainId && x.in_stock);
    if (!item || !p || !(p.price > 0)) return null;
    total += monthlyCost(item, p.price);
  }
  return Math.round(total * 100) / 100;
}

export interface ChainTotal {
  chainId: string;
  total: number;
}

/** Ranking (mais barata primeiro) sobre os itens comuns; redes sem algum item ficam de fora. */
export function rankChains(
  items: BudgetItem[],
  prices: BudgetPrice[],
  chainIds: string[],
  itemIds: string[]
): ChainTotal[] {
  if (itemIds.length === 0) return [];
  const out: ChainTotal[] = [];
  for (const chainId of chainIds) {
    const total = chainMonthlyTotal(items, prices, chainId, itemIds);
    if (total !== null) out.push({ chainId, total });
  }
  return out.sort((a, b) => a.total - b.total || a.chainId.localeCompare(b.chainId));
}

export interface ItemSaving {
  item: BudgetItem;
  bestChainId: string;
  bestPrice: number;
  worstPrice: number;
  meanPrice: number;
  chains: number;
  /** custo mensal na melhor rede */
  monthlyBest: number;
  /** economia mensal ao comprar na melhor rede em vez de numa rede de preço médio (mesmo item, mesma base) */
  monthlySavingVsMean: number;
  /** diferença mensal entre a rede mais cara e a mais barata para este item */
  monthlySpread: number;
}

/** Por item: melhor rede entre as comparadas. Só entram itens com preço em 2 ou mais redes. */
export function itemSavings(
  items: BudgetItem[],
  prices: BudgetPrice[],
  chainIds: string[]
): ItemSaving[] {
  const allowed = new Set(chainIds);
  const out: ItemSaving[] = [];
  for (const item of items) {
    const rows = prices
      .filter((p) => p.item_id === item.id && p.in_stock && p.price > 0 && allowed.has(p.chain_id))
      .sort((a, b) => a.price - b.price || a.chain_id.localeCompare(b.chain_id));
    if (rows.length < 2) continue;
    const f = monthlyFactor(item);
    const mean = rows.reduce((s, r) => s + r.price, 0) / rows.length;
    const best = rows[0];
    const worst = rows[rows.length - 1];
    out.push({
      item,
      bestChainId: best.chain_id,
      bestPrice: best.price,
      worstPrice: worst.price,
      meanPrice: mean,
      chains: rows.length,
      monthlyBest: Math.round(best.price * f * 100) / 100,
      monthlySavingVsMean: Math.round((mean - best.price) * f * 100) / 100,
      monthlySpread: Math.round((worst.price - best.price) * f * 100) / 100,
    });
  }
  return out.sort((a, b) => b.monthlySavingVsMean - a.monthlySavingVsMean);
}

/** Folga do orçamento depois de pagar os itens medidos (pode ser negativa). */
export const budgetLeft = (budget: number, total: number): number =>
  Math.round((budget - total) * 100) / 100;
