'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ariaSort } from '@/lib/a11y';
import { createClient } from '@/lib/supabase/client';
import { fetchChainPriceIndex } from '@/lib/services/dbService';
import { chainStatesIn, stateOrReachFilter } from '@/lib/chainStates';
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
      const [chainsRes, stats] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name, state, reach_states, stores, color')
          .eq('enabled', true)
          .or(stateOrReachFilter(selectedStates)),
        fetchChainPriceIndex(null, selectedStates),
      ]);
      if (chainsRes.error) throw new Error(chainsRes.error.message);

      const chains = chainsRes.data ?? [];
      const levels = new Map((stats ?? []).map((l) => [l.chainId, l]));
      const result: ChainStat[] = chains.map((c) => {
        const lv = levels.get(c.id);
        return {
          id: c.id,
          name: c.name,
          shortName: c.short_name ?? c.name,
          state: chainStatesIn(c, selectedStates).join('/') || (c.state ?? '—'),
          stores: c.stores ?? 0,
          // nível de preço relativo (mesmos itens entre redes; 1,00 = mediana). 0 = sem itens comparáveis suficientes
          avgPrice: lv ? lv.index / 100 : 0,
          priceCount: lv?.itemsCompared ?? 0,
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
                <th
                  scope="col"
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Rede
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'state', sortAsc)}
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('state')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Estado <SortIcon field="state" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'stores', sortAsc)}
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('stores')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Lojas <SortIcon field="stores" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortField === 'avgPrice', sortAsc)}
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide cursor-pointer hover:text-foreground select-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('avgPrice')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Nível de Preço <SortIcon field="avgPrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  vs mediana entre redes
                </th>
                <th
                  scope="col"
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Itens comparados
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => {
                const vsAvg = row.avgPrice > 0 ? (row.avgPrice - 1) * 100 : null;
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
                        {row.avgPrice > 0 ? row.avgPrice.toFixed(2) : '—'}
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
          {sorted.some((r) => r.state.includes('/')) && (
            <p className="px-5 py-3 text-xs text-muted-foreground border-t border-border">
              Redes com mais de um estado (ex.: PR/SP) têm uma única loja virtual: o mesmo nível de
              preço vale para todos os estados em que atuam, não é preço medido por estado.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
