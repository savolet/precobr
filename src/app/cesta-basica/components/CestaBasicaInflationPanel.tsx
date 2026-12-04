'use client';

import React, { useMemo } from 'react';
import {
  useCestaBasicaData,
  computeBasketTotal,
  inflationPct,
  InflationBadge,
  LoadingSkeleton,
  ErrorState,
} from './cestaBasicaUtils';
import { ShoppingCart } from 'lucide-react';

export default function CestaBasicaInflationPanel() {
  const { items, comparableItems, chainPrices, chains, loading, error } = useCestaBasicaData();

  const chainTotals = useMemo(() => {
    return chains
      ?.map((chain) => {
        const totals = computeBasketTotal(comparableItems, chainPrices, chain?.id, items.length);
        return {
          ...chain,
          ...totals,
          monthlyInflation: totals?.monthlyPct,
          annualInflation: totals?.annualPct,
        };
      })
      ?.filter((c) => c?.total > 0)
      ?.sort((a, b) => a?.total - b?.total);
  }, [items, comparableItems, chainPrices, chains]);

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} />;
  if (!chainTotals?.length) return null;

  const cheapest = chainTotals?.[0];
  const mostExpensive = chainTotals?.[chainTotals?.length - 1];
  const avgTotal = chainTotals?.reduce((s, c) => s + c?.total, 0) / chainTotals?.length;
  const mean = (vals: (number | null)[]): number | null => {
    const v = vals.filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const avgMonthly = mean(chainTotals.map((c) => c.monthlyInflation));
  const avgAnnual = mean(chainTotals.map((c) => c.annualInflation));
  const spread = mostExpensive?.total - cheapest?.total;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Cheapest chain */}
      <div className="card p-4 border-l-4" style={{ borderLeftColor: cheapest?.color }}>
        <p className="metric-label mb-1">Mais Barata</p>
        <p className="text-xl font-bold text-foreground tabular-nums">
          R$ {cheapest?.total?.toFixed(2)}
        </p>
        <p className="text-sm font-medium text-foreground mt-0.5">{cheapest?.name}</p>
        <div className="flex gap-1.5 mt-2 flex-wrap">
          <InflationBadge pct={cheapest?.monthlyInflation} label="mês" />
          <InflationBadge pct={cheapest?.annualInflation} label="ano" />
        </div>
      </div>

      {/* Average */}
      <div className="card p-4">
        <p className="metric-label mb-1">Média das Redes</p>
        <p className="text-xl font-bold text-foreground tabular-nums">R$ {avgTotal?.toFixed(2)}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {chainTotals?.length} redes comparadas
        </p>
        <div className="flex gap-1.5 mt-2 flex-wrap">
          <InflationBadge pct={avgMonthly} label="mês" />
          <InflationBadge pct={avgAnnual} label="ano" />
        </div>
      </div>

      {/* Most expensive */}
      <div className="card p-4 border-l-4 border-l-danger/40">
        <p className="metric-label mb-1">Mais Cara</p>
        <p className="text-xl font-bold text-foreground tabular-nums">
          R$ {mostExpensive?.total?.toFixed(2)}
        </p>
        <p className="text-sm font-medium text-foreground mt-0.5">{mostExpensive?.name}</p>
        <div className="flex gap-1.5 mt-2 flex-wrap">
          <InflationBadge pct={mostExpensive?.monthlyInflation} label="mês" />
          <InflationBadge pct={mostExpensive?.annualInflation} label="ano" />
        </div>
      </div>

      {/* Price spread */}
      <div className="card p-4">
        <p className="metric-label mb-1">Diferença Máxima</p>
        <p className="text-xl font-bold text-accent tabular-nums">R$ {spread?.toFixed(2)}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {((spread / cheapest?.total) * 100)?.toFixed(1)}% mais caro na {mostExpensive?.short_name}
        </p>
        <div className="flex items-center gap-1.5 mt-2">
          <ShoppingCart size={12} className="text-muted-foreground" />
          <span className="text-xs text-muted-foreground">vs. {cheapest?.short_name}</span>
        </div>
      </div>
    </div>
  );
}
