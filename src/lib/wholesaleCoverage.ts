/**
 * Cobertura e comparação de atacado (tela /cobertura-atacado).
 *
 * Método: para cada produto vendido por uma rede de atacado, compara o preço dela com a MÉDIA do MESMO produto nas redes
 * de varejo (não atacado). Nunca mistura produtos diferentes. Só entram preços em estoque, recentes, de produtos presentes
 * em pelo menos `minRetailChains` redes de varejo; relação fora de 0,4-2,5 é descartada (erro de cadastro/embalagem).
 * O preço de atacado aqui é o preço de prateleira do mesmo item (não o de fardo/caixa).
 */

const WHOLESALE_RX = /atacad|assa[ií]|makro|tenda|spani|sam'?s club|rold[ãa]o|atakarejo/i;

export const isWholesaleName = (name: string): boolean => WHOLESALE_RX.test(name);

export interface PriceRow {
  product_id: string;
  chain_id: string;
  price: number;
  in_stock: boolean;
  scanned_at: string;
}

export interface WholesaleComparison {
  product_id: string;
  chain_id: string;
  wholesalePrice: number;
  retailMean: number;
  retailChains: number;
  /** negativo = atacado mais barato que a média do varejo */
  diffPct: number;
}

export interface CompareOptions {
  now?: number;
  maxAgeDays?: number;
  minRetailChains?: number;
}

export function compareWholesale(
  rows: PriceRow[],
  wholesaleIds: Set<string>,
  opts: CompareOptions = {}
): WholesaleComparison[] {
  const now = opts.now ?? Date.now();
  const cutoff = now - (opts.maxAgeDays ?? 14) * 86_400_000;
  const minRetail = opts.minRetailChains ?? 3;

  const retail = new Map<string, number[]>();
  const wholesale: PriceRow[] = [];
  for (const r of rows) {
    if (!r.in_stock || !(r.price > 0) || new Date(r.scanned_at).getTime() < cutoff) continue;
    if (wholesaleIds.has(r.chain_id)) wholesale.push(r);
    else
      (retail.get(r.product_id) ?? retail.set(r.product_id, []).get(r.product_id)!).push(r.price);
  }

  const out: WholesaleComparison[] = [];
  for (const w of wholesale) {
    const prices = retail.get(w.product_id);
    if (!prices || prices.length < minRetail) continue;
    const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
    const ratio = w.price / mean;
    if (ratio < 0.4 || ratio > 2.5) continue;
    out.push({
      product_id: w.product_id,
      chain_id: w.chain_id,
      wholesalePrice: w.price,
      retailMean: mean,
      retailChains: prices.length,
      diffPct: (ratio - 1) * 100,
    });
  }
  return out;
}

export interface ChainSummary {
  chain_id: string;
  products: number;
  /** média da diferença % (negativo = mais barato que o varejo); null sem produtos comparáveis */
  meanDiffPct: number | null;
}

export function summarizeByChain(
  cmp: WholesaleComparison[],
  wholesaleIds: string[]
): ChainSummary[] {
  return wholesaleIds.map((id) => {
    const mine = cmp.filter((c) => c.chain_id === id);
    return {
      chain_id: id,
      products: mine.length,
      meanDiffPct: mine.length ? mine.reduce((a, c) => a + c.diffPct, 0) / mine.length : null,
    };
  });
}
