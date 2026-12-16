'use client';

import React from 'react';
import { Tag, TrendingUp, TrendingDown, Award, Package } from 'lucide-react';

interface BrandStat {
  brand: string;
  product_count: number;
  avg_weekly_change: number | null;
  avg_monthly_change: number | null;
  avg_yearly_change: number | null;
  avg_price: number;
}

interface BrandKPIStripProps {
  brands: BrandStat[];
  loading: boolean;
}

export default function BrandKPIStrip({ brands, loading }: BrandKPIStripProps) {
  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-card border border-border rounded-xl p-4 animate-pulse">
            <div className="h-3 bg-muted rounded w-24 mb-3" />
            <div className="h-7 bg-muted rounded w-16 mb-1" />
            <div className="h-3 bg-muted rounded w-20" />
          </div>
        ))}
      </div>
    );
  }

  const totalBrands = brands.length;
  // só marcas com variação semanal MEDIDA entram; marca sem medição não vira 0% (diluiria a média)
  const measured = brands.filter(
    (b) => b.avg_weekly_change !== null && b.avg_weekly_change !== undefined
  );
  const avgInflation: number | null =
    measured.length > 0
      ? measured.reduce((s, b) => s + Number(b.avg_weekly_change), 0) / measured.length
      : null;

  // only brands whose 30-day change is actually measured (NULL = no comparable history)
  const topInflating = [...brands]
    .filter((b) => b.avg_monthly_change !== null && b.avg_monthly_change !== undefined)
    .sort((a, b) => (b.avg_monthly_change ?? 0) - (a.avg_monthly_change ?? 0))[0];

  const mostProducts = [...brands].sort((a, b) => b.product_count - a.product_count)[0];

  const kpis = [
    {
      label: 'Marcas Monitoradas',
      value: totalBrands.toString(),
      sub: 'fabricantes ativos',
      icon: <Tag size={16} />,
      color: 'text-primary',
      bg: 'bg-primary/10',
    },
    {
      label: 'Inflação Semanal Média',
      value:
        avgInflation === null
          ? 'Dados insuficientes'
          : `${avgInflation >= 0 ? '+' : ''}${avgInflation.toFixed(2)}%`,
      sub: `média simples de ${measured.length} de ${brands.length} marcas com variação medida`,
      icon: (avgInflation ?? 0) >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />,
      color:
        avgInflation === null
          ? 'text-muted-foreground'
          : avgInflation >= 2
            ? 'text-danger'
            : avgInflation >= 0
              ? 'text-warning'
              : 'text-success',
      bg:
        avgInflation === null
          ? 'bg-muted'
          : avgInflation >= 2
            ? 'bg-danger/10'
            : avgInflation >= 0
              ? 'bg-warning/10'
              : 'bg-success/10',
    },
    {
      label: 'Maior Variação em 30 Dias',
      value: topInflating ? `${(topInflating.avg_monthly_change ?? 0).toFixed(1)}%` : '—',
      sub: topInflating?.brand ?? '—',
      icon: <Award size={16} />,
      color: 'text-danger',
      bg: 'bg-danger/10',
    },
    {
      label: 'Mais Produtos',
      value: mostProducts ? mostProducts.product_count.toString() : '—',
      sub: mostProducts?.brand ?? '—',
      icon: <Package size={16} />,
      color: 'text-accent',
      bg: 'bg-accent/10',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <span className={`p-1.5 rounded-lg ${kpi.bg} ${kpi.color}`}>{kpi.icon}</span>
            <span className="metric-label">{kpi.label}</span>
          </div>
          <p className={`text-2xl font-bold ${kpi.color} leading-none`}>{kpi.value}</p>
          <p className="text-xs text-muted-foreground mt-1 truncate">{kpi.sub}</p>
        </div>
      ))}
    </div>
  );
}
