'use client';

import React from 'react';
import { ShoppingCart, AlertTriangle, Package, Star, Info } from 'lucide-react';
import { rankChains, budgetLeft } from '@/lib/budgetPlanner';
import { formatBRL } from '@/lib/formatBRL';
import type { BudgetData } from './useBudgetData';

interface Props {
  budget: number;
  data: BudgetData;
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

export default function BasketOptimizationResults({ budget, data }: Props) {
  const { items, prices, chains, chainIds, commonItemIds, mergedNames, itemsWithPrice } = data;

  if (data.loading) return <LoadingSkeleton />;

  if (data.error) {
    return (
      <div role="alert" className="card p-5 flex items-center gap-3 text-danger">
        <AlertTriangle size={16} />
        <span className="text-sm">Erro ao carregar dados: {data.error}</span>
      </div>
    );
  }

  const ranked = rankChains(items, prices, chainIds, commonItemIds).map((r, i) => {
    const chain = chains.find((c) => c.id === r.chainId);
    return {
      ...r,
      name: chain?.name ?? r.chainId,
      shortName: chain?.short_name ?? chain?.name ?? r.chainId,
      color: chain?.color ?? '#6366f1',
      left: budgetLeft(budget, r.total),
      pct: budget > 0 ? (r.total / budget) * 100 : 0,
      isBest: i === 0,
    };
  });
  const commonItems = items.filter((i) => commonItemIds.includes(i.id));

  // Sem base comum suficiente não há comparação justa: diz isso em vez de inventar um ranking.
  if (ranked.length < 2 || commonItems.length < 3) {
    return (
      <div className="card p-5 flex items-start gap-3 text-sm text-muted-foreground">
        <Info size={16} className="mt-0.5 shrink-0" />
        <span>
          Dados insuficientes para comparar redes: é preciso pelo menos 2 redes com preço dos mesmos
          3 itens da cesta. Hoje há {itemsWithPrice} de {items.length} itens com preço real.
        </span>
      </div>
    );
  }

  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const spread = Math.round((worst.total - best.total) * 100) / 100;

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <Star size={15} className="text-accent" />
          <h2 className="text-sm font-semibold text-foreground">Melhor Opção para seu Orçamento</h2>
        </div>
        <div className="p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: best.color }}
                />
                <span className="text-lg font-bold text-foreground">{best.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-success/10 text-success text-xs font-semibold">
                  Mais Barata
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Custo mensal dos {commonItems.length} itens que todas as redes comparadas têm (
                {commonItems.map((i) => i.name).join(', ')}), nas quantidades da cesta DIEESE.
              </p>
            </div>
            <div className="flex gap-6 shrink-0">
              <div className="text-center">
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {formatBRL(best.total)}
                </div>
                <div className="text-xs text-muted-foreground">custo mensal desses itens</div>
              </div>
              <div className="text-center">
                <div
                  className={`text-2xl font-bold tabular-nums ${best.left >= 0 ? 'text-success' : 'text-danger'}`}
                >
                  {formatBRL(best.left)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {best.left >= 0 ? 'sobra para o resto das compras' : 'falta no orçamento'}
                </div>
              </div>
              {spread > 0 && (
                <div className="text-center">
                  <div className="text-2xl font-bold tabular-nums text-success">
                    {formatBRL(spread)}
                  </div>
                  <div className="text-xs text-muted-foreground">economia vs. a mais cara</div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4">
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span>Parte do orçamento consumida por esses itens</span>
              <span className="font-semibold tabular-nums">{best.pct.toFixed(1)}%</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden">
              <div
                className="h-2.5 rounded-full transition-all duration-700"
                style={{
                  width: `${Math.min(best.pct, 100)}%`,
                  backgroundColor:
                    best.pct >= 90 ? '#DC2626' : best.pct >= 70 ? '#D97706' : '#059669',
                }}
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Cobertura da cesta DIEESE: {itemsWithPrice} de {items.length} itens têm preço real (os
            demais não são coletados), então este valor{' '}
            <strong>não é o custo da cesta inteira</strong>.
          </p>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <ShoppingCart size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Comparativo entre Redes</h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {ranked.length} redes, mesma base de {commonItems.length} itens
          </span>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ranked.map((r, idx) => (
              <div
                key={r.chainId}
                className={`rounded-xl border p-4 transition-all ${
                  r.isBest
                    ? 'border-success/40 bg-success/5'
                    : r.left < 0
                      ? 'border-danger/30 bg-danger/5'
                      : 'border-border bg-muted/20'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.color }}
                    />
                    <span className="text-sm font-semibold text-foreground truncate">
                      {r.shortName}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground font-medium">#{idx + 1}</span>
                </div>
                <div className="text-xl font-bold tabular-nums text-foreground">
                  {formatBRL(r.total)}
                </div>
                <div className="text-xs text-muted-foreground mb-2">
                  {r.pct.toFixed(1)}% do orçamento ·{' '}
                  {r.isBest
                    ? 'mais barata'
                    : `+${formatBRL(r.total - best.total)} que a mais barata`}
                </div>
                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-1.5 rounded-full"
                    style={{
                      width: `${Math.min(r.pct, 100)}%`,
                      backgroundColor: r.isBest ? '#059669' : r.pct > 100 ? '#DC2626' : '#6366f1',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <Package size={13} className="mt-0.5 shrink-0" />
            <span>
              Preço × quantidade mensal DIEESE ÷ tamanho-base do preço (café 500 g, óleo 900 ml,
              manteiga 200 g; demais por kg ou L). Só entram itens que todas as redes têm; rede com
              menos itens não aparece como mais barata por ter menos o que somar.
              {mergedNames.length > 0 &&
                ` Redes com preços idênticos foram unidas: ${mergedNames.join(', ')}.`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
