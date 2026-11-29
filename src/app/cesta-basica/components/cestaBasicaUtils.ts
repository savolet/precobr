'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ShoppingBasket, TrendingUp, TrendingDown, Minus, RefreshCw } from 'lucide-react';

interface CestaItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  sort_order: number;
}

interface ChainPrice {
  item_id: string;
  chain_id: string;
  price: number;
  price_prev_month: number | null;
  price_prev_year: number | null;
  in_stock: boolean;
}

interface Chain {
  id: string;
  name: string;
  short_name: string;
  color: string;
}

export interface CestaBasicaData {
  items: CestaItem[];
  chainPrices: ChainPrice[];
  chains: Chain[];
  loading: boolean;
  error: string | null;
}

export function useCestaBasicaData(): CestaBasicaData {
  const [items, setItems] = useState<CestaItem[]>([]);
  const [chainPrices, setChainPrices] = useState<ChainPrice[]>([]);
  const [chains, setChains] = useState<Chain[]>([]);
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
            .select('id, name, short_name, color')
            .eq('enabled', true)
            .order('stores', { ascending: false })
            .limit(8),
        ]);

        if (itemsRes.error) throw new Error(itemsRes.error.message);
        if (pricesRes.error) throw new Error(pricesRes.error.message);
        if (chainsRes.error) throw new Error(chainsRes.error.message);

        setItems(itemsRes.data ?? []);
        setChainPrices(pricesRes.data ?? []);
        setChains(chainsRes.data ?? []);
      } catch (e: unknown) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return { items, chainPrices, chains, loading, error };
}

export function computeBasketTotal(
  items: CestaItem[],
  chainPrices: ChainPrice[],
  chainId: string
): { total: number; totalPrevMonth: number; totalPrevYear: number; coverage: number } {
  let total = 0;
  let totalPrevMonth = 0;
  let totalPrevYear = 0;
  let covered = 0;

  for (const item of items) {
    const cp = chainPrices.find((p) => p.item_id === item.id && p.chain_id === chainId);
    if (cp && cp.in_stock) {
      total += cp.price;
      totalPrevMonth += cp.price_prev_month ?? cp.price;
      totalPrevYear += cp.price_prev_year ?? cp.price;
      covered++;
    }
  }

  return {
    total: Math.round(total * 100) / 100,
    totalPrevMonth: Math.round(totalPrevMonth * 100) / 100,
    totalPrevYear: Math.round(totalPrevYear * 100) / 100,
    coverage: items.length > 0 ? Math.round((covered / items.length) * 100) : 0,
  };
}

export function inflationPct(current: number, previous: number): number {
  if (!previous || previous === 0) return 0;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

interface InflationBadgeProps {
  pct: number;
  label: string;
}

export function InflationBadge({ pct, label }: InflationBadgeProps) {
  const isUp = pct > 0.1;
  const isDown = pct < -0.1;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
        isUp
          ? 'bg-danger/10 text-danger'
          : isDown
          ? 'bg-success/10 text-success' :'bg-muted text-muted-foreground'
      }`}
    >
      {isUp ? <TrendingUp size={10} /> : isDown ? <TrendingDown size={10} /> : <Minus size={10} />}
      {pct > 0 ? '+' : ''}{pct.toFixed(2)}% {label}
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

export { ShoppingBasket };

function CestaItem(...args: any[]): any {
  // eslint-disable-next-line no-console
  console.warn('Placeholder: CestaItem is not implemented yet.', args);
  return null;
}

export { CestaItem };
function ChainPrice(...args: any[]): any {
  // eslint-disable-next-line no-console
  console.warn('Placeholder: ChainPrice is not implemented yet.', args);
  return null;
}

export { ChainPrice };
function Chain(...args: any[]): any {
  // eslint-disable-next-line no-console
  console.warn('Placeholder: Chain is not implemented yet.', args);
  return null;
}

export { Chain };