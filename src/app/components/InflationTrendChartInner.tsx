'use client';

import React, { useState, useEffect } from 'react';
import { csvCell } from '@/lib/csv';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { fetchInflationMetrics } from '@/lib/services/dbService';
import { Info, Download } from 'lucide-react';
import DataErrorState from '@/components/ui/DataErrorState';
import { validateInflationData, type SupabaseErrorKind } from '@/lib/supabaseValidation';

const PERIODS = [
  { id: 'period-12w', label: '12 sem', count: 12 },
  { id: 'period-26w', label: '26 sem', count: 26 },
  { id: 'period-52w', label: '52 sem', count: 52 },
];

interface ChartRow {
  week: string;
  PrecoBR: number;
  IPCA: number | null;
}

interface TooltipPayloadItem {
  name: string;
  value: number;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const inflacao = payload.find((p) => p.name === 'PrecoBR');
  const ipca = payload.find((p) => p.name === 'IPCA' && typeof p.value === 'number');
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[160px]">
      <p className="font-semibold text-foreground mb-2">Semana {label}</p>
      {inflacao && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">PrecoBR</span>
          <span className="font-bold tabular-nums text-primary">+{inflacao.value.toFixed(2)}%</span>
        </div>
      )}
      {ipca && (
        <div className="flex items-center justify-between gap-4 mt-1">
          <span className="text-muted-foreground">IPCA</span>
          <span className="font-bold tabular-nums text-amber-500">+{ipca.value.toFixed(2)}%</span>
        </div>
      )}
      {inflacao && ipca && (
        <div className="flex items-center justify-between gap-4 mt-2 pt-2 border-t border-border">
          <span className="text-muted-foreground text-xs">Diferença</span>
          <span
            className={`font-bold tabular-nums text-xs ${inflacao.value - ipca.value > 0 ? 'text-danger' : 'text-success'}`}
          >
            {inflacao.value - ipca.value > 0 ? '+' : ''}
            {(inflacao.value - ipca.value).toFixed(2)}%
          </span>
        </div>
      )}
    </div>
  );
}

export default function InflationTrendChartInner({ refreshKey }: { refreshKey?: number }) {
  const [activePeriod, setActivePeriod] = useState('period-26w');
  const [allData, setAllData] = useState<ChartRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mountKey] = useState(() => Date.now());

  const load = React.useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    fetchInflationMetrics(52)
      .then((metrics) => {
        if (cancelled) return;
        const result = validateInflationData(
          metrics as Array<{ inflacao?: unknown; week_date?: unknown }> | null,
          null
        );
        if (!result.ok) {
          setErrorKind(result.kind);
          setErrorMsg(result.message);
          setAllData([]);
        } else {
          const rows: ChartRow[] = (result.data ?? []).map(
            (m: {
              inflacao?: unknown;
              week_date?: unknown;
              week_label?: unknown;
              ipca?: unknown;
            }) => {
              const wd = typeof m.week_date === 'string' ? m.week_date.slice(0, 10) : '';
              const [yy, mm, dd] = wd.split('-');
              return {
                week: yy && mm && dd ? `${dd}/${mm}` : ((m.week_label ?? m.week_date) as string),
                PrecoBR: Number(m.inflacao),
                IPCA: m.ipca === null || m.ipca === undefined ? null : Number(m.ipca),
              };
            }
          );
          setAllData(rows);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorKind('unknown');
          setErrorMsg((err as Error)?.message ?? null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [refreshKey, mountKey]);

  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load]);

  const periodCount = PERIODS.find((p) => p.id === activePeriod)?.count ?? 26;
  const data = allData.slice(-periodCount);
  const hasIpca = data.some((r) => r.IPCA !== null);

  function downloadCSV() {
    const rows = [
      ['Semana', 'PrecoBR (%)', 'IPCA (%)', 'Diferença (%)'],
      ...data.map((r) => [
        r.week,
        r.PrecoBR.toFixed(2),
        r.IPCA === null ? '' : r.IPCA.toFixed(2),
        r.IPCA === null ? '' : (r.PrecoBR - r.IPCA).toFixed(2),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `${csvCell(c)}`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inflacao-tendencias-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="card p-5 h-full">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h2 className="section-header">Inflação Semanal de Preços</h2>
          <div className="relative group/info">
            <Info size={14} className="text-muted-foreground cursor-help" />
            <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2.5 py-1.5 bg-foreground text-primary-foreground text-xs rounded-lg whitespace-nowrap opacity-0 group-hover/info:opacity-100 transition-opacity duration-150 pointer-events-none z-10 max-w-[220px]">
              Variação de preços do mesmo item na mesma rede (método robusto: saltos acima de 50%
              descartados, aparo de 10%). Semanas antes de 30/11: dados insuficientes.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!loading && data.length > 0 && (
            <button
              onClick={downloadCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-all duration-150"
              title="Baixar tendências como CSV"
            >
              <Download size={13} />
              CSV
            </button>
          )}
          <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
            {PERIODS.map((p) => (
              <button
                aria-pressed={activePeriod === p.id}
                key={p.id}
                onClick={() => setActivePeriod(p.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-150 ${
                  activePeriod === p.id
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="animate-pulse bg-muted rounded-xl h-[280px] w-full" />
      ) : errorKind ? (
        <DataErrorState
          kind={errorKind}
          message={errorMsg}
          onRetry={load}
          minHeight="min-h-[280px]"
        />
      ) : data.length === 0 ? (
        <DataErrorState
          kind="empty"
          message="Nenhum dado de inflação disponível ainda. Execute uma varredura para popular os dados."
          onRetry={load}
          minHeight="min-h-[280px]"
        />
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart
            accessibilityLayer
            data={data}
            margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
          >
            <defs>
              <linearGradient id="gradInflacao" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.2} />
                <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradIPCA" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.15} />
                <stop offset="95%" stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="week"
              tick={{
                fontSize: 11,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
              interval={periodCount <= 12 ? 1 : periodCount <= 26 ? 3 : 6}
            />
            <YAxis
              tick={{
                fontSize: 11,
                fill: 'var(--muted-foreground)',
                fontFamily: 'var(--font-sans)',
              }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `${v}%`}
            />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine y={0.5} stroke="var(--border)" strokeDasharray="4 4" />
            <Area
              type="monotone"
              dataKey="PrecoBR"
              stroke="var(--primary)"
              strokeWidth={2}
              fill="url(#gradInflacao)"
              dot={false}
              activeDot={{ r: 4, fill: 'var(--primary)', strokeWidth: 0 }}
            />
            {hasIpca && (
              <Area
                type="monotone"
                dataKey="IPCA"
                stroke="var(--accent)"
                strokeWidth={1.5}
                strokeDasharray="5 3"
                fill="url(#gradIPCA)"
                dot={false}
                connectNulls={false}
                activeDot={{ r: 3, fill: 'var(--accent)', strokeWidth: 0 }}
              />
            )}
            <Legend
              iconType="line"
              iconSize={16}
              wrapperStyle={{ fontSize: '12px', fontFamily: 'var(--font-sans)', paddingTop: '8px' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
