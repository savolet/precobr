'use client';

import type { ChainPriceJoinRow, ProductCategoryRow } from '../types';
import React, { useEffect, useState } from 'react';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { createClient } from '@/lib/supabase/client';
import { Loader2 } from 'lucide-react';

interface Props {
  selectedCategory: string;
  timeRange: '30d' | '60d' | '90d';
  refreshKey: number;
}

interface HeatCell {
  chainName: string;
  chainId: string;
  coverage: number; // 0-100
  avgPriceChange: number;
}

const DAYS: Record<string, number> = { '30d': 30, '60d': 60, '90d': 90 };

function coverageColor(pct: number): string {
  if (pct >= 80) return 'bg-success/80 text-white';
  if (pct >= 50) return 'bg-warning/70 text-white';
  if (pct >= 20) return 'bg-orange-500/60 text-white';
  return 'bg-danger/50 text-white';
}

export default function AvailabilityHeatmap({ selectedCategory, timeRange, refreshKey }: Props) {
  const supabase = createClient();
  const [cells, setCells] = useState<HeatCell[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalProducts, setTotalProducts] = useState(0);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const days = DAYS[timeRange];
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const _halfWay = new Date(Date.now() - (days / 2) * 24 * 60 * 60 * 1000).toISOString();

      const [chainsRes, pricesRes, productsRes] = await Promise.all([
        supabase.from('supermarket_chains').select('id, name').eq('enabled', true).order('name'),
        fetchAllRows<ChainPriceJoinRow>(
          (from, to) =>
            supabase
              .from('chain_prices')
              .select('price, scanned_at, product_id, chain_id, products(category)')
              .gte('scanned_at', since)
              .order('id', { ascending: true })
              .range(from, to),
          20_000
        )
          .then((data) => ({ data, error: null }))
          .catch(() => ({ data: [] as ChainPriceJoinRow[], error: null })),
        fetchAllRows<ProductCategoryRow>((from, to) =>
          supabase
            .from('products')
            .select('id, category')
            .order('id', { ascending: true })
            .range(from, to)
        )
          .then((data) => ({ data, error: null }))
          .catch(() => ({ data: [] as ProductCategoryRow[], error: null })),
      ]);

      const chains = chainsRes.data ?? [];
      const allPrices = pricesRes.data ?? [];
      const allProducts = productsRes.data ?? [];

      const filteredProducts =
        selectedCategory === 'all'
          ? allProducts
          : allProducts.filter((p) => p.category === selectedCategory);
      const productIds = new Set(filteredProducts.map((p) => p.id));
      setTotalProducts(productIds.size);

      const filteredPrices = allPrices.filter((r) => {
        if (selectedCategory === 'all') return true;
        const prod = Array.isArray(r.products) ? r.products[0] : r.products;
        return prod?.category === selectedCategory;
      });

      const result: HeatCell[] = chains.map((chain) => {
        const chainPrices = filteredPrices.filter((r) => r.chain_id === chain.id);
        const uniqueProducts = new Set(chainPrices.map((r) => r.product_id));
        const coverage = productIds.size > 0 ? (uniqueProducts.size / productIds.size) * 100 : 0;

        // Avg price change
        const byProduct = new Map<string, number[]>();
        for (const row of chainPrices) {
          if (!byProduct.has(row.product_id)) byProduct.set(row.product_id, []);
          byProduct.get(row.product_id)!.push(row.price);
        }
        let totalChange = 0;
        let countChange = 0;
        for (const [, priceList] of byProduct) {
          if (priceList.length < 2) continue;
          const first = priceList[0];
          const last = priceList[priceList.length - 1];
          if (first === 0) continue;
          totalChange += ((last - first) / first) * 100;
          countChange++;
        }
        const avgPriceChange = countChange > 0 ? totalChange / countChange : 0;

        return { chainName: chain.name, chainId: chain.id, coverage, avgPriceChange };
      });

      setCells(result.filter((c) => c.coverage > 0).sort((a, b) => b.coverage - a.coverage));
      setLoading(false);
    }
    load();
  }, [selectedCategory, timeRange, refreshKey, supabase]);

  return (
    <div className="card p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-foreground">Cobertura por Rede</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          % de produtos com preços registrados no período ({totalProducts} produtos)
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : cells.length === 0 ? (
        <div className="flex items-center justify-center h-48 text-sm text-muted-foreground">
          Sem dados para o período.
        </div>
      ) : (
        <div className="space-y-2">
          {cells.map((cell) => (
            <div key={cell.chainId} className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground w-28 truncate flex-shrink-0">
                {cell.chainName}
              </span>
              <div className="flex-1 h-6 bg-muted rounded-md overflow-hidden relative">
                <div
                  className={`h-full rounded-md transition-all duration-500 flex items-center justify-end pr-2 ${coverageColor(cell.coverage)}`}
                  style={{ width: `${Math.max(cell.coverage, 4)}%` }}
                >
                  <span className="text-xs font-semibold tabular-nums">
                    {cell.coverage.toFixed(0)}%
                  </span>
                </div>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums w-14 text-right flex-shrink-0 ${
                  cell.avgPriceChange > 0
                    ? 'text-danger'
                    : cell.avgPriceChange < 0
                      ? 'text-success'
                      : 'text-muted-foreground'
                }`}
              >
                {cell.avgPriceChange >= 0 ? '+' : ''}
                {cell.avgPriceChange.toFixed(1)}%
              </span>
            </div>
          ))}
          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border flex-wrap">
            {[
              { color: 'bg-success/80', label: '≥ 80%' },
              { color: 'bg-warning/70', label: '50–79%' },
              { color: 'bg-orange-500/60', label: '20–49%' },
              { color: 'bg-danger/50', label: '< 20%' },
            ].map((l) => (
              <div key={l.label} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-sm ${l.color}`} />
                <span className="text-xs text-muted-foreground">{l.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
