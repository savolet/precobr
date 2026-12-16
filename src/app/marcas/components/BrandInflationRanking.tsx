'use client';

import React, { useState } from 'react';
import { ariaSort } from '@/lib/a11y';
import { TrendingUp, TrendingDown, Minus, ChevronUp, ChevronDown } from 'lucide-react';

interface BrandRow {
  brand: string;
  product_count: number;
  avg_price: number;
  avg_weekly_change: number | null;
  avg_monthly_change: number | null;
  avg_yearly_change: number | null;
  avg_price_spread: number;
  flagged_count: number;
  categories: string[];
}

interface BrandInflationRankingProps {
  brands: BrandRow[];
  loading: boolean;
  selectedBrand: string | null;
  onSelectBrand: (brand: string | null) => void;
}

type SortKey =
  | 'avg_yearly_change'
  | 'avg_monthly_change'
  | 'avg_weekly_change'
  | 'avg_price'
  | 'product_count';

function ChangeCell({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-muted-foreground">—</span>;
  if (value > 1.5)
    return (
      <span className="inline-flex items-center gap-0.5 text-danger font-semibold text-xs">
        <TrendingUp size={12} />+{value.toFixed(1)}%
      </span>
    );
  if (value < -0.5)
    return (
      <span className="inline-flex items-center gap-0.5 text-success font-semibold text-xs">
        <TrendingDown size={12} />
        {value.toFixed(1)}%
      </span>
    );
  return (
    <span className="inline-flex items-center gap-0.5 text-muted-foreground text-xs">
      <Minus size={12} />
      {value >= 0 ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}

export default function BrandInflationRanking({
  brands,
  loading,
  selectedBrand,
  onSelectBrand,
}: BrandInflationRankingProps) {
  const [sortKey, setSortKey] = useState<SortKey>('avg_monthly_change');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sorted = [...brands].sort((a, b) => {
    const av = a[sortKey] as number | null | undefined;
    const bv = b[sortKey] as number | null | undefined;
    if (av == null || bv == null) return av == null && bv == null ? 0 : av == null ? 1 : -1; // NULLs always last
    return sortDir === 'desc' ? bv - av : av - bv;
  });

  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey === col ? (
      sortDir === 'desc' ? (
        <ChevronDown size={12} className="inline" />
      ) : (
        <ChevronUp size={12} className="inline" />
      )
    ) : null;

  const cols: { key: SortKey; label: string }[] = [
    { key: 'avg_yearly_change', label: '12 meses' },
    { key: 'avg_monthly_change', label: '30 dias' },
    { key: 'avg_weekly_change', label: '7 dias' },
    { key: 'avg_price', label: 'Preço Médio' },
    { key: 'product_count', label: 'Produtos' },
  ];

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="bg-card border border-border rounded-xl p-5"
      >
        <div className="h-4 bg-muted rounded w-40 mb-4 animate-pulse" />
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-10 bg-muted rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Ranking de Inflação por Marca</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {brands.length} marcas • clique para filtrar
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th
                scope="col"
                className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground w-6"
              >
                #
              </th>
              <th
                scope="col"
                className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground"
              >
                Marca
              </th>
              <th
                scope="col"
                className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground"
              >
                Categorias
              </th>
              {cols.map((c) => (
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === c.key, sortDir === 'asc')}
                  key={c.key}
                  className="text-right px-4 py-2.5 text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => handleSort(c.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {c.label} <SortIcon col={c.key} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((brand, idx) => {
              const isSelected = selectedBrand === brand.brand;
              return (
                <tr
                  key={brand.brand}
                  onClick={() => onSelectBrand(isSelected ? null : brand.brand)}
                  className={`border-b border-border/50 cursor-pointer transition-colors ${
                    isSelected ? 'bg-primary/8 hover:bg-primary/12' : 'hover:bg-muted/40'
                  }`}
                >
                  <td className="px-4 py-3 text-xs text-muted-foreground font-mono">{idx + 1}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <span className="text-xs font-bold text-primary">
                          {brand.brand.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="font-semibold text-foreground text-xs leading-tight">
                          {brand.brand}
                        </p>
                        {brand.flagged_count > 0 && (
                          <span className="text-xs text-danger">
                            ⚠ {brand.flagged_count} alertas
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {(brand.categories ?? []).slice(0, 2).map((cat) => (
                        <span
                          key={cat}
                          className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded"
                        >
                          {cat}
                        </span>
                      ))}
                      {(brand.categories ?? []).length > 2 && (
                        <span className="text-xs text-muted-foreground">
                          +{brand.categories.length - 2}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ChangeCell value={brand.avg_yearly_change ?? null} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ChangeCell value={brand.avg_monthly_change ?? null} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ChangeCell value={brand.avg_weekly_change ?? null} />
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono text-foreground">
                    R$ {(brand.avg_price ?? 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                    {brand.product_count}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
