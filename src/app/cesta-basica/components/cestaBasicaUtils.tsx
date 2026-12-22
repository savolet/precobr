'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TrendingUp, TrendingDown, Minus, RefreshCw } from 'lucide-react';
import { buildComparison } from '@/lib/cestaComparison';

export interface CestaItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  sort_order: number;
}

export interface ChainPrice {
  item_id: string;
  chain_id: string;
  price: number;
  price_prev_month: number | null;
  price_prev_year: number | null;
  in_stock: boolean;
}

export interface Chain {
  id: string;
  name: string;
  short_name: string;
  color: string;
}

export interface CestaBasicaData {
  items: CestaItem[];
  /** items priced by EVERY compared chain: the only fair basis for totals and rankings */
  comparableItems: CestaItem[];
  /** items that have a real price in at least one chain */
  itemsWithPrice: number;
  /** names of chains merged into another because their prices are identical (catalog duplicates) */
  mergedChains: string[];
  chainPrices: ChainPrice[];
  chains: Chain[];
  /** TODAS as redes habilitadas (inclusive as sem preço); base do quadro de cobertura */
  enabledChains: Chain[];
  loading: boolean;
  error: string | null;
}

export function useCestaBasicaData(): CestaBasicaData {
  const [items, setItems] = useState<CestaItem[]>([]);
  const [chainPrices, setChainPrices] = useState<ChainPrice[]>([]);
  const [chains, setChains] = useState<Chain[]>([]);
  const [enabledChains, setEnabledChains] = useState<Chain[]>([]);
  const [commonIds, setCommonIds] = useState<string[]>([]);
  const [mergedChains, setMergedChains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      try {
        const [itemsRes, pricesRes, chainsRes] = await Promise.all([
          supabase
            .from('cesta_basica_items')
            .select('id, name, category, unit, quantity, sort_order')
            .order('sort_order'),
          supabase
            .from('cesta_basica_chain_prices')
            .select('item_id, chain_id, price, price_prev_month, price_prev_year, in_stock'),
          supabase
            .from('supermarket_chains')
            .select('id, name, short_name, color, stores')
            .eq('enabled', true)
            .order('stores', { ascending: false }),
        ]);

        if (itemsRes.error) throw new Error(itemsRes.error.message);
        if (pricesRes.error) throw new Error(pricesRes.error.message);
        if (chainsRes.error) throw new Error(chainsRes.error.message);

        const prices = pricesRes.data ?? [];
        const allChains = chainsRes.data ?? [];
        const stores = Object.fromEntries(allChains.map((c) => [c.id, Number(c.stores ?? 0)]));
        // only chains that can be compared fairly, on the items they all have (see src/lib/cestaComparison.ts)
        const cmp = buildComparison(prices, stores);
        const byId = new Map(allChains.map((c) => [c.id, c]));
        setItems(itemsRes.data ?? []);
        setChainPrices(prices);
        setChains(
          cmp.chainIds
            .map((id) => byId.get(id))
            .filter((c): c is NonNullable<typeof c> => !!c)
            .map((c) => ({ id: c.id, name: c.name, short_name: c.short_name, color: c.color }))
        );
        setEnabledChains(
          allChains.map((c) => ({
            id: c.id,
            name: c.name,
            short_name: c.short_name,
            color: c.color,
          }))
        );
        setCommonIds(cmp.commonItemIds);
        setMergedChains(Object.keys(cmp.mergedInto).map((id) => byId.get(id)?.short_name ?? id));
      } catch (e: unknown) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const comparableItems = items.filter((i) => commonIds.includes(i.id));
  const itemsWithPrice = new Set(chainPrices.filter((p) => p.in_stock).map((p) => p.item_id)).size;
  return {
    items,
    comparableItems,
    itemsWithPrice,
    mergedChains,
    chainPrices,
    chains,
    enabledChains,
    loading,
    error,
  };
}

export function computeBasketTotal(
  items: CestaItem[],
  chainPrices: ChainPrice[],
  chainId: string,
  totalCount?: number
): {
  total: number;
  totalPrevMonth: number;
  totalPrevYear: number;
  coverage: number;
  covered: number;
  /** change vs the previous month, over the items that HAVE a previous price; null when none does */
  monthlyPct: number | null;
  annualPct: number | null;
} {
  let total = 0;
  let totalPrevMonth = 0;
  let totalPrevYear = 0;
  let covered = 0;
  let curWithMonth = 0;
  let prevMonthSum = 0;
  let curWithYear = 0;
  let prevYearSum = 0;

  for (const item of items) {
    const cp = chainPrices.find((p) => p.item_id === item.id && p.chain_id === chainId);
    if (cp && cp.in_stock) {
      total += cp.price;
      totalPrevMonth += cp.price_prev_month ?? cp.price;
      totalPrevYear += cp.price_prev_year ?? cp.price;
      if (cp.price_prev_month != null) {
        curWithMonth += cp.price;
        prevMonthSum += cp.price_prev_month;
      }
      if (cp.price_prev_year != null) {
        curWithYear += cp.price;
        prevYearSum += cp.price_prev_year;
      }
      covered++;
    }
  }

  return {
    total: Math.round(total * 100) / 100,
    totalPrevMonth: Math.round(totalPrevMonth * 100) / 100,
    totalPrevYear: Math.round(totalPrevYear * 100) / 100,
    coverage:
      (totalCount ?? items.length) > 0
        ? Math.round((covered / (totalCount ?? items.length)) * 100)
        : 0,
    covered,
    monthlyPct: prevMonthSum > 0 ? inflationPct(curWithMonth, prevMonthSum) : null,
    annualPct: prevYearSum > 0 ? inflationPct(curWithYear, prevYearSum) : null,
  };
}

export function inflationPct(current: number, previous: number): number {
  if (!previous || previous === 0) return 0;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

interface InflationBadgeProps {
  pct: number | null;
  label: string;
}

export function InflationBadge({ pct, label }: InflationBadgeProps) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground">
        <Minus size={10} />
        sem dados {label}
      </span>
    );
  }
  const isUp = pct > 0.1;
  const isDown = pct < -0.1;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
        isUp
          ? 'bg-danger/10 text-danger'
          : isDown
            ? 'bg-success/10 text-success'
            : 'bg-muted text-muted-foreground'
      }`}
    >
      {isUp ? <TrendingUp size={10} /> : isDown ? <TrendingDown size={10} /> : <Minus size={10} />}
      {pct > 0 ? '+' : ''}
      {pct.toFixed(2)}% {label}
    </span>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="card p-6 animate-pulse">
      <div className="h-5 bg-muted rounded w-1/3 mb-4" />
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-4 bg-muted rounded w-full" />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="card p-6 flex items-center gap-3 text-danger">
      <RefreshCw size={16} />
      <span className="text-sm">Erro ao carregar dados: {message}</span>
    </div>
  );
}
