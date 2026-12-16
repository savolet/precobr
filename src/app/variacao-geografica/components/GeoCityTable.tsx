'use client';

import type { GeoPriceRow, GeoChainRef, GeoProductRef } from '../types';
import { ariaSort } from '@/lib/a11y';
import React, { useState, useMemo, useEffect } from 'react';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import { Building2, ArrowUpDown, TrendingUp, TrendingDown, Minus, Search } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import DataErrorState from '@/components/ui/DataErrorState';
import { classifyError, type SupabaseErrorKind } from '@/lib/supabaseValidation';

interface GeoCityTableProps {
  selectedState: string;
  selectedChain: string;
  selectedCategory: string;
  refreshKey: number;
}

interface ChainRow {
  chainId: string;
  chainName: string;
  chainShortName: string;
  category: string;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  priceIndex: number;
  weeklyChange: number;
  hasLevel: boolean;
  productsTracked: number;
  lastScan: string;
}

type SortKey = 'chainName' | 'avgPrice' | 'priceIndex' | 'weeklyChange' | 'productsTracked';

function ChangeCell({ value }: { value: number }) {
  if (Math.abs(value) < 0.005)
    return (
      <span className="flex items-center gap-1 text-muted-foreground tabular-nums">
        <Minus size={12} /> 0,0%
      </span>
    );
  const positive = value > 0;
  return (
    <span
      className={`flex items-center gap-1 tabular-nums font-medium ${positive ? 'text-danger' : 'text-success'}`}
    >
      {positive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {positive ? '+' : ''}
      {value.toFixed(2)}%
    </span>
  );
}

function IndexBadge({ index }: { index: number }) {
  let cls = 'badge-neutral';
  if (index >= 1.15) cls = 'badge-danger';
  else if (index >= 1.05) cls = 'badge-warning';
  else if (index <= 0.9) cls = 'badge-success';
  return <span className={cls}>{index.toFixed(2)}</span>;
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return '—';
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'Agora';
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return `${days}d atrás`;
}

export default function GeoCityTable({
  selectedChain,
  selectedCategory,
  refreshKey,
}: GeoCityTableProps) {
  const [rows, setRows] = useState<ChainRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>('priceIndex');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [search, setSearch] = useState('');
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setErrorKind(null);
      setErrorMsg(null);
      const supabase = createClient();

      // Paginated: a single PostgREST response is capped at ~1000 rows (chain_prices has thousands).
      const { data, error } = await fetchAllRowsResult<GeoPriceRow>((from, to) => {
        let q = supabase
          .from('chain_prices')
          .select(
            'chain_id, price, price_change, scanned_at, products(category), supermarket_chains(id, name, short_name, last_scan)'
          )
          .eq('in_stock', true)
          .order('id', { ascending: true })
          .range(from, to);
        if (selectedChain !== 'all') q = q.eq('chain_id', selectedChain);
        return q;
      });

      if (error) {
        setErrorKind(classifyError(error));
        setErrorMsg(error.message);
        setLoading(false);
        return;
      }

      if (!data || data.length === 0) {
        setErrorKind('empty');
        setErrorMsg('Nenhum dado de preço disponível para os filtros selecionados.');
        setLoading(false);
        return;
      }

      // Validate that at least some rows have valid prices
      const hasValidPrices = data.some((r) => r.price !== null && Number(r.price) > 0);
      if (!hasValidPrices) {
        setErrorKind('incomplete');
        setErrorMsg(
          'Preços retornados são todos nulos ou zero. Execute uma varredura para atualizar os dados.'
        );
        setLoading(false);
        return;
      }

      // Índice e variação são da REDE (mesmos itens/EAN entre redes), não média de cestas diferentes por categoria.
      const levelRes = await supabase.rpc('get_chain_price_level', { p_max_age_days: 3 });
      const levels: Record<string, { indice: number | null; variacao_7d: number | null }> = {};
      for (const r of (
        levelRes.data as {
          redes?: { chain_id: string; indice: number | null; variacao_7d: number | null }[];
        } | null
      )?.redes ?? []) {
        levels[r.chain_id] = { indice: r.indice, variacao_7d: r.variacao_7d };
      }

      // Aggregate by chain + category
      const aggMap: Record<
        string,
        {
          chainId: string;
          chainName: string;
          chainShortName: string;
          category: string;
          prices: number[];
          changes: number[];
          lastScan: string | null;
        }
      > = {};

      for (const row of data) {
        const sc = row.supermarket_chains as GeoChainRef | null;
        const cat = (row.products as GeoProductRef | null)?.category || 'Outros';
        if (!sc) continue;

        if (selectedCategory !== 'all' && cat.toLowerCase() !== selectedCategory.toLowerCase())
          continue;

        const key = `${row.chain_id}__${cat}`;
        if (!aggMap[key]) {
          aggMap[key] = {
            chainId: row.chain_id,
            chainName: sc.name,
            chainShortName: sc.short_name || sc.name,
            category: cat,
            prices: [],
            changes: [],
            lastScan: sc.last_scan ?? row.scanned_at ?? null,
          };
        }
        aggMap[key].prices.push(Number(row.price));
        if (row.price_change != null) aggMap[key].changes.push(Number(row.price_change));
        if (row.scanned_at && (!aggMap[key].lastScan || row.scanned_at > aggMap[key].lastScan!)) {
          aggMap[key].lastScan = row.scanned_at;
        }
      }

      const result: ChainRow[] = Object.values(aggMap).map((v) => {
        const avg = v.prices.length > 0 ? v.prices.reduce((a, b) => a + b, 0) / v.prices.length : 0;
        const min = v.prices.length > 0 ? Math.min(...v.prices) : 0;
        const max = v.prices.length > 0 ? Math.max(...v.prices) : 0;
        const lv = levels[v.chainId];
        const hasLevel = lv?.indice != null;
        return {
          chainId: v.chainId,
          chainName: v.chainName,
          chainShortName: v.chainShortName,
          category: v.category,
          avgPrice: avg,
          minPrice: min,
          maxPrice: max,
          priceIndex: hasLevel ? Number(lv.indice) : 0,
          weeklyChange: lv?.variacao_7d != null ? Number(lv.variacao_7d) : 0,
          hasLevel,
          productsTracked: v.prices.length,
          lastScan: timeAgo(v.lastScan),
        };
      });

      setRows(result);
      setLoading(false);
    }
    load();
  }, [selectedChain, selectedCategory, refreshKey]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const filtered = useMemo(() => {
    let data = rows;
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (r) =>
          r.chainName.toLowerCase().includes(q) ||
          r.chainShortName.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
      );
    }
    return [...data].sort((a, b) => {
      const va = a[sortKey] as number | string;
      const vb = b[sortKey] as number | string;
      const cmp =
        typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, search, sortKey, sortDir]);

  const SortBtn = ({ col, label }: { col: SortKey; label: string }) => (
    <button
      onClick={() => handleSort(col)}
      className="flex items-center gap-1 hover:text-foreground transition-colors"
    >
      {label}
      <ArrowUpDown
        size={12}
        className={sortKey === col ? 'text-primary' : 'text-muted-foreground/50'}
      />
    </button>
  );

  return (
    <div className="card p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Building2 size={16} className="text-muted-foreground" />
          <h2 className="section-header">Detalhamento por Rede e Categoria</h2>
          {!loading && <span className="badge-neutral">{filtered.length} registros</span>}
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            aria-label="Buscar rede ou categoria"
            type="text"
            placeholder="Buscar rede ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-base pl-8"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 bg-muted rounded animate-pulse" />
          ))}
        </div>
      ) : errorKind ? (
        <DataErrorState kind={errorKind} message={errorMsg} minHeight="min-h-[200px]" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'chainName', sortDir === 'asc')}
                  className="text-left py-2.5 px-3 metric-label font-medium"
                >
                  <SortBtn col="chainName" label="Rede" />
                </th>
                <th scope="col" className="text-left py-2.5 px-3 metric-label font-medium">
                  Categoria
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'avgPrice', sortDir === 'asc')}
                  className="text-right py-2.5 px-3 metric-label font-medium"
                >
                  <SortBtn col="avgPrice" label="Preço Médio" />
                </th>
                <th
                  scope="col"
                  className="text-right py-2.5 px-3 metric-label font-medium hidden md:table-cell"
                >
                  Min / Max
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'priceIndex', sortDir === 'asc')}
                  className="text-center py-2.5 px-3 metric-label font-medium"
                >
                  <SortBtn col="priceIndex" label="Índice (rede)" />
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'weeklyChange', sortDir === 'asc')}
                  className="text-right py-2.5 px-3 metric-label font-medium"
                >
                  <SortBtn col="weeklyChange" label="Variação 7d (rede)" />
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'productsTracked', sortDir === 'asc')}
                  className="text-right py-2.5 px-3 metric-label font-medium hidden xl:table-cell"
                >
                  <SortBtn col="productsTracked" label="Produtos" />
                </th>
                <th
                  scope="col"
                  className="text-right py-2.5 px-3 metric-label font-medium hidden xl:table-cell"
                >
                  Última Varredura
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr
                  key={`${row.chainId}-${row.category}-${i}`}
                  className="border-b border-border/50 hover:bg-muted/40 transition-colors table-row-hover"
                >
                  <td className="py-3 px-3">
                    <div className="font-semibold text-foreground">{row.chainShortName}</div>
                    <div className="text-xs text-muted-foreground">{row.chainName}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="text-xs text-muted-foreground">{row.category}</span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <span className="font-semibold tabular-nums text-foreground">
                      R$ {row.avgPrice.toFixed(2)}
                    </span>
                    {row.productsTracked < 10 && (
                      <span
                        className="ml-2 text-xs text-warning"
                        title="Menos de 10 itens nesta categoria"
                      >
                        amostra pequena
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right hidden md:table-cell">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      R$ {row.minPrice.toFixed(2)} – R$ {row.maxPrice.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-center">
                    {row.hasLevel ? (
                      <IndexBadge index={row.priceIndex} />
                    ) : (
                      <span
                        className="text-muted-foreground"
                        title="Itens comparáveis insuficientes"
                      >
                        —
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {row.hasLevel ? (
                      <ChangeCell value={row.weeklyChange} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right hidden xl:table-cell">
                    <span className="tabular-nums text-muted-foreground">
                      {row.productsTracked}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right hidden xl:table-cell">
                    <span className="text-xs text-muted-foreground">{row.lastScan}</span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground text-sm">
                    Nenhum dado encontrado para os filtros selecionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
