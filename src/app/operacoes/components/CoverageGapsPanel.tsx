'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, TrendingDown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

interface CoveragePoint {
  week: string;
  coverage: number;
  target: number;
  gap: number;
}

interface CoverageGap {
  chain: string;
  category: string;
  expected: number;
  actual: number;
  gapPct: number;
}

interface CoverageGapsPanelProps {
  timeRange: '7d' | '30d' | '90d';
  selectedChain: string | null;
}

const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

export default function CoverageGapsPanel({ timeRange, selectedChain }: CoverageGapsPanelProps) {
  const [trendData, setTrendData] = useState<CoveragePoint[]>([]);
  const [gaps, setGaps] = useState<CoverageGap[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const days = RANGE_DAYS[timeRange];
      const since = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

      const [runsRes, chainsRes, productsRes, chainPricesRes] = await Promise.all([
        supabase
          .from('scan_runs')
          .select('run_date, chains_scanned, products_found')
          .gte('run_date', since)
          .order('run_date', { ascending: true }),
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name, scan_status, coverage_rate, enabled')
          .eq('enabled', true)
          .order('stores', { ascending: false }),
        supabase.from('products').select('id, category').limit(500),
        supabase
          .from('chain_prices')
          .select('chain_id, product_id, products(category)')
          .eq('in_stock', true)
          .limit(5000),
      ]);

      const runs = runsRes.data ?? [];
      const chains = chainsRes.data ?? [];
      const products = productsRes.data ?? [];
      const chainPrices = chainPricesRes.data ?? [];

      // Build weekly coverage trend from real scan_runs data
      const weeks = Math.max(1, Math.ceil(days / 7));
      const trend: CoveragePoint[] = Array.from({ length: weeks }, (_, i) => {
        const weekStart = new Date(Date.now() - (weeks - i) * 7 * 86400000);
        const weekEnd = new Date(Date.now() - (weeks - i - 1) * 7 * 86400000);
        const label = weekStart.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

        // Find runs in this week
        const weekRuns = runs.filter((r) => {
          const d = new Date(r.run_date);
          return d >= weekStart && d < weekEnd;
        });

        let coverage = 0;
        if (weekRuns.length > 0) {
          // Use avg chains_scanned / total enabled chains as coverage proxy
          const avgChains =
            weekRuns.reduce((s, r) => s + (r.chains_scanned ?? 0), 0) / weekRuns.length;
          coverage = chains.length > 0 ? Math.min(100, (avgChains / chains.length) * 100) : 0;
        } else if (chains.length > 0) {
          // Use chain coverage_rate average as fallback
          const avgCoverage =
            chains.reduce((s, c) => s + Number(c.coverage_rate ?? 0), 0) / chains.length;
          coverage = avgCoverage;
        }

        const target = 90;
        return {
          week: label,
          coverage: Math.round(coverage),
          target,
          gap: Math.max(0, target - Math.round(coverage)),
        };
      });
      setTrendData(trend);

      // Build coverage gaps from real chain_prices data
      // Group products by chain and category, compare to total products per category
      const categoryProductCount: Record<string, number> = {};
      for (const p of products) {
        const cat = p.category ?? 'Outros';
        categoryProductCount[cat] = (categoryProductCount[cat] ?? 0) + 1;
      }

      const chainCategoryActual: Record<string, Record<string, Set<string>>> = {};
      for (const cp of chainPrices) {
        // The join can come back as an object or a one-element array depending on the relation shape.
        const prod = (Array.isArray(cp.products) ? cp.products[0] : cp.products) as
          | { category: string | null }
          | null
          | undefined;
        const cat = prod?.category ?? 'Outros';
        if (!chainCategoryActual[cp.chain_id]) chainCategoryActual[cp.chain_id] = {};
        if (!chainCategoryActual[cp.chain_id][cat])
          chainCategoryActual[cp.chain_id][cat] = new Set();
        chainCategoryActual[cp.chain_id][cat].add(cp.product_id);
      }

      const gapList: CoverageGap[] = [];
      const filteredChains = selectedChain
        ? chains.filter((c) => c.name === selectedChain || c.short_name === selectedChain)
        : chains;

      for (const chain of filteredChains.slice(0, 6)) {
        for (const [cat, expected] of Object.entries(categoryProductCount)) {
          if (expected < 3) continue;
          const actual = chainCategoryActual[chain.id]?.[cat]?.size ?? 0;
          const gapPct = Math.round(((expected - actual) / expected) * 100);
          if (gapPct > 20) {
            gapList.push({
              chain: chain.short_name || chain.name,
              category: cat,
              expected,
              actual,
              gapPct,
            });
          }
        }
      }

      setGaps(gapList.sort((a, b) => b.gapPct - a.gapPct).slice(0, 8));
      setLoading(false);
    }
    load();
  }, [timeRange, selectedChain]);

  const avgCoverage =
    trendData.length > 0
      ? Math.round(trendData.reduce((s, d) => s + d.coverage, 0) / trendData.length)
      : 0;

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-bold text-foreground">Lacunas de Cobertura</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Cobertura média:{' '}
            <span
              className={`font-bold ${avgCoverage >= 80 ? 'text-success' : avgCoverage >= 65 ? 'text-warning' : 'text-danger'}`}
            >
              {avgCoverage}%
            </span>{' '}
            · meta: 90%
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-warning bg-warning/10 px-2 py-1 rounded-lg border border-warning/20">
          <TrendingDown size={12} />
          {gaps.length} lacunas críticas
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="h-32 bg-muted rounded-lg animate-pulse" />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-8 bg-muted rounded animate-pulse" />
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Trend chart */}
          <div className="h-32 mb-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                accessibilityLayer
                data={trendData}
                margin={{ top: 4, right: 8, left: -24, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="covGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary, #3b82f6)" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="var(--color-primary, #3b82f6)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border, #e5e7eb)"
                  vertical={false}
                />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 9, fill: 'var(--color-muted-foreground, #6b7280)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 9, fill: 'var(--color-muted-foreground, #6b7280)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  formatter={(v: number, name: string) => [
                    `${v}%`,
                    name === 'coverage' ? 'Cobertura' : 'Meta',
                  ]}
                  contentStyle={{
                    background: 'var(--color-card, #fff)',
                    border: '1px solid var(--color-border, #e5e7eb)',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="target"
                  stroke="var(--color-muted-foreground, #9ca3af)"
                  strokeDasharray="4 2"
                  strokeWidth={1}
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="coverage"
                  stroke="var(--color-primary, #3b82f6)"
                  strokeWidth={2}
                  fill="url(#covGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Gap list */}
          {gaps.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Maiores Lacunas
              </p>
              {gaps.map((g, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 p-2 rounded-lg bg-muted/40 hover:bg-muted/70 transition-colors"
                >
                  <div className="w-6 h-6 rounded-md bg-danger/10 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle size={11} className="text-danger" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {g.chain}
                      </span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="text-xs text-muted-foreground truncate">{g.category}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-danger rounded-full"
                          style={{ width: `${Math.round((g.actual / g.expected) * 100)}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground flex-shrink-0">
                        {g.actual}/{g.expected}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-danger tabular-nums flex-shrink-0">
                    -{g.gapPct}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <p className="text-xs">Nenhuma lacuna crítica detectada</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
