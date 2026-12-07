'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { fetchChainPriceStats } from '@/lib/chainPriceStats';
import DataErrorState from '@/components/ui/DataErrorState';

interface StateComparisonChartProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface StateRow {
  state: string;
  avgPrice: number;
  chainCount: number;
  priceCount: number;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; payload: StateRow }>;
  label?: string;
}

function CustomTooltip({ active, payload, label }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[180px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Preço médio</span>
        <span className="font-bold tabular-nums text-foreground">R$ {d.avgPrice.toFixed(2)}</span>
      </div>
      <div className="flex justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Redes</span>
        <span className="font-semibold tabular-nums text-foreground">{d.chainCount}</span>
      </div>
      <div className="flex justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Registros</span>
        <span className="font-semibold tabular-nums text-foreground">
          {d.priceCount.toLocaleString('pt-BR')}
        </span>
      </div>
    </div>
  );
}

const STATE_COLORS = [
  '#6366f1',
  '#22c55e',
  '#f59e0b',
  '#ef4444',
  '#3b82f6',
  '#a855f7',
  '#14b8a6',
  '#f97316',
  '#ec4899',
  '#84cc16',
];

export default function StateComparisonChart({
  selectedStates,
  refreshKey,
}: StateComparisonChartProps) {
  const [data, setData] = useState<StateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (selectedStates.length === 0) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [chainsRes, stats] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, state')
          .eq('enabled', true)
          .in('state', selectedStates),
        fetchChainPriceStats(),
      ]);
      if (chainsRes.error) throw new Error(chainsRes.error.message);

      const chains = chainsRes.data ?? [];
      const byState: Record<string, { sum: number; count: number; chains: number }> = {};
      for (const c of chains) {
        const s = stats.get(c.id);
        if (!c.state || !s || s.count === 0) continue;
        if (!byState[c.state]) byState[c.state] = { sum: 0, count: 0, chains: 0 };
        byState[c.state].sum += s.sum;
        byState[c.state].count += s.count;
        byState[c.state].chains += 1;
      }

      const result: StateRow[] = selectedStates
        .filter((s) => byState[s])
        .map((s) => ({
          state: s,
          avgPrice: byState[s].sum / byState[s].count,
          chainCount: byState[s].chains,
          priceCount: byState[s].count,
        }))
        .sort((a, b) => b.avgPrice - a.avgPrice);

      setData(result);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'Erro ao carregar comparação por estado');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedStates, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="card p-5 h-full">
      <div className="mb-4">
        <h2 className="section-header">Comparação de Preço Médio por Estado</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Preço médio dos produtos monitorados por estado
        </p>
      </div>
      {loading ? (
        <div className="animate-pulse bg-muted rounded-xl h-[280px]" />
      ) : error ? (
        <DataErrorState kind="unknown" message={error} onRetry={load} minHeight="min-h-[280px]" />
      ) : data.length === 0 ? (
        <DataErrorState
          kind="empty"
          message="Nenhum dado disponível para os estados selecionados."
          onRetry={load}
          minHeight="min-h-[280px]"
        />
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            accessibilityLayer
            data={data}
            margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="state"
              tick={{
                fontSize: 12,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tickFormatter={(v) => `R$${v.toFixed(0)}`}
              tick={{
                fontSize: 10,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
            <Bar dataKey="avgPrice" radius={[4, 4, 0, 0]} maxBarSize={48}>
              {data.map((entry, i) => (
                <Cell
                  key={entry.state}
                  fill={STATE_COLORS[i % STATE_COLORS.length]}
                  fillOpacity={0.85}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
