'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ShoppingCart, CheckCircle, AlertTriangle, Package, Star } from 'lucide-react';
import {
  CestaItem,
  ChainPrice,
  Chain,
  computeBasketTotal,
} from '@/app/cesta-basica/components/cestaBasicaUtils';

import { formatBRL } from '@/lib/formatBRL';
interface OptimizedChain {
  chain: Chain;
  total: number;
  coverage: number;
  savings: number;
  pctOfBudget: number;
  remaining: number;
  itemCount: number;
  isAffordable: boolean;
  isBest: boolean;
}

interface Props {
  budget: number;
}

function LoadingSkeleton() {
  return (
    <div className="card p-5 animate-pulse space-y-4">
      <div className="h-5 bg-muted rounded w-1/3" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-32 bg-muted rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function BasketOptimizationResults({ budget }: Props) {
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
        <span className="text-sm">Erro ao carregar dados: {error}</span>
      </div>
    );
  }

  // Compute per-chain totals and rank them
  const ranked: OptimizedChain[] = chains
    .map((chain) => {
      const { total, totalPrevMonth, coverage } = computeBasketTotal(items, chainPrices, chain.id);
      const savings = totalPrevMonth > 0 ? totalPrevMonth - total : 0;
      const pctOfBudget = budget > 0 ? (total / budget) * 100 : 0;
      const remaining = budget - total;
      const itemCount = chainPrices.filter((p) => p.chain_id === chain.id && p.in_stock).length;
      return {
        chain,
        total,
        coverage,
        savings,
        pctOfBudget,
        remaining,
        itemCount,
        isAffordable: total > 0 && total <= budget,
        isBest: false,
      };
    })
    .filter((c) => c.total > 0)
    // A chain that prices fewer items has a lower sum for the wrong reason, so coverage comes first:
    // chains with full coverage are ranked by price, partial ones follow (and never win "Mais Barata").
    .sort((a, b) => b.coverage - a.coverage || a.total - b.total);

  if (ranked.length > 0) ranked[0].isBest = true;

  const bestChain = ranked[0];
  // Savings are only meaningful between chains that cover the same share of the basket.
  const comparable = ranked.filter((r) => bestChain && r.coverage === bestChain.coverage);
  const worstChain = comparable[comparable.length - 1];
  const maxSavings = bestChain && worstChain ? worstChain.total - bestChain.total : 0;

  return (
    <div className="space-y-4">
      {/* Summary banner */}
      {bestChain && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <Star size={15} className="text-accent" />
            <h2 className="text-sm font-semibold text-foreground">
              Melhor Opção para seu Orçamento
            </h2>
          </div>
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: bestChain.chain.color || '#6366f1' }}
                  />
                  <span className="text-lg font-bold text-foreground">{bestChain.chain.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-success/10 text-success text-xs font-semibold">
                    Mais Barata
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Cesta básica completa com {bestChain.coverage}% de cobertura dos itens
                </p>
              </div>
              <div className="flex gap-6 shrink-0">
                <div className="text-center">
                  <div className="text-2xl font-bold tabular-nums text-foreground">
                    {formatBRL(bestChain.total)}
                  </div>
                  <div className="text-xs text-muted-foreground">custo total</div>
                </div>
                <div className="text-center">
                  <div
                    className={`text-2xl font-bold tabular-nums ${bestChain.isAffordable ? 'text-success' : 'text-danger'}`}
                  >
                    {formatBRL(bestChain.remaining)}
                  </div>
                  <div className="text-xs text-muted-foreground">sobra do orçamento</div>
                </div>
                {maxSavings > 0 && (
                  <div className="text-center">
                    <div className="text-2xl font-bold tabular-nums text-success">
                      {formatBRL(maxSavings)}
                    </div>
                    <div className="text-xs text-muted-foreground">economia vs. mais cara</div>
                  </div>
                )}
              </div>
            </div>

            {/* Budget progress bar */}
            <div className="mt-4">
              <div className="flex justify-between text-xs text-muted-foreground mb-1">
                <span>Comprometido do orçamento</span>
                <span className="font-semibold tabular-nums">
                  {bestChain.pctOfBudget.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden">
                <div
                  className="h-2.5 rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(bestChain.pctOfBudget, 100)}%`,
                    backgroundColor:
                      bestChain.pctOfBudget >= 90
                        ? '#DC2626'
                        : bestChain.pctOfBudget >= 70
                          ? '#D97706'
                          : '#059669',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chain comparison grid */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <ShoppingCart size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Comparativo entre Redes</h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {ranked.length} redes analisadas
          </span>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ranked.map((item, idx) => {
              const pctOfBudget = item.pctOfBudget;
              const barColor = item.isBest
                ? '#059669'
                : pctOfBudget > 100
                  ? '#DC2626'
                  : pctOfBudget > 85
                    ? '#D97706'
                    : '#6366f1';

              return (
                <div
                  key={item.chain.id}
                  className={`rounded-xl border p-4 transition-all ${
                    item.isBest
                      ? 'border-success/40 bg-success/5'
                      : !item.isAffordable
                        ? 'border-danger/30 bg-danger/5'
                        : 'border-border bg-muted/20'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.chain.color || '#6366f1' }}
                      />
                      <span className="text-sm font-semibold text-foreground truncate">
                        {item.chain.short_name || item.chain.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {item.isBest && (
                        <span className="px-1.5 py-0.5 rounded-full bg-success/10 text-success text-xs font-bold">
                          #{idx + 1} ✓
                        </span>
                      )}
                      {!item.isBest && (
                        <span className="text-xs text-muted-foreground font-medium">
                          #{idx + 1}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xl font-bold tabular-nums text-foreground mb-0.5">
                    {formatBRL(item.total)}
                  </div>
                  <div className="text-xs text-muted-foreground mb-3">
                    {item.coverage}% cobertura · {item.itemCount} itens
                  </div>

                  {/* Mini progress bar */}
                  <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden mb-2">
                    <div
                      className="h-1.5 rounded-full"
                      style={{
                        width: `${Math.min(pctOfBudget, 100)}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>

                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">
                      {pctOfBudget.toFixed(1)}% do orçamento
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        item.isAffordable ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {item.isAffordable ? (
                        <>
                          <CheckCircle size={10} className="inline mr-0.5" />
                          sobra {formatBRL(item.remaining)}
                        </>
                      ) : (
                        <>
                          <AlertTriangle size={10} className="inline mr-0.5" />
                          falta {formatBRL(Math.abs(item.remaining))}
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {ranked.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Package size={32} className="text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">
                Nenhuma rede com dados disponíveis no momento.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
