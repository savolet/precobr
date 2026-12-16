'use client';

import { fetchVolatility } from '../volatility';
import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface Props {
  selectedCategory: string;
  timeRange: '30d' | '60d' | '90d';
  refreshKey: number;
}

interface HeatCell {
  chainName: string;
  chainId: string;
  coverage: number; // 0-100
  avgPriceChange: number;
}

const DAYS: Record<string, number> = { '30d': 30, '60d': 60, '90d': 90 };

function coverageColor(pct: number): string {
  if (pct >= 80) return 'bg-success/80 text-white';
  if (pct >= 50) return 'bg-warning/70 text-white';
  if (pct >= 20) return 'bg-orange-500/60 text-white';
  return 'bg-danger/50 text-white';
}

export default function AvailabilityHeatmap({ selectedCategory, timeRange, refreshKey }: Props) {
  const [cells, setCells] = useState<HeatCell[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalProducts, setTotalProducts] = useState(0);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const days = DAYS[timeRange];
      const vol = await fetchVolatility(days, 'all', selectedCategory);
      setTotalProducts(vol?.totais.produtos_total ?? 0);
      const result: HeatCell[] = (vol?.cobertura_por_rede ?? []).map((c) => ({
        chainName: c.rede,
        chainId: c.chain_id,
        coverage: c.cobertura,
        avgPriceChange: c.variacao_media ?? 0,
      }));
      setCells(result.filter((c) => c.coverage > 0).sort((a, b) => b.coverage - a.coverage));
      setLoading(false);
    }
    load();
  }, [selectedCategory, timeRange, refreshKey]);

  return (
    <div className="card p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-foreground">Cobertura por Rede</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          % de produtos com preços registrados no período ({totalProducts} produtos)
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : cells.length === 0 ? (
        <div className="flex items-center justify-center h-48 text-sm text-muted-foreground">
          Sem dados para o período.
        </div>
      ) : (
        <div className="space-y-2">
          {cells.map((cell) => (
            <div key={cell.chainId} className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground w-28 truncate flex-shrink-0">
                {cell.chainName}
              </span>
              <div className="flex-1 h-6 bg-muted rounded-md overflow-hidden relative">
                <div
                  className={`h-full rounded-md transition-all duration-500 flex items-center justify-end pr-2 ${coverageColor(cell.coverage)}`}
                  style={{ width: `${Math.max(cell.coverage, 4)}%` }}
                >
                  <span className="text-xs font-semibold tabular-nums">
                    {cell.coverage.toFixed(0)}%
                  </span>
                </div>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums w-14 text-right flex-shrink-0 ${
                  cell.avgPriceChange > 0
                    ? 'text-danger'
                    : cell.avgPriceChange < 0
                      ? 'text-success'
                      : 'text-muted-foreground'
                }`}
              >
                {cell.avgPriceChange >= 0 ? '+' : ''}
                {cell.avgPriceChange.toFixed(1)}%
              </span>
            </div>
          ))}
          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border flex-wrap">
            {[
              { color: 'bg-success/80', label: '≥ 80%' },
              { color: 'bg-warning/70', label: '50–79%' },
              { color: 'bg-orange-500/60', label: '20–49%' },
              { color: 'bg-danger/50', label: '< 20%' },
            ].map((l) => (
              <div key={l.label} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-sm ${l.color}`} />
                <span className="text-xs text-muted-foreground">{l.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
