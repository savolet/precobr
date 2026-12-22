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
import { fetchChainPriceIndex } from '@/lib/services/dbService';
import DataErrorState from '@/components/ui/DataErrorState';
import { explainMissingStates } from '@/lib/chainStates';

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
        <span className="text-muted-foreground">Nível de preço</span>
        <span className="font-bold tabular-nums text-foreground">{d.avgPrice.toFixed(2)}</span>
      </div>
      <div className="flex justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Redes</span>
        <span className="font-semibold tabular-nums text-foreground">{d.chainCount}</span>
      </div>
      <div className="flex justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Itens comparados</span>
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
  const [missing, setMissing] = useState<{ noSource: string[]; notCollected: string[] }>({
    noSource: [],
    notCollected: [],
  });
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
      // Nível de preço relativo: mesmos itens (EAN) entre redes, 1,00 = mediana entre redes. Estado = média simples dos
      // índices das suas redes. Nunca média de preços de cestas diferentes.
      const levels = await fetchChainPriceIndex(null, selectedStates);
      if (levels === null) throw new Error('Não foi possível calcular o nível de preço');
      const byState: Record<string, { sum: number; items: number; chains: number }> = {};
      for (const l of levels) {
        // rede de vários estados (Muffato PR+SP, Oba SP+DF+GO) conta em cada estado onde atua
        for (const st of l.states) {
          const e = (byState[st] ??= { sum: 0, items: 0, chains: 0 });
          e.sum += l.index / 100;
          e.items += l.itemsCompared;
          e.chains += 1;
        }
      }

      const result: StateRow[] = selectedStates
        .filter((s) => byState[s])
        .map((s) => ({
          state: s,
          avgPrice: byState[s].sum / byState[s].chains,
          chainCount: byState[s].chains,
          priceCount: byState[s].items,
        }))
        .sort((a, b) => b.avgPrice - a.avgPrice);

      setData(result);
      setMissing(
        explainMissingStates(
          selectedStates,
          result.map((r) => r.state)
        )
      );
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
        <h2 className="section-header">Nível de Preço por Estado</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Mesmos itens comparados entre redes · 1,00 = mediana entre redes · só estados com rede
          própria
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
              tickFormatter={(v) => v.toFixed(2)}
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
      {!loading && !error && (missing.noSource.length > 0 || missing.notCollected.length > 0) && (
        <div className="mt-3 space-y-1 text-xs text-muted-foreground border-t border-border pt-3">
          {missing.notCollected.length > 0 && (
            <p>
              <strong>Sem preço medido ainda:</strong> {missing.notCollected.join(', ')} — nenhuma
              rede desses estados está sendo coletada.
            </p>
          )}
          {missing.noSource.length > 0 && (
            <p>
              <strong>Sem fonte liberada:</strong> {missing.noSource.join(', ')} — as redes com loja
              online nessa região não permitem coleta automática do catálogo; só entram com
              autorização delas.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
