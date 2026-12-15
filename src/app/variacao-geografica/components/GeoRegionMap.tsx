'use client';

import type { GeoPriceRow, GeoChainRef } from '../types';
import React, { useEffect, useState } from 'react';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import { ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface GeoRegionMapProps {
  selectedState: string;
  onStateSelect: (state: string) => void;
  refreshKey: number;
}

interface ChainData {
  id: string;
  name: string;
  shortName: string;
  avgPrice: number;
  priceIndex: number;
  productsCount: number;
  weeklyChange: number;
  color: string;
}

function getIndexColor(index: number): string {
  if (index >= 1.15) return 'text-danger';
  if (index >= 1.05) return 'text-warning';
  if (index <= 0.9) return 'text-success';
  return 'text-foreground';
}

function getIndexBar(index: number): string {
  if (index >= 1.15) return 'bg-danger';
  if (index >= 1.05) return 'bg-warning';
  if (index <= 0.9) return 'bg-success';
  return 'bg-primary';
}

export default function GeoRegionMap({
  selectedState,
  onStateSelect,
  refreshKey,
}: GeoRegionMapProps) {
  const [chains, setChains] = useState<ChainData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();

      // Paginated: a single PostgREST response is capped at ~1000 rows (chain_prices has thousands).
      const { data: chainPrices, error } = await fetchAllRowsResult<GeoPriceRow>((from, to) =>
        supabase
          .from('chain_prices')
          .select(
            'chain_id, price, price_change, supermarket_chains(id, name, short_name, color, stores)'
          )
          .eq('in_stock', true)
          .order('id', { ascending: true })
          .range(from, to)
      );

      if (error) {
        console.info('GeoRegionMap error:', error.message);
        setLoading(false);
        return;
      }

      // Aggregate by chain
      const chainMap: Record<
        string,
        {
          name: string;
          shortName: string;
          color: string;
          stores: number;
          prices: number[];
          changes: number[];
        }
      > = {};

      for (const cp of chainPrices ?? []) {
        const sc = cp.supermarket_chains as GeoChainRef | null;
        if (!sc) continue;
        const cid = cp.chain_id;
        if (!chainMap[cid]) {
          chainMap[cid] = {
            name: sc.name,
            shortName: sc.short_name || sc.name,
            color: sc.color || '#6B7280',
            stores: sc.stores || 0,
            prices: [],
            changes: [],
          };
        }
        chainMap[cid].prices.push(Number(cp.price));
        if (cp.price_change != null) chainMap[cid].changes.push(Number(cp.price_change));
      }

      const allAvgs = Object.values(chainMap).map((c) =>
        c.prices.length > 0 ? c.prices.reduce((a, b) => a + b, 0) / c.prices.length : 0
      );
      const globalAvg =
        allAvgs.length > 0 ? allAvgs.reduce((a, b) => a + b, 0) / allAvgs.length : 1;

      const result: ChainData[] = Object.entries(chainMap)
        .map(([id, c]) => {
          const avg =
            c.prices.length > 0 ? c.prices.reduce((a, b) => a + b, 0) / c.prices.length : 0;
          const weeklyChange =
            c.changes.length > 0 ? c.changes.reduce((a, b) => a + b, 0) / c.changes.length : 0;
          return {
            id,
            name: c.name,
            shortName: c.shortName,
            avgPrice: avg,
            priceIndex: globalAvg > 0 ? avg / globalAvg : 1,
            productsCount: c.prices.length,
            weeklyChange,
            color: c.color,
          };
        })
        .filter((c) => c.avgPrice > 0)
        .sort((a, b) => b.priceIndex - a.priceIndex);

      setChains(result);
      setLoading(false);
    }
    load();
  }, [refreshKey]);

  const filtered =
    selectedState === 'all'
      ? chains
      : chains.filter(
          (c) =>
            c.id === selectedState || c.name.toLowerCase().includes(selectedState.toLowerCase())
        );

  // sem fallback: estado/rede sem dado próprio mostra vazio, nunca a lista geral emprestada
  const displayed = filtered;

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-5 h-full flex flex-col"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="h-4 bg-muted rounded w-40 animate-pulse" />
            <div className="h-3 bg-muted rounded w-28 mt-1 animate-pulse" />
          </div>
        </div>
        <div className="flex-1 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="section-header">Índice de Preço por Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Base 1,00 = média entre redes</p>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto scrollbar-thin pr-1">
        {displayed.map((chain) => {
          const isSelected = selectedState === chain.id;
          const barWidth = Math.min(100, Math.max(10, ((chain.priceIndex - 0.7) / 0.7) * 100));
          return (
            <button
              key={chain.id}
              onClick={() => onStateSelect(isSelected ? 'all' : chain.id)}
              className={`w-full text-left p-3 rounded-lg border transition-all duration-150 ${
                isSelected
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/30 hover:bg-muted/50'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: chain.color }}
                  />
                  <span className="text-sm font-bold text-foreground truncate max-w-[120px]">
                    {chain.shortName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-sm font-bold tabular-nums ${getIndexColor(chain.priceIndex)}`}
                  >
                    {chain.priceIndex.toFixed(2)}
                  </span>
                  <ChevronRight size={13} className="text-muted-foreground" />
                </div>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${getIndexBar(chain.priceIndex)}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-xs text-muted-foreground">
                  {chain.productsCount} preços · R$ {chain.avgPrice.toFixed(2)} médio
                </span>
                <span
                  className={`text-xs font-medium tabular-nums ${chain.weeklyChange >= 0 ? 'text-danger' : 'text-success'}`}
                >
                  {chain.weeklyChange >= 0 ? '+' : ''}
                  {chain.weeklyChange.toFixed(2)}% sem.
                </span>
              </div>
            </button>
          );
        })}
        {displayed.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">Nenhuma rede encontrada.</p>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-danger inline-block" /> Caro (&gt;1,15)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-warning inline-block" /> Acima (&gt;1,05)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-success inline-block" /> Barato (&lt;0,90)
          </span>
        </div>
      </div>
    </div>
  );
}
