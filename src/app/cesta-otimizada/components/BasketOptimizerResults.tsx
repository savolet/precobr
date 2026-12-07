'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Trophy,
  GitBranch,
  AlertTriangle,
  TrendingDown,
  Store,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ShoppingListItem } from '../page';
import SavingsBreakdownTable from './SavingsBreakdownTable';

import { formatBRL } from '@/lib/formatBRL';
interface ChainData {
  id: string;
  name: string;
  short_name: string;
  color: string;
}

interface PriceRow {
  item_id: string;
  chain_id: string;
  price: number;
  in_stock: boolean;
}

interface SingleChainResult {
  chain: ChainData;
  total: number;
  coveredItems: number;
  totalItems: number;
  rank: number;
  savings: number; // vs worst
  itemBreakdown: { name: string; price: number; qty: number; subtotal: number }[];
}

interface MultiChainAllocation {
  itemId: string;
  itemName: string;
  qty: number;
  chainId: string;
  chainName: string;
  chainColor: string;
  price: number;
  subtotal: number;
  singleBestPrice: number; // best single-chain price for this item
  saving: number; // vs best single chain total
}

interface MultiChainResult {
  total: number;
  chainsUsed: string[];
  allocations: MultiChainAllocation[];
  savingsVsBestSingle: number;
  savingsPct: number;
}

interface Props {
  shoppingList: ShoppingListItem[];
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      {[1, 2].map((i) => (
        <div key={i} className="card p-5 animate-pulse space-y-3">
          <div className="h-5 bg-muted rounded w-1/3" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, j) => (
              <div key={j} className="h-24 bg-muted rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BasketOptimizerResults({ shoppingList }: Props) {
  const [chains, setChains] = useState<ChainData[]>([]);
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllChains, setShowAllChains] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      try {
        const itemIds = shoppingList.map((i) => i.itemId);
        const [chainsRes, pricesRes] = await Promise.all([
          supabase
            .from('supermarket_chains')
            .select('id, name, short_name, color')
            .eq('enabled', true)
            .order('stores', { ascending: false })
            .limit(10),
          supabase
            .from('cesta_basica_chain_prices')
            .select('item_id, chain_id, price, in_stock')
            .in('item_id', itemIds),
        ]);
        if (chainsRes.error) throw new Error(chainsRes.error.message);
        if (pricesRes.error) throw new Error(pricesRes.error.message);
        setChains(chainsRes.data ?? []);
        setPrices(pricesRes.data ?? []);
      } catch (e: unknown) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [shoppingList]);

  if (loading) return <LoadingSkeleton />;

  if (error) {
    return (
      <div role="alert" className="card p-5 flex items-center gap-3 text-danger">
        <AlertTriangle size={16} />
        <span className="text-sm">Erro ao carregar preços: {error}</span>
      </div>
    );
  }

  // ── Build single-chain results ──────────────────────────────────────────────
  const singleChainResults: SingleChainResult[] = chains
    .map((chain) => {
      let total = 0;
      let coveredItems = 0;
      const itemBreakdown: SingleChainResult['itemBreakdown'] = [];

      for (const item of shoppingList) {
        const cp = prices.find(
          (p) => p.item_id === item.itemId && p.chain_id === chain.id && p.in_stock
        );
        if (cp) {
          const subtotal = cp.price * item.quantity;
          total += subtotal;
          coveredItems++;
          itemBreakdown.push({
            name: item.name,
            price: cp.price,
            qty: item.quantity,
            subtotal,
          });
        }
      }

      return {
        chain,
        total: Math.round(total * 100) / 100,
        coveredItems,
        totalItems: shoppingList.length,
        rank: 0,
        savings: 0,
        itemBreakdown,
      };
    })
    .filter((r) => r.coveredItems > 0)
    .sort((a, b) => {
      // Primary: more coverage; secondary: lower total
      if (b.coveredItems !== a.coveredItems) return b.coveredItems - a.coveredItems;
      return a.total - b.total;
    });

  // Assign ranks and savings
  if (singleChainResults.length > 0) {
    const worstTotal = Math.max(...singleChainResults.map((r) => r.total));
    singleChainResults.forEach((r, i) => {
      r.rank = i + 1;
      r.savings = Math.round((worstTotal - r.total) * 100) / 100;
    });
  }

  const bestSingle = singleChainResults[0];

  // ── Build multi-chain (item-level cheapest) result ─────────────────────────
  const multiAllocations: MultiChainAllocation[] = [];
  let multiTotal = 0;

  for (const item of shoppingList) {
    // Find cheapest in-stock price across all chains
    const available = prices
      .filter((p) => p.item_id === item.itemId && p.in_stock)
      .map((p) => {
        const chain = chains.find((c) => c.id === p.chain_id);
        return chain ? { chain, price: p.price } : null;
      })
      .filter(Boolean) as { chain: ChainData; price: number }[];

    if (available.length === 0) continue;

    available.sort((a, b) => a.price - b.price);
    const cheapest = available[0];
    const subtotal = cheapest.price * item.quantity;
    multiTotal += subtotal;

    // Best single-chain price for this item (from best single chain)
    const singlePrice = bestSingle
      ? (prices.find(
          (p) => p.item_id === item.itemId && p.chain_id === bestSingle.chain.id && p.in_stock
        )?.price ?? cheapest.price)
      : cheapest.price;

    multiAllocations.push({
      itemId: item.itemId,
      itemName: item.name,
      qty: item.quantity,
      chainId: cheapest.chain.id,
      chainName: cheapest.chain.short_name || cheapest.chain.name,
      chainColor: cheapest.chain.color,
      price: cheapest.price,
      subtotal: Math.round(subtotal * 100) / 100,
      singleBestPrice: singlePrice,
      saving: Math.round((singlePrice - cheapest.price) * item.quantity * 100) / 100,
    });
  }

  multiTotal = Math.round(multiTotal * 100) / 100;
  const chainsUsed = Array.from(new Set(multiAllocations.map((a) => a.chainName)));
  const savingsVsBestSingle = bestSingle
    ? Math.round((bestSingle.total - multiTotal) * 100) / 100
    : 0;
  const savingsPct =
    bestSingle && bestSingle.total > 0
      ? Math.round((savingsVsBestSingle / bestSingle.total) * 10000) / 100
      : 0;

  const multiChainResult: MultiChainResult = {
    total: multiTotal,
    chainsUsed,
    allocations: multiAllocations,
    savingsVsBestSingle,
    savingsPct,
  };

  const displayedChains = showAllChains ? singleChainResults : singleChainResults.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* ── Winner banner ─────────────────────────────────────────────────── */}
      {bestSingle && (
        <div className="card overflow-hidden border-success/30">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <Trophy size={15} className="text-accent" />
            <h2 className="text-sm font-semibold text-foreground">Melhor Rede Única</h2>
            {savingsVsBestSingle > 0 && (
              <span className="ml-auto text-xs text-muted-foreground">
                Multi-rede economiza mais {formatBRL(savingsVsBestSingle)}
              </span>
            )}
          </div>
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="flex items-center gap-3 flex-1">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: (bestSingle.chain.color || '#6366f1') + '20' }}
                >
                  <Store size={18} style={{ color: bestSingle.chain.color || '#6366f1' }} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-bold text-foreground">
                      {bestSingle.chain.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-success/10 text-success text-xs font-bold border border-success/20">
                      #1 Mais Barata
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {bestSingle.coveredItems} de {bestSingle.totalItems} itens disponíveis
                  </p>
                </div>
              </div>

              <div className="flex gap-6 shrink-0">
                <div className="text-center">
                  <div className="text-2xl font-bold tabular-nums text-foreground">
                    {formatBRL(bestSingle.total)}
                  </div>
                  <div className="text-xs text-muted-foreground">total da lista</div>
                </div>
                {bestSingle.savings > 0 && (
                  <div className="text-center">
                    <div className="text-2xl font-bold tabular-nums text-success">
                      {formatBRL(bestSingle.savings)}
                    </div>
                    <div className="text-xs text-muted-foreground">vs. mais cara</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Multi-chain optimal ───────────────────────────────────────────── */}
      {multiChainResult.allocations.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <GitBranch size={15} className="text-accent" />
            <h2 className="text-sm font-semibold text-foreground">
              Estratégia Multi-Rede (Máxima Economia)
            </h2>
            {savingsVsBestSingle > 0 && (
              <div className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/20">
                <TrendingDown size={11} className="text-success" />
                <span className="text-xs font-bold text-success">
                  Economiza {formatBRL(savingsVsBestSingle)} ({savingsPct.toFixed(1)}%) vs. melhor
                  rede única
                </span>
              </div>
            )}
          </div>

          <div className="p-5">
            {/* Summary row */}
            <div className="flex flex-wrap items-center gap-4 mb-5 pb-4 border-b border-border">
              <div>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {formatBRL(multiChainResult.total)}
                </div>
                <div className="text-xs text-muted-foreground">total otimizado</div>
              </div>
              <div>
                <div className="text-sm font-semibold text-foreground">
                  {chainsUsed.length} {chainsUsed.length === 1 ? 'rede' : 'redes'}
                </div>
                <div className="text-xs text-muted-foreground">{chainsUsed.join(', ')}</div>
              </div>
              <div>
                <div className="text-sm font-semibold text-foreground">
                  {multiChainResult.allocations.length} itens
                </div>
                <div className="text-xs text-muted-foreground">alocados ao menor preço</div>
              </div>
            </div>

            {/* Item-level allocation table */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-12 gap-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                <div className="col-span-4">Item</div>
                <div className="col-span-2 text-center">Qtd</div>
                <div className="col-span-3">Comprar em</div>
                <div className="col-span-2 text-right">Subtotal</div>
                <div className="col-span-1 text-right">Eco.</div>
              </div>

              {multiChainResult.allocations.map((alloc) => (
                <div
                  key={alloc.itemId}
                  className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors"
                >
                  <div className="col-span-4">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {alloc.itemName}
                    </span>
                  </div>
                  <div className="col-span-2 text-center">
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {alloc.qty % 1 === 0 ? alloc.qty : alloc.qty.toFixed(1)}×
                    </span>
                  </div>
                  <div className="col-span-3">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: alloc.chainColor || '#6366f1' }}
                      />
                      <span className="text-xs font-semibold text-foreground truncate">
                        {alloc.chainName}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatBRL(alloc.price)}/un
                    </span>
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {formatBRL(alloc.subtotal)}
                    </span>
                  </div>
                  <div className="col-span-1 text-right">
                    {alloc.saving > 0 ? (
                      <span className="text-xs font-bold tabular-nums text-success">
                        -{formatBRL(alloc.saving)}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── All chains comparison ─────────────────────────────────────────── */}
      {singleChainResults.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <Store size={15} className="text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Comparativo por Rede</h2>
            <span className="ml-auto text-xs text-muted-foreground">
              {singleChainResults.length} redes analisadas
            </span>
          </div>

          <div className="p-5">
            <div className="space-y-2">
              {displayedChains.map((result) => {
                const pctVsBest =
                  bestSingle && bestSingle.total > 0
                    ? ((result.total - bestSingle.total) / bestSingle.total) * 100
                    : 0;
                const barWidth =
                  bestSingle && result.total > 0
                    ? Math.min((bestSingle.total / result.total) * 100, 100)
                    : 0;

                return (
                  <div
                    key={result.chain.id}
                    className={`flex items-center gap-4 px-4 py-3 rounded-xl border transition-all ${
                      result.rank === 1
                        ? 'border-success/30 bg-success/5'
                        : 'border-border bg-muted/10 hover:bg-muted/30'
                    }`}
                  >
                    <div className="w-6 text-center shrink-0">
                      <span
                        className={`text-sm font-bold ${
                          result.rank === 1 ? 'text-success' : 'text-muted-foreground'
                        }`}
                      >
                        #{result.rank}
                      </span>
                    </div>

                    <div
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: result.chain.color || '#6366f1' }}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-semibold text-foreground truncate">
                          {result.chain.name}
                        </span>
                        <span className="text-xs text-muted-foreground shrink-0">
                          {result.coveredItems}/{result.totalItems} itens
                        </span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                        <div
                          className="h-1.5 rounded-full transition-all duration-700"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: result.rank === 1 ? '#059669' : '#6366f1',
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums text-foreground">
                        {formatBRL(result.total)}
                      </div>
                      {pctVsBest > 0 && (
                        <div className="text-xs text-danger tabular-nums">
                          +{pctVsBest.toFixed(1)}% mais caro
                        </div>
                      )}
                      {result.rank === 1 && (
                        <div className="text-xs text-success font-semibold">Mais barata</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {singleChainResults.length > 4 && (
              <button
                aria-expanded={showAllChains}
                onClick={() => setShowAllChains((v) => !v)}
                className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
              >
                {showAllChains ? (
                  <>
                    <ChevronUp size={13} /> Mostrar menos
                  </>
                ) : (
                  <>
                    <ChevronDown size={13} /> Ver todas as {singleChainResults.length} redes
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Savings breakdown ─────────────────────────────────────────────── */}
      {singleChainResults.length > 1 && (
        <SavingsBreakdownTable
          shoppingList={shoppingList}
          chains={chains}
          prices={prices}
          bestSingleTotal={bestSingle?.total ?? 0}
          multiTotal={multiChainResult.total}
        />
      )}

      {singleChainResults.length === 0 && (
        <div className="card p-8 text-center">
          <AlertTriangle size={24} className="text-warning mx-auto mb-3" />
          <p className="text-sm font-medium text-foreground mb-1">Nenhum preço encontrado</p>
          <p className="text-xs text-muted-foreground">
            Os itens selecionados não possuem preços cadastrados nas redes disponíveis.
          </p>
        </div>
      )}
    </div>
  );
}
