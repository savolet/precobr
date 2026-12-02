'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import DataErrorState from '@/components/ui/DataErrorState';
import { ArrowUp, ArrowDown, MapPin } from 'lucide-react';

interface RegionalChainsTableProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface ChainStat {
  id: string;
  name: string;
  shortName: string;
  state: string;
  stores: number;
  avgPrice: number;
  priceCount: number;
  color: string;
}

export default function RegionalChainsTable({
  selectedStates,
  refreshKey,
}: RegionalChainsTableProps) {
  const [rows, setRows] = useState<ChainStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortField, setSortField] = useState<'avgPrice' | 'stores' | 'state'>('avgPrice');
  const [sortAsc, setSortAsc] = useState(true);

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
      const [chainsRes, priceRows] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name, state, stores, color')
          .eq('enabled', true)
          .in('state', selectedStates),
        fetchAllRows<{ chain_id: string; price: number }>((from, to) =>
          supabase
            .from('chain_prices')
            .select('chain_id, price')
            .eq('in_stock', true)
            .order('id')
            .range(from, to)
        ),
      ]);
      if (chainsRes.error) throw new Error(chainsRes.error.message);

      const chains = chainsRes.data ?? [];
      const chainIds = new Set(chains.map((c) => c.id));
      const byChain: Record<string, number[]> = {};
      for (const p of priceRows) {
        if (!chainIds.has(p.chain_id)) continue;
        if (!byChain[p.chain_id]) byChain[p.chain_id] = [];
        byChain[p.chain_id].push(Number(p.price));
      }

      const result: ChainStat[] = chains.map((c) => {
        const prices = byChain[c.id] ?? [];
        return {
          id: c.id,
          name: c.name,
          shortName: c.short_name ?? c.name,
          state: c.state ?? '—',
          stores: c.stores ?? 0,
          avgPrice: prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0,
          priceCount: prices.length,
          color: c.color ?? '#6366f1',
        };
      });

      setRows(result);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'Erro ao carregar redes regionais');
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
      setSortAsc(true);
    }
  }

  const sorted = [...rows].sort((a, b) => {
    const mul = sortAsc ? 1 : -1;
    if (sortField === 'avgPrice') return mul * (a.avgPrice - b.avgPrice);
    if (sortField === 'stores') return mul * (a.stores - b.stores);
    return mul * a.state.localeCompare(b.state);
  });

  const allPrices = rows.map((r) => r.avgPrice).filter((v) => v > 0);
  const globalAvg =
    allPrices.length > 0 ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : 0;

  function SortIcon({ field }: { field: typeof sortField }) {
    if (sortField !== field) return null;
    return sortAsc ? (
      <ArrowUp size={11} className="inline ml-1" />
    ) : (
      <ArrowDown size={11} className="inline ml-1" />
    );
  }

  return (
    <div className="card">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div>
          <h2 className="section-header">Redes por Estado</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {rows.length} redes nos estados selecionados
          </p>
        </div>
        <MapPin size={16} className="text-muted-foreground" />
      </div>

      {loading ? (
        <div className="p-5 flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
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
            message="Nenhuma rede encontrada para os estados selecionados."
            onRetry={load}
          />
        </div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide">
                  Rede
                </th>
                <th
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                  onClick={() => toggleSort('state')}
                >
                  Estado <SortIcon field="state" />
                </th>
                <th
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                  onClick={() => toggleSort('stores')}
                >
                  Lojas <SortIcon field="stores" />
                </th>
                <th
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                  onClick={() => toggleSort('avgPrice')}
                >
                  Preço Médio <SortIcon field="avgPrice" />
                </th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide">
                  vs Média Regional
                </th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide">
                  Registros
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => {
                const vsAvg =
                  globalAvg > 0 && row.avgPrice > 0
                    ? ((row.avgPrice - globalAvg) / globalAvg) * 100
                    : null;
                return (
                  <tr key={row.id} className="table-row-hover border-b border-border last:border-0">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <div>
                          <p className="font-semibold text-foreground">{row.name}</p>
                          <p className="text-xs text-muted-foreground">{row.shortName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-mono bg-muted px-2 py-0.5 rounded-md text-foreground">
                        {row.state}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="text-sm font-semibold tabular-nums text-foreground">
                        {row.stores.toLocaleString('pt-BR')}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="text-sm font-bold tabular-nums text-foreground">
                        {row.avgPrice > 0 ? `R$ ${row.avgPrice.toFixed(2)}` : '—'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {vsAvg !== null ? (
                        <span
                          className={`flex items-center justify-end gap-1 text-sm font-semibold tabular-nums ${vsAvg > 0 ? 'text-danger' : 'text-success'}`}
                        >
                          {vsAvg > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                          {vsAvg > 0 ? '+' : ''}
                          {vsAvg.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {row.priceCount.toLocaleString('pt-BR')}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
