'use client';

import React, { useMemo, useState } from 'react';
import { ariaSort } from '@/lib/a11y';
import {
  useCestaBasicaData,
  computeBasketTotal,
  inflationPct,
  LoadingSkeleton,
  ErrorState,
} from './cestaBasicaUtils';
import { ChevronDown, ChevronUp, ArrowUpDown } from 'lucide-react';
import { buildFullProductName, buildPriceContext } from '@/lib/priceContext';

type SortKey = 'item' | 'category' | string;

export default function CestaBasicaTable() {
  const { items, comparableItems, chainPrices, chains, loading, error } = useCestaBasicaData();
  const [sortKey, setSortKey] = useState<SortKey>('item');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const activeChains = useMemo(
    () => chains.filter((c) => chainPrices.some((p) => p.chain_id === c.id)),
    [chains, chainPrices]
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set(items.map((i) => i.category)));
    return cats.sort();
  }, [items]);

  const chainTotals = useMemo(() => {
    return activeChains.map((chain) =>
      computeBasketTotal(comparableItems, chainPrices, chain.id, items.length)
    );
  }, [items, comparableItems, chainPrices, activeChains]);

  const sortedItems = useMemo(() => {
    const filtered =
      selectedCategory === 'all' ? items : items.filter((i) => i.category === selectedCategory);
    return [...filtered].sort((a, b) => {
      if (sortKey === 'item')
        return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      if (sortKey === 'category')
        return sortAsc
          ? a.category.localeCompare(b.category)
          : b.category.localeCompare(a.category);
      // sort by chain price
      // Item sem preço nessa rede vai sempre para o fim (antes contava como R$ 0 e subia ao topo).
      const pa = chainPrices.find((p) => p.item_id === a.id && p.chain_id === sortKey)?.price;
      const pb = chainPrices.find((p) => p.item_id === b.id && p.chain_id === sortKey)?.price;
      if (pa == null && pb == null) return 0;
      if (pa == null) return 1;
      if (pb == null) return -1;
      return sortAsc ? pa - pb : pb - pa;
    });
  }, [items, chainPrices, sortKey, sortAsc, selectedCategory]);

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <ArrowUpDown size={12} className="text-muted-foreground/50" />;
    return sortAsc ? (
      <ChevronUp size={12} className="text-primary" />
    ) : (
      <ChevronDown size={12} className="text-primary" />
    );
  }

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} />;
  if (!activeChains.length)
    return (
      <div className="card p-8 text-center text-muted-foreground text-sm">
        Nenhum dado de preço disponível. Execute uma varredura para popular a cesta básica.
      </div>
    );

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-border">
        <div>
          <h2 className="section-header">Preços por Item e Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {items.length} itens · valores nominais em R$
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Categoria:</span>
          <div className="flex gap-1.5 flex-wrap">
            <button
              aria-pressed={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                aria-pressed={selectedCategory === cat}
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th
                scope="col"
                aria-sort={ariaSort(sortKey === 'item', sortAsc)}
                className="text-left px-5 py-3 font-medium text-muted-foreground whitespace-nowrap"
              >
                <button
                  onClick={() => handleSort('item')}
                  className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                >
                  Item <SortIcon col="item" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={ariaSort(sortKey === 'category', sortAsc)}
                className="text-left px-3 py-3 font-medium text-muted-foreground whitespace-nowrap hidden md:table-cell"
              >
                <button
                  onClick={() => handleSort('category')}
                  className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                >
                  Categoria <SortIcon col="category" />
                </button>
              </th>
              {activeChains.map((chain) => (
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === chain.id, sortAsc)}
                  key={chain.id}
                  className="text-right px-3 py-3 font-medium whitespace-nowrap"
                >
                  <button
                    onClick={() => handleSort(chain.id)}
                    className="flex items-center gap-1.5 ml-auto hover:text-foreground transition-colors"
                    style={{ color: chain.color }}
                  >
                    {chain.short_name} <SortIcon col={chain.id} />
                  </button>
                </th>
              ))}
              <th
                scope="col"
                className="text-right px-5 py-3 font-medium text-muted-foreground whitespace-nowrap hidden lg:table-cell"
              >
                Variação Mensal
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedItems.map((item, idx) => {
              const rowPrices = activeChains.map((chain) =>
                chainPrices.find((p) => p.item_id === item.id && p.chain_id === chain.id)
              );
              const validPrices = rowPrices.filter(Boolean).map((p) => p!.price);
              const minPrice = validPrices.length ? Math.min(...validPrices) : null;
              const maxPrice = validPrices.length ? Math.max(...validPrices) : null;
              const fullName = buildFullProductName({ name: item.name });

              return (
                <tr
                  key={item.id}
                  className={`border-b border-border/50 table-row-hover ${idx % 2 === 0 ? '' : 'bg-muted/20'} hover:bg-muted/40`}
                >
                  <td className="px-5 py-3">
                    <div className="font-medium text-foreground" title={fullName}>
                      {fullName}
                    </div>
                    <div className="text-xs text-muted-foreground">{item.unit}</div>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground hidden md:table-cell">
                    <span className="px-2 py-0.5 bg-muted rounded-full">{item.category}</span>
                  </td>
                  {activeChains.map((chain, ci) => {
                    const cp = rowPrices[ci];
                    if (!cp || !cp.in_stock) {
                      return (
                        <td
                          key={chain.id}
                          className="px-3 py-3 text-right text-muted-foreground/40 text-xs"
                        >
                          —
                        </td>
                      );
                    }
                    const isCheapest =
                      minPrice !== null && cp.price === minPrice && validPrices.length > 1;
                    const isMostExpensive =
                      maxPrice !== null && cp.price === maxPrice && validPrices.length > 1;
                    // Build price context for this cell
                    const _ctx = buildPriceContext(null, 1);
                    return (
                      <td key={chain.id} className="px-3 py-3 text-right tabular-nums">
                        <span
                          className={`font-semibold ${
                            isCheapest
                              ? 'text-success'
                              : isMostExpensive
                                ? 'text-danger'
                                : 'text-foreground'
                          }`}
                          title={`${fullName} — ${chain.short_name}: R$ ${cp.price.toFixed(2)}`}
                        >
                          R$ {cp.price.toFixed(2)}
                        </span>
                      </td>
                    );
                  })}
                  {/* Monthly inflation for cheapest chain */}
                  <td className="px-5 py-3 text-right hidden lg:table-cell">
                    {(() => {
                      const cheapestCp = rowPrices.find((p) => p && p.price === minPrice);
                      if (!cheapestCp || !cheapestCp.price_prev_month)
                        return <span className="text-muted-foreground/40 text-xs">—</span>;
                      const pct = inflationPct(cheapestCp.price, cheapestCp.price_prev_month);
                      return (
                        <span
                          className={`text-xs font-semibold ${pct > 0 ? 'text-danger' : pct < 0 ? 'text-success' : 'text-muted-foreground'}`}
                        >
                          {pct > 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </span>
                      );
                    })()}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {/* Totals row */}
          <tfoot>
            <tr className="border-t-2 border-border bg-muted/40">
              <td className="px-5 py-3 font-bold text-foreground" colSpan={2}>
                Total ({comparableItems.length} itens em comum)
              </td>
              <td className="hidden md:table-cell" />
              {activeChains.map((chain, ci) => {
                const t = chainTotals[ci];
                return (
                  <td key={chain.id} className="px-3 py-3 text-right tabular-nums">
                    <div className="font-bold text-foreground">R$ {t.total.toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">
                      {chainPrices.filter((p) => p.chain_id === chain.id && p.in_stock).length} de{' '}
                      {items.length} itens
                    </div>
                  </td>
                );
              })}
              <td className="hidden lg:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
