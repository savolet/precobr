'use client';

import type { ChainPriceJoinRow } from '../types';
import { ariaSort } from '@/lib/a11y';
import React, { useEffect, useState } from 'react';
import { csvCell } from '@/lib/csv';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { createClient } from '@/lib/supabase/client';
import { Loader2, TrendingUp, TrendingDown, Minus, Download } from 'lucide-react';

interface Props {
  selectedCategory: string;
  selectedChain: string;
  timeRange: '30d' | '60d' | '90d';
  refreshKey: number;
}

interface ElasticityRow {
  productName: string;
  category: string;
  chainName: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  priceChange: number;
  availability: number;
  elasticityScore: number;
}

const DAYS: Record<string, number> = { '30d': 30, '60d': 60, '90d': 90 };
const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function ElasticityBadge({ score }: { score: number }) {
  if (score >= 15)
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger">
        Alta
      </span>
    );
  if (score >= 5)
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-warning/10 text-warning">
        Média
      </span>
    );
  return (
    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success">
      Baixa
    </span>
  );
}

export default function ElasticityTable({
  selectedCategory,
  selectedChain,
  timeRange,
  refreshKey,
}: Props) {
  const supabase = createClient();
  const [rows, setRows] = useState<ElasticityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<keyof ElasticityRow>('elasticityScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    async function load() {
      setLoading(true);
      const days = DAYS[timeRange];
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      // Paginated (PostgREST caps one response at ~1000 rows; the old .limit(4000) silently truncated).
      let rawData: ChainPriceJoinRow[] = [];
      try {
        rawData = await fetchAllRows<ChainPriceJoinRow>((from, to) => {
          let q = supabase
            .from('chain_prices')
            .select(
              'price, scanned_at, product_id, chain_id, products(name, category), supermarket_chains(name)'
            )
            .gte('scanned_at', since)
            .order('scanned_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to);
          if (selectedChain !== 'all') q = q.eq('chain_id', selectedChain);
          return q;
        }, 20_000);
      } catch (err) {
        console.error('[ElasticityTable] failed to load prices:', err);
      }
      const filtered = (rawData ?? []).filter((r) => {
        if (selectedCategory === 'all') return true;
        const prod = Array.isArray(r.products) ? r.products[0] : r.products;
        return prod?.category === selectedCategory;
      });

      const groups = new Map<
        string,
        {
          prices: number[];
          productName: string;
          category: string;
          chainName: string;
          scanCount: number;
        }
      >();

      for (const row of filtered) {
        const prod = Array.isArray(row.products) ? row.products[0] : row.products;
        const chain = Array.isArray(row.supermarket_chains)
          ? row.supermarket_chains[0]
          : row.supermarket_chains;
        const key = `${row.product_id}||${row.chain_id}`;
        if (!groups.has(key)) {
          groups.set(key, {
            prices: [],
            productName: prod?.name ?? 'Produto',
            category: prod?.category ?? '—',
            chainName: chain?.name ?? 'Rede',
            scanCount: 0,
          });
        }
        const g = groups.get(key)!;
        g.prices.push(row.price);
        g.scanCount++;
      }

      const result: ElasticityRow[] = [];
      const expectedScans = Math.max(1, Math.floor(days / 7));

      for (const [, g] of groups) {
        if (g.prices.length < 2) continue;
        const minPrice = Math.min(...g.prices);
        const maxPrice = Math.max(...g.prices);
        const avgPrice = g.prices.reduce((a, b) => a + b, 0) / g.prices.length;
        const first = g.prices[0];
        const last = g.prices[g.prices.length - 1];
        const priceChange = first === 0 ? 0 : ((last - first) / first) * 100;
        const availability = Math.min(100, (g.scanCount / expectedScans) * 100);
        const spread = minPrice === 0 ? 0 : ((maxPrice - minPrice) / minPrice) * 100;
        // Elasticity score: spread weighted by availability
        const elasticityScore = spread * (availability / 100);

        result.push({
          productName: g.productName,
          category: g.category,
          chainName: g.chainName,
          minPrice,
          maxPrice,
          avgPrice,
          priceChange,
          availability,
          elasticityScore,
        });
      }

      setRows(result);
      setLoading(false);
    }
    load();
  }, [selectedCategory, selectedChain, timeRange, refreshKey, supabase]);

  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey] as number | string;
    const bv = b[sortKey] as number | string;
    if (typeof av === 'number' && typeof bv === 'number') {
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    return sortDir === 'asc'
      ? String(av).localeCompare(String(bv))
      : String(bv).localeCompare(String(av));
  });

  const handleSort = (key: keyof ElasticityRow) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const exportCSV = () => {
    const BOM = '\uFEFF';
    const header =
      'Produto,Categoria,Rede,Preço Mín,Preço Máx,Preço Médio,Variação %,Disponibilidade %,Score Elasticidade\n';
    const body = sorted
      .map(
        (r) =>
          `${csvCell(r.productName)},${csvCell(r.category)},${csvCell(r.chainName)},${r.minPrice.toFixed(2)},${r.maxPrice.toFixed(2)},${r.avgPrice.toFixed(2)},${r.priceChange.toFixed(2)},${r.availability.toFixed(1)},${r.elasticityScore.toFixed(2)}`
      )
      .join('\n');
    const blob = new Blob([BOM + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elasticidade-precos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const SortIcon = ({ col }: { col: keyof ElasticityRow }) =>
    sortKey === col ? (
      <span className="ml-1 text-primary">{sortDir === 'asc' ? '↑' : '↓'}</span>
    ) : null;

  const thCls =
    'text-left text-xs font-semibold text-muted-foreground py-2.5 px-3 cursor-pointer hover:text-foreground select-none whitespace-nowrap';

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Tabela de Elasticidade</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {sorted.length} combinações produto × rede
          </p>
        </div>
        <button
          onClick={exportCSV}
          disabled={sorted.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-muted-foreground hover:text-foreground text-xs font-medium transition-colors duration-150 disabled:opacity-40"
        >
          <Download size={13} /> CSV
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex items-center justify-center h-48 text-sm text-muted-foreground">
          Sem dados para os filtros selecionados.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-muted/50">
              <tr>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'productName', sortDir === 'asc')}
                  className={thCls}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('productName')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Produto <SortIcon col="productName" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'category', sortDir === 'asc')}
                  className={thCls}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('category')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Categoria <SortIcon col="category" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'chainName', sortDir === 'asc')}
                  className={thCls}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('chainName')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Rede <SortIcon col="chainName" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'minPrice', sortDir === 'asc')}
                  className={thCls + ' text-right'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('minPrice')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Mín <SortIcon col="minPrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'maxPrice', sortDir === 'asc')}
                  className={thCls + ' text-right'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('maxPrice')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Máx <SortIcon col="maxPrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'avgPrice', sortDir === 'asc')}
                  className={thCls + ' text-right'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('avgPrice')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Médio <SortIcon col="avgPrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'priceChange', sortDir === 'asc')}
                  className={thCls + ' text-right'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('priceChange')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Variação <SortIcon col="priceChange" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'availability', sortDir === 'asc')}
                  className={thCls + ' text-right'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('availability')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Disp. <SortIcon col="availability" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'elasticityScore', sortDir === 'asc')}
                  className={thCls + ' text-center'}
                >
                  <button
                    type="button"
                    onClick={() => handleSort('elasticityScore')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Elasticidade <SortIcon col="elasticityScore" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.slice(0, 100).map((row, i) => (
                <tr key={i} className="hover:bg-muted/30 transition-colors duration-100">
                  <td className="px-3 py-2.5 text-xs font-medium text-foreground max-w-[160px] truncate">
                    {row.productName}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">{row.category}</td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">{row.chainName}</td>
                  <td className="px-3 py-2.5 text-xs text-right tabular-nums text-foreground">
                    {fmt(row.minPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-right tabular-nums text-foreground">
                    {fmt(row.maxPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-right tabular-nums text-muted-foreground">
                    {fmt(row.avgPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-right tabular-nums">
                    <span
                      className={`flex items-center justify-end gap-0.5 ${row.priceChange > 0 ? 'text-danger' : row.priceChange < 0 ? 'text-success' : 'text-muted-foreground'}`}
                    >
                      {row.priceChange > 0 ? (
                        <TrendingUp size={11} />
                      ) : row.priceChange < 0 ? (
                        <TrendingDown size={11} />
                      ) : (
                        <Minus size={11} />
                      )}
                      {row.priceChange >= 0 ? '+' : ''}
                      {row.priceChange.toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-right tabular-nums text-muted-foreground">
                    {row.availability.toFixed(0)}%
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <ElasticityBadge score={row.elasticityScore} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length > 100 && (
            <div className="px-5 py-3 text-xs text-muted-foreground border-t border-border">
              Exibindo 100 de {sorted.length} registros. Exporte CSV para ver todos.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
