/**
 * Which chains can be compared fairly in the basic basket, and on which items.
 *
 * Real prices cover only some items per chain (the dedicated collection reaches 12 of the 13 DIEESE items; banana is per dozen and
 * has no kg conversion; not every chain sells all of them). Summing "whatever each chain has" makes a chain with fewer items look cheaper, so totals are only comparable over
 * the items that EVERY compared chain has.
 *
 * Rules:
 *  - a chain needs at least `minItems` priced items to be compared;
 *  - chains of the same group with IDENTICAL prices (catalog duplicates such as regional Muffato sites) are merged into
 *    the one with most stores;
 *  - the common set must have at least `minCommon` items: while it is smaller, the chain with the fewest items is dropped
 *    (down to 3 chains);
 *  - at most `maxChains` chains, best covered first.
 */

export interface PriceRow {
  item_id: string;
  chain_id: string;
  price: number;
  in_stock: boolean;
}

export interface Comparison {
  chainIds: string[];
  commonItemIds: string[];
  /** chain merged away -> chain kept (identical price signature) */
  mergedInto: Record<string, string>;
}

export interface ComparisonOptions {
  minItems?: number;
  minCommon?: number;
  maxChains?: number;
}

export function buildComparison(
  rows: PriceRow[],
  stores: Record<string, number> = {},
  opts: ComparisonOptions = {}
): Comparison {
  const minItems = opts.minItems ?? 4;
  // 6 (era 3): com a coleta dedicada (12 itens/rede) redes de hortifruti/atacado sem os básicos derrubavam a base comum para 3 itens
  const minCommon = opts.minCommon ?? 6;
  const maxChains = opts.maxChains ?? 10;

  const byChain = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!r.in_stock || !(r.price > 0)) continue;
    if (!byChain.has(r.chain_id)) byChain.set(r.chain_id, new Map());
    byChain.get(r.chain_id)!.set(r.item_id, r.price);
  }

  let eligible = Array.from(byChain.entries()).filter(([, m]) => m.size >= minItems);

  // merge chains with identical price signatures, keeping the one with most stores
  const mergedInto: Record<string, string> = {};
  const bySignature = new Map<string, string>();
  const kept: typeof eligible = [];
  const signature = (m: Map<string, number>) =>
    Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join('|');
  const ordered = [...eligible].sort(
    ([a], [b]) => (stores[b] ?? 0) - (stores[a] ?? 0) || a.localeCompare(b)
  );
  for (const entry of ordered) {
    const sig = signature(entry[1]);
    const first = bySignature.get(sig);
    if (first) {
      mergedInto[entry[0]] = first;
    } else {
      bySignature.set(sig, entry[0]);
      kept.push(entry);
    }
  }
  eligible = kept;

  const common = (list: typeof eligible): string[] => {
    if (list.length === 0) return [];
    let ids = Array.from(list[0][1].keys());
    for (const [, m] of list.slice(1)) ids = ids.filter((id) => m.has(id));
    return ids.sort();
  };

  eligible.sort(([a, ma], [b, mb]) => mb.size - ma.size || a.localeCompare(b));
  eligible = eligible.slice(0, maxChains);

  let commonIds = common(eligible);
  while (commonIds.length < minCommon && eligible.length > 3) {
    eligible = eligible.slice(0, -1); // drop the chain with the fewest items (list is sorted by size desc)
    commonIds = common(eligible);
  }

  return { chainIds: eligible.map(([id]) => id), commonItemIds: commonIds, mergedInto };
}
