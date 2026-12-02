'use client';

import React, { useState } from 'react';
import { formatBRL } from '@/lib/formatBRL';
import { BarChart3, TrendingDown, ChevronDown, ChevronUp } from 'lucide-react';
import { ShoppingListItem } from '../page';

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

interface Props {
  shoppingList: ShoppingListItem[];
  chains: ChainData[];
  prices: PriceRow[];
  bestSingleTotal: number;
  multiTotal: number;
}

interface ItemSavingStep {
  step: number;
  itemName: string;
  category: string;
  unit: string;
  qty: number;
  prices: { chainName: string; chainColor: string; price: number; subtotal: number }[];
  cheapestChainName: string;
  cheapestPrice: number;
  mostExpensivePrice: number;
  savingPerUnit: number;
  savingTotal: number;
}

export default function SavingsBreakdownTable({
  shoppingList,
  chains,
  prices,
  bestSingleTotal,
  multiTotal,
}: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  // Build per-item savings steps
  const steps: ItemSavingStep[] = shoppingList
    .map((item, idx) => {
      const itemPrices = chains
        .map((chain) => {
          const cp = prices.find(
            (p) => p.item_id === item.itemId && p.chain_id === chain.id && p.in_stock
          );
          if (!cp) return null;
          return {
            chainName: chain.short_name || chain.name,
            chainColor: chain.color,
            price: cp.price,
            subtotal: Math.round(cp.price * item.quantity * 100) / 100,
          };
        })
        .filter(Boolean) as {
        chainName: string;
        chainColor: string;
        price: number;
        subtotal: number;
      }[];

      if (itemPrices.length === 0) return null;

      itemPrices.sort((a, b) => a.price - b.price);
      const cheapest = itemPrices[0];
      const mostExpensive = itemPrices[itemPrices.length - 1];
      const savingPerUnit = mostExpensive.price - cheapest.price;
      const savingTotal = Math.round(savingPerUnit * item.quantity * 100) / 100;

      return {
        step: idx + 1,
        itemName: item.name,
        category: item.category,
        unit: item.unit,
        qty: item.quantity,
        prices: itemPrices,
        cheapestChainName: cheapest.chainName,
        cheapestPrice: cheapest.price,
        mostExpensivePrice: mostExpensive.price,
        savingPerUnit,
        savingTotal,
      };
    })
    .filter(Boolean) as ItemSavingStep[];

  const totalPotentialSaving = steps.reduce((acc, s) => acc + s.savingTotal, 0);
  const multiVsSingle = Math.round((bestSingleTotal - multiTotal) * 100) / 100;

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">
            Detalhamento de Economias por Item
          </h2>
        </div>
        {totalPotentialSaving > 0 && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/20">
            <TrendingDown size={11} className="text-success" />
            <span className="text-xs font-bold text-success">
              Até {formatBRL(totalPotentialSaving)} de diferença entre redes
            </span>
          </div>
        )}
      </div>

      <div className="p-5">
        {/* Summary strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 pb-4 border-b border-border">
          <div className="rounded-xl bg-muted/30 border border-border p-3.5 text-center">
            <div className="text-lg font-bold tabular-nums text-foreground">
              {formatBRL(bestSingleTotal)}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">Melhor rede única</div>
          </div>
          <div className="rounded-xl bg-success/5 border border-success/20 p-3.5 text-center">
            <div className="text-lg font-bold tabular-nums text-success">
              {formatBRL(multiTotal)}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">Estratégia multi-rede</div>
          </div>
          <div className="rounded-xl bg-accent/5 border border-accent/20 p-3.5 text-center">
            <div className="text-lg font-bold tabular-nums text-accent">
              {multiVsSingle > 0 ? formatBRL(multiVsSingle) : formatBRL(0)}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Economia adicional multi-rede
            </div>
          </div>
        </div>

        {/* Step-by-step breakdown */}
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            <div className="col-span-1">#</div>
            <div className="col-span-4">Item</div>
            <div className="col-span-3">Mais Barato</div>
            <div className="col-span-2 text-right">Menor Preço</div>
            <div className="col-span-2 text-right">Economia</div>
          </div>

          {steps.map((step) => {
            const isExpanded = expanded === step.itemName;
            const hasDiff = step.savingTotal > 0;

            return (
              <div key={step.itemName} className="rounded-lg border border-border overflow-hidden">
                <button
                  onClick={() => setExpanded(isExpanded ? null : step.itemName)}
                  className="w-full grid grid-cols-12 gap-2 items-center px-3 py-2.5 bg-muted/10 hover:bg-muted/30 transition-colors text-left"
                >
                  <div className="col-span-1">
                    <span className="text-xs font-bold text-muted-foreground">{step.step}</span>
                  </div>
                  <div className="col-span-4">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {step.itemName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {step.qty % 1 === 0 ? step.qty : step.qty.toFixed(1)} {step.unit}
                    </span>
                  </div>
                  <div className="col-span-3">
                    <span className="text-xs font-semibold text-foreground bg-muted px-2 py-0.5 rounded-full">
                      {step.cheapestChainName}
                    </span>
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="text-sm font-bold tabular-nums text-success">
                      {formatBRL(step.cheapestPrice)}
                    </span>
                  </div>
                  <div className="col-span-2 text-right flex items-center justify-end gap-1">
                    {hasDiff ? (
                      <span className="text-sm font-bold tabular-nums text-success">
                        R$ {step.savingTotal.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                    {step.prices.length > 1 &&
                      (isExpanded ? (
                        <ChevronUp size={12} className="text-muted-foreground" />
                      ) : (
                        <ChevronDown size={12} className="text-muted-foreground" />
                      ))}
                  </div>
                </button>

                {/* Expanded: all chain prices for this item */}
                {isExpanded && step.prices.length > 1 && (
                  <div className="border-t border-border bg-background px-3 py-2 space-y-1">
                    {step.prices.map((cp, i) => {
                      const isCheapest = i === 0;
                      const diff = cp.price - step.cheapestPrice;
                      return (
                        <div
                          key={cp.chainName}
                          className={`flex items-center justify-between py-1.5 px-2 rounded-lg ${
                            isCheapest ? 'bg-success/5 border border-success/20' : 'bg-muted/20'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cp.chainColor || '#6366f1' }}
                            />
                            <span className="text-xs font-medium text-foreground">
                              {cp.chainName}
                            </span>
                            {isCheapest && (
                              <span className="text-xs text-success font-bold">✓ Mais barato</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs tabular-nums text-muted-foreground">
                              R$ {cp.price.toFixed(2)}/un
                            </span>
                            <span className="text-xs font-semibold tabular-nums text-foreground">
                              R$ {cp.subtotal.toFixed(2)}
                            </span>
                            {diff > 0 && (
                              <span className="text-xs text-danger tabular-nums">
                                +R$ {diff.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Tip */}
        <div className="mt-4 rounded-xl border border-accent/20 bg-accent/5 p-3.5">
          <p className="text-xs font-semibold text-accent mb-1">💡 Como usar este detalhamento</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Clique em cada item para ver os preços em todas as redes. A coluna{' '}
            <strong className="text-foreground">Economia</strong> mostra quanto você poupa comprando
            aquele item na rede mais barata em vez da mais cara. Some todas as economias para obter
            o potencial máximo da estratégia multi-rede.
          </p>
        </div>
      </div>
    </div>
  );
}
