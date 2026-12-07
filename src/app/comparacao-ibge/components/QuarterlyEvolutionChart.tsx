'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { EconomicStrata, QuarterlyPoint, fetchQuarterlyEvolution } from './ibgeData';
import { TrendingUp, Info } from 'lucide-react';

interface QuarterlyEvolutionChartProps {
  strata: EconomicStrata[];
  quarters: string[];
  selectedStrata: string;
}

interface TooltipPayload {
  name: string;
  value: number;
  color: string;
  dataKey: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-lg text-xs min-w-[160px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center justify-between gap-3 mb-1">
          <div className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: p.color }}
            />
            <span className="text-muted-foreground truncate max-w-[100px]">{p.name}</span>
          </div>
          <span className="font-semibold text-foreground tabular-nums">
            {p.dataKey.includes('Div') ? `${p.value.toFixed(2)}%` : `R$ ${p.value.toFixed(0)}`}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function QuarterlyEvolutionChart({
  strata,
  quarters,
  selectedStrata,
}: QuarterlyEvolutionChartProps) {
  const [view, setView] = useState<'absolute' | 'divergence'>('absolute');
  const [allEvolution, setAllEvolution] = useState<Record<string, QuarterlyPoint[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const quartersKey = quarters.join('|');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchQuarterlyEvolution(quarters);
        if (active) setAllEvolution(data);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Erro ao carregar evolução');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quartersKey]);

  const chartData = useMemo(() => {
    const rows: Record<string, Record<string, string | number>> = {};
    strata.forEach((s) => {
      (allEvolution[s.id] ?? []).forEach((p) => {
        if (!rows[p.quarter]) rows[p.quarter] = { quarter: p.quarter };
        if (view === 'absolute') {
          rows[p.quarter][`${s.label} PrecoBR`] = p.precobrTotal;
          rows[p.quarter][`${s.label} IBGE`] = p.ibgeTotal;
        } else if (p.divergencePct !== null) {
          rows[p.quarter][`${s.label} Div%`] = p.divergencePct;
        }
      });
    });
    return quarters.filter((q) => rows[q]).map((q) => rows[q]);
  }, [allEvolution, strata, quarters, view]);

  const singleData = useMemo(() => {
    if (selectedStrata === 'all') return null;
    return allEvolution[selectedStrata] ?? [];
  }, [allEvolution, selectedStrata]);

  const pointsCount = Object.values(allEvolution).reduce((m, arr) => Math.max(m, arr.length), 0);
  const selectedInfo = strata.find((s) => s.id === selectedStrata);

  return (
    <div className="card p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp size={15} className="text-primary" />
            <h2 className="section-header">
              Evolução Trimestral
              {pointsCount > 0 ? ` — ${pointsCount} trimestre${pointsCount > 1 ? 's' : ''}` : ''}
            </h2>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 ml-5.5">
            {selectedStrata === 'all'
              ? 'Trajetória de preços PrecoBR vs. IBGE por estrato'
              : `Evolução da cesta ${selectedInfo?.label ?? ''}`}
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            aria-pressed={view === 'absolute'}
            onClick={() => setView('absolute')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              view === 'absolute'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            Valores (R$)
          </button>
          <button
            aria-pressed={view === 'divergence'}
            onClick={() => setView('divergence')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              view === 'divergence'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            Divergência (%)
          </button>
        </div>
      </div>

      {loading ? (
        <div className="animate-pulse bg-muted rounded-xl h-64 w-full" />
      ) : error ? (
        <p className="text-xs text-danger py-6 text-center">{error}</p>
      ) : pointsCount === 0 ? (
        <div className="flex items-start gap-2 py-6 justify-center">
          <Info size={14} className="text-muted-foreground mt-0.5" />
          <p className="text-xs text-muted-foreground max-w-md">
            Ainda não há trimestres com preços de referência IBGE/IPCA. A evolução aparece conforme
            os preços de cada trimestre são cadastrados em &quot;Referências IBGE/IPCA&quot;.
          </p>
        </div>
      ) : selectedStrata === 'all' ? (
        <ResponsiveContainer width="100%" height={320}>
          <LineChart
            accessibilityLayer
            data={chartData}
            margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="quarter" tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} />
            <YAxis
              tickFormatter={(v) =>
                view === 'absolute' ? `R$${Number(v).toFixed(0)}` : `${Number(v).toFixed(1)}%`
              }
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            {strata.map((s) =>
              view === 'absolute' ? (
                <React.Fragment key={s.id}>
                  <Line
                    type="monotone"
                    dataKey={`${s.label} PrecoBR`}
                    stroke={s.color}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey={`${s.label} IBGE`}
                    stroke={s.color}
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                    dot={false}
                  />
                </React.Fragment>
              ) : (
                <Line
                  key={s.id}
                  type="monotone"
                  dataKey={`${s.label} Div%`}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: s.color }}
                />
              )
            )}
          </LineChart>
        </ResponsiveContainer>
      ) : singleData && singleData.length > 0 ? (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart
            accessibilityLayer
            data={singleData.map((p) => ({
              quarter: p.quarter,
              'PrecoBR (R$)': p.precobrTotal,
              'IBGE/IPCA (R$)': p.ibgeTotal,
              'Divergência (%)': p.divergencePct ?? 0,
            }))}
            margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="quarter" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <YAxis
              yAxisId="left"
              tickFormatter={(v) => `R$${Number(v).toFixed(0)}`}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="PrecoBR (R$)"
              stroke={selectedInfo?.color ?? '#3b82f6'}
              strokeWidth={2.5}
              dot={{ r: 4 }}
            />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="IBGE/IPCA (R$)"
              stroke="var(--muted-foreground)"
              strokeWidth={2}
              strokeDasharray="5 3"
              dot={{ r: 3 }}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="Divergência (%)"
              stroke="var(--danger)"
              strokeWidth={1.5}
              strokeDasharray="3 2"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p className="text-xs text-muted-foreground py-6 text-center">
          Sem dados de referência IBGE para este estrato.
        </p>
      )}

      <p className="text-xs text-muted-foreground mt-3 text-center">
        Linhas sólidas = PrecoBR · Linhas tracejadas = IBGE/IPCA · Somente trimestres com referência
        cadastrada
      </p>
    </div>
  );
}
