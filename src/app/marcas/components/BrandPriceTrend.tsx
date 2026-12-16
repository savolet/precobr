'use client';

import React from 'react';
import { formatSignedPct } from '@/lib/formatPct';
import { TrendingUp, TrendingDown, Minus, X } from 'lucide-react';
import { buildFullProductName, buildPriceContext } from '@/lib/priceContext';

interface BrandDetail {
  brand: string;
  product_count: number;
  avg_price: number;
  avg_weekly_change: number | null;
  avg_monthly_change: number | null;
  avg_yearly_change: number | null;
  product_names: string[];
  product_prices: number[];
  product_weekly_changes: (number | null)[];
  categories: string[];
}

interface BrandPriceTrendProps {
  brand: BrandDetail | null;
  allBrands: BrandDetail[];
  onClose: () => void;
}

function TrendBadge({ value, label }: { value: number | null; label: string }) {
  if (value === null) {
    return (
      <div className="flex flex-col items-center px-3 py-2 rounded-lg text-muted-foreground bg-muted">
        <div className="flex items-center gap-1 text-xs font-bold">—</div>
        <span className="text-xs opacity-70 mt-0.5">{label} (sem dados)</span>
      </div>
    );
  }
  const color =
    value > 2
      ? 'text-danger bg-danger/10'
      : value < -0.5
        ? 'text-success bg-success/10'
        : 'text-muted-foreground bg-muted';
  const Icon = value > 1 ? TrendingUp : value < -0.5 ? TrendingDown : Minus;
  return (
    <div className={`flex flex-col items-center px-3 py-2 rounded-lg ${color}`}>
      <div className="flex items-center gap-1 text-xs font-bold">
        <Icon size={12} />
        {value >= 0 ? '+' : ''}
        {value.toFixed(1)}%
      </div>
      <span className="text-xs opacity-70 mt-0.5">{label}</span>
    </div>
  );
}

export default function BrandPriceTrend({ brand, allBrands, onClose }: BrandPriceTrendProps) {
  if (!brand) {
    // Show top 3 most inflationary brands as a teaser
    const top3 = [...allBrands]
      .filter((b) => b.avg_monthly_change !== null && b.avg_monthly_change !== undefined)
      .sort((a, b) => (b.avg_monthly_change ?? 0) - (a.avg_monthly_change ?? 0))
      .slice(0, 3);

    return (
      <div className="bg-card border border-border rounded-xl p-5 flex flex-col items-center justify-center min-h-[200px] text-center">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center mb-3">
          <TrendingUp size={20} className="text-primary" />
        </div>
        <p className="text-sm font-medium text-foreground mb-1">Selecione uma marca</p>
        <p className="text-xs text-muted-foreground mb-4">
          Clique em uma linha da tabela para ver detalhes de preço
        </p>
        {top3.length > 0 && (
          <div className="w-full space-y-2">
            <p className="text-xs font-medium text-muted-foreground mb-2">
              Maior variação em 30 dias:
            </p>
            {top3.map((b) => (
              <div
                key={b.brand}
                className="flex items-center justify-between bg-muted/40 rounded-lg px-3 py-2"
              >
                <span className="text-xs font-medium text-foreground">{b.brand}</span>
                <span className="text-xs font-bold text-danger">
                  {formatSignedPct(b.avg_monthly_change ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const maxPrice = Math.max(...(brand.product_prices ?? [1]));

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
              <span className="text-xs font-bold text-primary">{brand.brand.charAt(0)}</span>
            </div>
            <h2 className="text-sm font-semibold text-foreground">{brand.brand}</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            {brand.product_count} produto{brand.product_count !== 1 ? 's' : ''} •{' '}
            {(brand.categories ?? []).join(', ')}
          </p>
        </div>
        <button
          type="button"
          aria-label="Fechar detalhes da marca"
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          <X size={14} />
        </button>
      </div>

      {/* Trend summary */}
      <div className="px-5 py-3 border-b border-border flex gap-2">
        <TrendBadge value={brand.avg_weekly_change ?? null} label="7 dias" />
        <TrendBadge value={brand.avg_monthly_change ?? null} label="30 dias" />
        <TrendBadge value={brand.avg_yearly_change ?? null} label="12 meses" />
        <div className="flex flex-col items-center px-3 py-2 rounded-lg bg-muted">
          <span className="text-xs font-bold text-foreground">
            R$ {(brand.avg_price ?? 0).toFixed(2)}
          </span>
          <span className="text-xs text-muted-foreground mt-0.5">preço médio</span>
        </div>
      </div>

      {/* Product list */}
      <div className="p-4 space-y-2 max-h-72 overflow-y-auto scrollbar-thin">
        {(brand.product_names ?? []).map((name, i) => {
          const price = brand.product_prices?.[i] ?? 0;
          const change = brand.product_weekly_changes?.[i] ?? null;
          const barWidth = maxPrice > 0 ? (price / maxPrice) * 100 : 0;
          const fullName = buildFullProductName({ name, brand: brand.brand });
          // Brand avg context: same brand, 1 product price (avg across chains)
          const ctx = buildPriceContext(brand.brand, 1);
          return (
            <div key={`${name}-${i}`} className="group">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-foreground truncate max-w-[60%]" title={fullName}>
                  {fullName}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-foreground" title={ctx.tooltip}>
                    R$ {price.toFixed(2)}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      change === null
                        ? 'text-muted-foreground'
                        : change > 1
                          ? 'text-danger'
                          : change < -0.5
                            ? 'text-success'
                            : 'text-muted-foreground'
                    }`}
                  >
                    {change === null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`}
                  </span>
                </div>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary/60 transition-all duration-500"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
