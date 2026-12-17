'use client';

import React from 'react';
import { TrendingDown, BarChart3 } from 'lucide-react';
import { itemSavings } from '@/lib/budgetPlanner';
import { formatBRL } from '@/lib/formatBRL';
import type { BudgetData } from './useBudgetData';

interface Props {
  budget: number;
  data: BudgetData;
}

export default function ChainSavingsBreakdown({ budget, data }: Props) {
  if (data.loading || data.error) return null;
  const rows = itemSavings(data.items, data.prices, data.chainIds);
  const total = Math.round(rows.reduce((s, r) => s + r.monthlySavingVsMean, 0) * 100) / 100;
  const pct = budget > 0 ? (total / budget) * 100 : 0;
  const chainName = (id: string) => {
    const c = data.chains.find((x) => x.id === id);
    return c?.short_name || c?.name || id;
  };

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Economia por Item</h2>
        </div>
        {total > 0 && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/20">
            <TrendingDown size={12} className="text-success" />
            <span className="text-xs font-semibold text-success">
              Até {formatBRL(total)}/mês ({pct.toFixed(1)}% do orçamento)
            </span>
          </div>
        )}
      </div>
      <div className="p-5">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Dados insuficientes: nenhum item tem preço em 2 ou mais redes comparáveis.
          </p>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-12 gap-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              <div className="col-span-3">Item</div>
              <div className="col-span-2 text-right">Menor preço</div>
              <div className="col-span-2 text-right">Maior preço</div>
              <div className="col-span-3">Melhor rede</div>
              <div className="col-span-2 text-right">Economia/mês</div>
            </div>
            {rows.map((r) => (
              <div
                key={r.item.id}
                className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 rounded-lg bg-muted/20"
              >
                <div className="col-span-3">
                  <span className="text-sm font-medium text-foreground truncate block">
                    {r.item.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.item.quantity.toLocaleString('pt-BR')} {r.item.unit}/mês · {r.chains} redes
                  </span>
                </div>
                <div className="col-span-2 text-right text-sm font-semibold tabular-nums text-success">
                  {formatBRL(r.bestPrice)}
                </div>
                <div className="col-span-2 text-right text-sm font-semibold tabular-nums text-danger">
                  {formatBRL(r.worstPrice)}
                </div>
                <div className="col-span-3">
                  <span className="text-xs font-medium text-foreground bg-muted px-2 py-0.5 rounded-full">
                    {chainName(r.bestChainId)}
                  </span>
                </div>
                <div className="col-span-2 text-right">
                  {r.monthlySavingVsMean > 0 ? (
                    <span className="text-sm font-bold tabular-nums text-success">
                      {formatBRL(r.monthlySavingVsMean)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground leading-relaxed">
          Economia = (preço médio entre as redes − menor preço) × quantidade mensal do item, ou
          seja, quanto se poupa comprando cada item na rede mais barata em vez de numa rede de preço
          médio. Preços por kg, L ou tamanho-base (café 500 g, óleo 900 ml, manteiga 200 g).
        </p>
      </div>
    </div>
  );
}
