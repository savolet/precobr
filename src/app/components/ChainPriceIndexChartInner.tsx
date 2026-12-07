'use client';

import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts';
import { fetchChainPriceIndex, type ChainPriceIndexRow } from '@/lib/services/dbService';
import DataErrorState from '@/components/ui/DataErrorState';
import { validateSupabaseResponse, type SupabaseErrorKind } from '@/lib/supabaseValidation';

interface TooltipPayloadItem {
  value: number;
  payload: { chainName: string; avgPrice: number; totalSum: number; productsTracked: number };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0];
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[180px]">
      <p className="font-semibold text-foreground mb-2">{d.payload.chainName}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Índice</span>
        <span
          className={`font-bold tabular-nums ${d.value > 100 ? 'text-danger' : 'text-success'}`}
        >
          {d.value.toFixed(1)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Somatória</span>
        <span className="font-bold tabular-nums text-foreground">
          R$ {d.payload.totalSum.toFixed(2)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 mt-1">
        <span className="text-muted-foreground">Produtos</span>
        <span className="font-semibold tabular-nums text-foreground">
          {d.payload.productsTracked.toLocaleString('pt-BR')}
        </span>
      </div>
    </div>
  );
}

export default function ChainPriceIndexChartInner({
  refreshKey,
  region,
}: {
  refreshKey?: number;
  region?: string | null;
}) {
  const [data, setData] = useState<ChainPriceIndexRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = React.useCallback(() => {
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    fetchChainPriceIndex(region)
      .then((rows) => {
        const result = validateSupabaseResponse(
          rows as Record<string, unknown>[] | null,
          null,
          ['chainId', 'index'],
          'Nenhum dado de preço por rede disponível. Execute uma varredura.'
        );
        if (!result.ok) {
          setErrorKind(result.kind);
          setErrorMsg(result.message);
          setData([]);
        } else {
          setData((result.data as unknown as ChainPriceIndexRow[]) ?? []);
        }
        setLoading(false);
      })
      .catch((err) => {
        setErrorKind('unknown');
        setErrorMsg((err as Error)?.message ?? null);
        setData([]);
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [refreshKey, region]);

  useEffect(() => {
    load();
  }, [load]);

  const chartHeight = Math.max(300, data.length * 28);

  return (
    <div className="card p-5 h-full">
      <div className="mb-4">
        <h2 className="section-header">Índice de Preços por Rede</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Base 100 = média nacional · cesta básica + 30 produtos · acima de 100 = mais caro
        </p>
      </div>

      {loading ? (
        <div className="animate-pulse bg-muted rounded-xl h-[520px] w-full" />
      ) : errorKind ? (
        <DataErrorState
          kind={errorKind}
          message={errorMsg}
          onRetry={load}
          minHeight="min-h-[520px]"
        />
      ) : data.length === 0 ? (
        <DataErrorState
          kind="empty"
          message="Nenhum dado de preço disponível. Execute uma varredura para popular os dados."
          onRetry={load}
          minHeight="min-h-[520px]"
        />
      ) : (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <BarChart
            accessibilityLayer
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 90, left: 4, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
            <XAxis
              type="number"
              domain={[85, 115]}
              tick={{
                fontSize: 10,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `${v}`}
            />
            <YAxis
              type="category"
              dataKey="shortName"
              tick={{
                fontSize: 11,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
              width={72}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
            <ReferenceLine x={100} stroke="var(--border)" strokeWidth={1.5} strokeDasharray="4 4" />
            <Bar dataKey="index" radius={[0, 4, 4, 0]} maxBarSize={18}>
              {data.map((entry) => (
                <Cell
                  key={`cell-${entry.chainId}`}
                  fill={entry.index > 100 ? 'var(--danger)' : 'var(--success)'}
                  fillOpacity={0.8}
                />
              ))}
              <LabelList
                dataKey="totalSum"
                position="right"
                formatter={(value: number) => `R$ ${value.toFixed(2)}`}
                style={{
                  fontSize: 10,
                  fill: 'var(--muted-foreground)',
                  fontFamily: 'var(--font-sans)',
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
