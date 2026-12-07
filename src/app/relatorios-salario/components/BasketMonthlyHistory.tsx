'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts';
import { RefreshCw, CalendarDays } from 'lucide-react';

interface Snapshot {
  snapshot_month: string;
  avg_total_cost: number;
  min_total_cost: number;
  max_total_cost: number;
  pct_of_salary: number;
  salary_value: number;
}

interface ChartPoint {
  month: string;
  avg: number;
  min: number;
  max: number;
  pct: number;
  salary: number;
}

interface Props {
  basketId: string;
  salaryTier: number;
  basketType: string;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}

function CustomTooltip({ active, payload, label }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-xs min-w-[160px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex justify-between gap-4 mb-1">
          <span style={{ color: p.color }}>{p.name}</span>
          <span className="font-semibold tabular-nums text-foreground">
            {p.name === '% Salário' ? `${p.value.toFixed(1)}%` : `R$ ${p.value.toFixed(2)}`}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function BasketMonthlyHistory({ basketId, salaryTier, basketType }: Props) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'cost' | 'pct'>('cost');

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      try {
        const { data, error: err } = await supabase
          .from('salary_basket_monthly_snapshots')
          .select(
            'snapshot_month, avg_total_cost, min_total_cost, max_total_cost, pct_of_salary, salary_value'
          )
          .eq('basket_id', basketId)
          // Newest 12 months (ascending + limit returned the OLDEST 12), shown oldest -> newest.
          .order('snapshot_month', { ascending: false })
          .limit(12);

        if (err) throw new Error(err.message);
        setSnapshots([...(data ?? [])].reverse());
      } catch (e: unknown) {
        // Mensagem técnica do banco só no console; o usuário vê texto em português.
        console.error('[BasketMonthlyHistory]', e);
        setError('Não foi possível carregar os dados agora. Tente atualizar a página.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [basketId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-6 animate-pulse"
      >
        <div className="h-5 bg-muted rounded w-1/4 mb-4" />
        <div className="h-52 bg-muted rounded" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="card p-6 flex items-center gap-3 text-danger">
        <RefreshCw size={16} />
        <span className="text-sm">Erro ao carregar histórico. {error}</span>
      </div>
    );
  }

  const chartData: ChartPoint[] = snapshots.map((s) => ({
    month: new Date(s.snapshot_month + 'T12:00:00').toLocaleDateString('pt-BR', {
      month: 'short',
      year: '2-digit',
    }),
    avg: s.avg_total_cost,
    min: s.min_total_cost,
    max: s.max_total_cost,
    pct: s.pct_of_salary,
    salary: s.salary_value,
  }));

  const basketLabel =
    basketType === 'cesta' ? 'Cesta Básica' : `Cesta +${basketType.replace('cesta-', '')}%`;

  // Compute trend
  const trend =
    chartData.length >= 2 && chartData[0].avg > 0
      ? ((chartData[chartData.length - 1].avg - chartData[0].avg) / chartData[0].avg) * 100
      : 0;

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
            <CalendarDays size={15} className="text-accent" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Histórico Mensal — {salaryTier} SM · {basketLabel}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Evolução do custo nos últimos {snapshots.length} meses
              {chartData.length >= 2 && (
                <span
                  className={`ml-2 font-semibold ${trend > 0 ? 'text-danger' : 'text-success'}`}
                >
                  {trend > 0 ? '+' : ''}
                  {trend.toFixed(1)}% no período
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-muted/40 rounded-lg p-1">
          <button
            aria-pressed={view === 'cost'}
            onClick={() => setView('cost')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              view === 'cost'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            R$ Custo
          </button>
          <button
            aria-pressed={view === 'pct'}
            onClick={() => setView('pct')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              view === 'pct'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            % Salário
          </button>
        </div>
      </div>

      <div className="p-5">
        {chartData.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-muted-foreground text-sm">
            Sem dados históricos disponíveis.
          </div>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
                data={chartData}
                margin={{ top: 4, right: 16, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (view === 'pct' ? `${v}%` : `R$${v}`)}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                {view === 'cost' ? (
                  <>
                    <Line
                      type="monotone"
                      dataKey="avg"
                      name="Custo Médio"
                      stroke="var(--accent)"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: 'var(--accent)' }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="min"
                      name="Mínimo"
                      stroke="#059669"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="max"
                      name="Máximo"
                      stroke="#DC2626"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      dot={false}
                    />
                  </>
                ) : (
                  <>
                    <ReferenceLine y={50} stroke="#DC2626" strokeDasharray="4 4" strokeWidth={1} />
                    <ReferenceLine y={30} stroke="#D97706" strokeDasharray="4 4" strokeWidth={1} />
                    <Line
                      type="monotone"
                      dataKey="pct"
                      name="% Salário"
                      stroke="var(--accent)"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: 'var(--accent)' }}
                      activeDot={{ r: 5 }}
                    />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {view === 'pct' && (
          <p className="text-xs text-muted-foreground text-center mt-1">
            Linha vermelha = 50% · Linha laranja = 30% do salário
          </p>
        )}
      </div>
    </div>
  );
}
