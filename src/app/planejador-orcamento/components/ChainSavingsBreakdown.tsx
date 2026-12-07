'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TrendingDown, BarChart3, AlertTriangle } from 'lucide-react';
import { CestaItem, ChainPrice, Chain } from '@/app/cesta-basica/components/cestaBasicaUtils';

import { formatBRL } from '@/lib/formatBRL';
interface CategorySavings {
  category: string;
  bestChainName: string;
  bestPrice: number;
  worstPrice: number;
  savings: number;
  itemCount: number;
}

interface Props {
  budget: number;
}

function LoadingSkeleton() {
  return (
    <div className="card p-5 animate-pulse space-y-3">
      <div className="h-5 bg-muted rounded w-1/3" />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-10 bg-muted rounded-lg" />
      ))}
    </div>
  );
}

export default function ChainSavingsBreakdown({ budget }: Props) {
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

  if (loading) return <LoadingSkeleton />;

  if (error) {
    return (
      <div role="alert" className="card p-5 flex items-center gap-3 text-danger">
        <AlertTriangle size={16} />
        <span className="text-sm">Erro: {error}</span>
      </div>
    );
  }

  // Build category-level savings: for each category, find which chain is cheapest
  const categories = Array.from(new Set(items.map((i) => i.category))).filter(Boolean);

  const categorySavings: CategorySavings[] = categories
    .map((cat) => {
      const catItems = items.filter((i) => i.category === cat);

      let bestChainName = '';
      let bestPrice = Infinity;
      let worstPrice = 0;

      // Compare chains only on the same footing: a chain that prices fewer items of the category has a lower sum
      // for the wrong reason, so only chains with the best coverage take part in the comparison.
      const perChain = chains.map((chain) => {
        let catTotal = 0;
        let covered = 0;
        for (const item of catItems) {
          const cp = chainPrices.find(
            (p) => p.item_id === item.id && p.chain_id === chain.id && p.in_stock
          );
          if (cp) {
            catTotal += cp.price;
            covered++;
          }
        }
        return { chain, catTotal, covered };
      });
      const maxCovered = Math.max(0, ...perChain.map((c) => c.covered));

      for (const { chain, catTotal, covered } of perChain) {
        if (covered === 0 || covered < maxCovered) continue;
        if (catTotal < bestPrice) {
          bestPrice = catTotal;
          bestChainName = chain.short_name || chain.name;
        }
        if (catTotal > worstPrice) worstPrice = catTotal;
      }

      return {
        category: cat,
        bestChainName,
        bestPrice: bestPrice === Infinity ? 0 : bestPrice,
        worstPrice,
        savings: worstPrice - (bestPrice === Infinity ? 0 : bestPrice),
        itemCount: catItems.length,
      };
    })
    .filter((c) => c.bestPrice > 0)
    .sort((a, b) => b.savings - a.savings);

  // Compute total potential savings
  const totalSavings = categorySavings.reduce((acc, c) => acc + c.savings, 0);
  const pctSavings = budget > 0 ? (totalSavings / budget) * 100 : 0;

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Economia por Categoria</h2>
        </div>
        {totalSavings > 0 && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/20">
            <TrendingDown size={12} className="text-success" />
            <span className="text-xs font-semibold text-success">
              Até {formatBRL(totalSavings)} de economia ({pctSavings.toFixed(1)}% do orçamento)
            </span>
          </div>
        )}
      </div>

      <div className="p-5">
        {categorySavings.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Sem dados suficientes para análise por categoria.
          </p>
        ) : (
          <div className="space-y-2.5">
            {/* Header row */}
            <div className="grid grid-cols-12 gap-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              <div className="col-span-3">Categoria</div>
              <div className="col-span-2 text-right">Menor Preço</div>
              <div className="col-span-2 text-right">Maior Preço</div>
              <div className="col-span-3">Melhor Rede</div>
              <div className="col-span-2 text-right">Economia</div>
            </div>

            {categorySavings.map((cat) => {
              const savingsPct = cat.worstPrice > 0 ? (cat.savings / cat.worstPrice) * 100 : 0;
              return (
                <div
                  key={cat.category}
                  className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors"
                >
                  <div className="col-span-3">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {cat.category}
                    </span>
                    <span className="text-xs text-muted-foreground">{cat.itemCount} itens</span>
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="text-sm font-semibold tabular-nums text-success">
                      {formatBRL(cat.bestPrice)}
                    </span>
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="text-sm font-semibold tabular-nums text-danger">
                      {formatBRL(cat.worstPrice)}
                    </span>
                  </div>
                  <div className="col-span-3">
                    <span className="text-xs font-medium text-foreground bg-muted px-2 py-0.5 rounded-full">
                      {cat.bestChainName}
                    </span>
                  </div>
                  <div className="col-span-2 text-right">
                    {cat.savings > 0 ? (
                      <div>
                        <span className="text-sm font-bold tabular-nums text-success">
                          {formatBRL(cat.savings)}
                        </span>
                        <div className="text-xs text-muted-foreground">
                          {savingsPct.toFixed(0)}% menos
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tip */}
        <div className="mt-4 rounded-xl border border-accent/20 bg-accent/5 p-3.5">
          <p className="text-xs font-semibold text-accent mb-1">💡 Dica de Otimização</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Para maximizar seu orçamento de{' '}
            <strong className="text-foreground">
              R$ {budget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </strong>
            , compre cada categoria na rede mais barata indicada acima. A economia potencial total é
            de <strong className="text-success">{formatBRL(totalSavings)}</strong> em relação a
            comprar tudo na rede mais cara.
          </p>
        </div>
      </div>
    </div>
  );
}
