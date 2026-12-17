'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { buildComparison } from '@/lib/cestaComparison';
import type { BudgetItem, BudgetPrice } from '@/lib/budgetPlanner';

export interface BudgetChain {
  id: string;
  name: string;
  short_name: string | null;
  color: string | null;
  stores: number | null;
}

export interface BudgetData {
  items: BudgetItem[];
  prices: BudgetPrice[];
  chains: BudgetChain[];
  /** redes comparáveis (mesmo critério da Cesta Básica) */
  chainIds: string[];
  /** itens que TODAS as redes comparadas têm: única base justa para somar */
  commonItemIds: string[];
  /** redes unidas por terem preços idênticos (duplicatas do catálogo) */
  mergedNames: string[];
  /** itens da cesta DIEESE com preço real em alguma rede */
  itemsWithPrice: number;
  loading: boolean;
  error: string | null;
}

const EMPTY: BudgetData = {
  items: [],
  prices: [],
  chains: [],
  chainIds: [],
  commonItemIds: [],
  mergedNames: [],
  itemsWithPrice: 0,
  loading: true,
  error: null,
};

/** Carrega a cesta uma única vez para a página inteira (antes: cada componente buscava e cortava em 8 redes). */
export function useBudgetData(): BudgetData {
  const [data, setData] = useState<BudgetData>(EMPTY);

  useEffect(() => {
    let alive = true;
    async function load() {
      const supabase = createClient();
      try {
        const [itemsRes, pricesRes, chainsRes] = await Promise.all([
          supabase
            .from('cesta_basica_items')
            .select('id, name, category, unit, quantity, sort_order')
            .order('sort_order'),
          supabase
            .from('cesta_basica_chain_prices')
            .select('item_id, chain_id, price, in_stock')
            .range(0, 999),
          supabase
            .from('supermarket_chains')
            .select('id, name, short_name, color, stores')
            .eq('enabled', true),
        ]);
        if (itemsRes.error) throw new Error(itemsRes.error.message);
        if (pricesRes.error) throw new Error(pricesRes.error.message);
        if (chainsRes.error) throw new Error(chainsRes.error.message);
        const items = (itemsRes.data ?? []).map((i) => ({ ...i, quantity: Number(i.quantity) }));
        const prices = (pricesRes.data ?? []).map((p) => ({ ...p, price: Number(p.price) }));
        const chains = chainsRes.data ?? [];
        const stores = Object.fromEntries(chains.map((c) => [c.id, Number(c.stores ?? 0)]));
        const cmp = buildComparison(prices, stores);
        const byId = new Map(chains.map((c) => [c.id, c]));
        const mergedNames = Object.keys(cmp.mergedInto).map(
          (id) => byId.get(id)?.short_name ?? byId.get(id)?.name ?? id
        );
        if (alive)
          setData({
            items,
            prices,
            chains,
            chainIds: cmp.chainIds,
            commonItemIds: cmp.commonItemIds,
            mergedNames,
            itemsWithPrice: new Set(prices.filter((p) => p.in_stock).map((p) => p.item_id)).size,
            loading: false,
            error: null,
          });
      } catch (e) {
        if (alive) setData({ ...EMPTY, loading: false, error: (e as Error).message });
      }
    }
    load();
    return () => {
      alive = false;
    };
  }, []);

  return data;
}
