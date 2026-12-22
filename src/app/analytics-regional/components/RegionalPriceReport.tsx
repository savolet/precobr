'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ariaSort } from '@/lib/a11y';
import { createClient } from '@/lib/supabase/client';
import { chainStatesIn, stateOrReachFilter } from '@/lib/chainStates';
import { fetchAllRows } from '@/lib/fetchAllRows';
import DataErrorState from '@/components/ui/DataErrorState';
import { FileText, ArrowUp, ArrowDown, Minus, ChevronDown, ChevronUp } from 'lucide-react';

interface RegionalPriceReportProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface ProductRow {
  productId: string;
  productName: string;
  category: string;
  stateData: Record<
    string,
    { avgPrice: number; minPrice: number; maxPrice: number; chainCount: number }
  >;
  overallAvg: number;
  spread: number;
}

const CATEGORY_COLORS: Record<string, string> = {
  'Grãos e Cereais': 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  Proteínas: 'bg-red-500/10 text-red-700 dark:text-red-400',
  Laticínios: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  'Óleos e Gorduras': 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-400',
  Hortifruti: 'bg-green-500/10 text-green-700 dark:text-green-400',
  Bebidas: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400',
  Limpeza: 'bg-purple-500/10 text-purple-700 dark:text-purple-400',
  Outros: 'bg-muted text-muted-foreground',
};

function categoryBadge(cat: string) {
  const cls = CATEGORY_COLORS[cat] ?? CATEGORY_COLORS['Outros'];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${cls}`}>
      {cat}
    </span>
  );
}

export default function RegionalPriceReport({
  selectedStates,
  refreshKey,
}: RegionalPriceReportProps) {
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortField, setSortField] = useState<'name' | 'avg' | 'spread'>('avg');
  const [sortAsc, setSortAsc] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [categories, setCategories] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (selectedStates.length === 0) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();

      // Get chains for selected states
      const { data: chains, error: chainsErr } = await supabase
        .from('supermarket_chains')
        .select('id, state, reach_states')
        .eq('enabled', true)
        .or(stateOrReachFilter(selectedStates));
      if (chainsErr) throw new Error(chainsErr.message);

      // rede de vários estados (Muffato PR+SP, Oba SP+DF+GO) entra em cada estado selecionado onde atua
      const chainStateMap: Record<string, string[]> = {};
      for (const c of chains ?? []) chainStateMap[c.id] = chainStatesIn(c, selectedStates);
      const chainIds = Object.keys(chainStateMap);

      if (chainIds.length === 0) {
        setRows([]);
        setLoading(false);
        return;
      }

      // Get chain_prices with product info (paged: PostgREST caps one response at 1000 rows)
      type PriceRow = {
        chain_id: string;
        price: number;
        product_id: string;
        products: { name: string; category: string } | null;
      };
      let prices: PriceRow[] = [];
      let pricesErr: Error | null = null;
      try {
        prices = await fetchAllRows<PriceRow>(
          (from, to) =>
            supabase
              .from('chain_prices')
              .select('chain_id, price, product_id, products(name, category)')
              .eq('in_stock', true)
              .in('chain_id', chainIds)
              .order('id')
              .range(from, to) as unknown as PromiseLike<{
              data: PriceRow[] | null;
              error: { message: string } | null;
            }>
        );
      } catch (e) {
        pricesErr = e as Error;
      }
      if (pricesErr) throw new Error(pricesErr.message);

      // Aggregate by product + state
      const productMap: Record<
        string,
        {
          name: string;
          category: string;
          byState: Record<string, number[]>;
        }
      > = {};

      for (const p of prices ?? []) {
        const prod = p.products as { name: string; category: string } | null;
        if (!prod) continue;
        const pStates = chainStateMap[p.chain_id];
        if (!pStates || pStates.length === 0) continue;
        if (!productMap[p.product_id]) {
          productMap[p.product_id] = {
            name: prod.name,
            category: prod.category ?? 'Outros',
            byState: {},
          };
        }
        for (const state of pStates) {
          if (!productMap[p.product_id].byState[state])
            productMap[p.product_id].byState[state] = [];
          productMap[p.product_id].byState[state].push(Number(p.price));
        }
      }

      const result: ProductRow[] = Object.entries(productMap).map(([id, data]) => {
        const stateData: ProductRow['stateData'] = {};
        const allPrices: number[] = [];
        for (const [state, priceArr] of Object.entries(data.byState)) {
          const avg = priceArr.reduce((a, b) => a + b, 0) / priceArr.length;
          stateData[state] = {
            avgPrice: avg,
            minPrice: Math.min(...priceArr),
            maxPrice: Math.max(...priceArr),
            chainCount: priceArr.length,
          };
          allPrices.push(...priceArr);
        }
        const overallAvg =
          allPrices.length > 0 ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : 0;
        const stateAvgs = Object.values(stateData).map((s) => s.avgPrice);
        const spread = stateAvgs.length > 1 ? Math.max(...stateAvgs) - Math.min(...stateAvgs) : 0;
        return {
          productId: id,
          productName: data.name,
          category: data.category,
          stateData,
          overallAvg,
          spread,
        };
      });

      const cats = Array.from(new Set(result.map((r) => r.category))).sort();
      setCategories(cats);
      setRows(result);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'Erro ao carregar relatório de preços');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedStates, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  function toggleSort(field: typeof sortField) {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  }

  const filtered =
    categoryFilter === 'all' ? rows : rows.filter((r) => r.category === categoryFilter);

  const sorted = [...filtered].sort((a, b) => {
    const mul = sortAsc ? 1 : -1;
    if (sortField === 'name') return mul * a.productName.localeCompare(b.productName);
    if (sortField === 'spread') return mul * (a.spread - b.spread);
    return mul * (a.overallAvg - b.overallAvg);
  });

  function SortIcon({ field }: { field: typeof sortField }) {
    if (sortField !== field)
      return (
        <span className="ml-1 opacity-30">
          <ChevronDown size={10} className="inline" />
        </span>
      );
    return sortAsc ? (
      <ChevronUp size={11} className="inline ml-1 text-primary" />
    ) : (
      <ChevronDown size={11} className="inline ml-1 text-primary" />
    );
  }

  // Compute min/max avg across all rows for heat coloring
  const allAvgs = sorted.map((r) => r.overallAvg).filter((v) => v > 0);
  const globalMin = allAvgs.length > 0 ? Math.min(...allAvgs) : 0;
  const globalMax = allAvgs.length > 0 ? Math.max(...allAvgs) : 0;

  function heatColor(val: number) {
    if (globalMax === globalMin || val === 0) return '';
    const ratio = (val - globalMin) / (globalMax - globalMin);
    if (ratio < 0.33) return 'text-success font-semibold';
    if (ratio > 0.66) return 'text-danger font-semibold';
    return 'text-warning font-semibold';
  }

  function SpreadBadge({ spread }: { spread: number }) {
    if (spread === 0)
      return (
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          <Minus size={10} />—
        </span>
      );
    const isHigh = spread > 2;
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${isHigh ? 'text-danger' : 'text-success'}`}
      >
        {isHigh ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
        R$ {spread.toFixed(2)}
      </span>
    );
  }

  return (
    <div className="card">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-primary/10">
            <FileText size={16} className="text-primary" />
          </div>
          <div>
            <h2 className="section-header">Relatório de Preços Regional</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {sorted.length} produto{sorted.length !== 1 ? 's' : ''} · {selectedStates.join(', ')}
            </p>
          </div>
        </div>
        {/* Category filter */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            aria-pressed={categoryFilter === 'all'}
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${categoryFilter === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
          >
            Todos
          </button>
          {categories.map((cat) => (
            <button
              aria-pressed={categoryFilter === cat}
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${categoryFilter === cat ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-5 flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      ) : error ? (
        <div className="p-5">
          <DataErrorState kind="unknown" message={error} onRetry={load} />
        </div>
      ) : sorted.length === 0 ? (
        <div className="p-5">
          <DataErrorState
            kind="empty"
            message="Nenhum produto encontrado para os estados selecionados."
            onRetry={load}
          />
        </div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'name', sortAsc)}
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Produto <SortIcon field="name" />
                  </button>
                </th>
                <th
                  scope="col"
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Categoria
                </th>
                {selectedStates.map((s) => (
                  <th
                    scope="col"
                    key={s}
                    className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                  >
                    <span className="font-mono">{s}</span>
                  </th>
                ))}
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'avg', sortAsc)}
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('avg')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Média Geral <SortIcon field="avg" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'spread', sortAsc)}
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('spread')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Spread <SortIcon field="spread" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr
                  key={row.productId}
                  className="table-row-hover border-b border-border last:border-0"
                >
                  <td className="px-5 py-3">
                    <p className="font-medium text-foreground leading-tight">{row.productName}</p>
                  </td>
                  <td className="px-5 py-3">{categoryBadge(row.category)}</td>
                  {selectedStates.map((s) => {
                    const sd = row.stateData[s];
                    return (
                      <td key={s} className="px-4 py-3 text-right">
                        {sd ? (
                          <div>
                            <p className={`text-sm tabular-nums ${heatColor(sd.avgPrice)}`}>
                              R$ {sd.avgPrice.toFixed(2)}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {sd.chainCount} reg.
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-5 py-3 text-right">
                    <span className={`text-sm tabular-nums font-bold ${heatColor(row.overallAvg)}`}>
                      {row.overallAvg > 0 ? `R$ ${row.overallAvg.toFixed(2)}` : '—'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <SpreadBadge spread={row.spread} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend */}
      {!loading && !error && sorted.length > 0 && (
        <div className="px-5 py-3 border-t border-border bg-muted/20 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-success inline-block" /> Preço mais baixo
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-warning inline-block" /> Preço médio
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-danger inline-block" /> Preço mais alto
          </span>
          <span className="ml-auto">Spread = diferença entre estados</span>
        </div>
      )}
    </div>
  );
}
