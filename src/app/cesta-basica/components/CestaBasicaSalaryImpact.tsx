'use client';

import React, { useMemo } from 'react';
import {
  useCestaBasicaData,
  computeBasketTotal,
  inflationPct,
  LoadingSkeleton,
  ErrorState,
} from './cestaBasicaUtils';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from 'recharts';
import { Wallet, AlertTriangle, CheckCircle, TrendingUp } from 'lucide-react';
import { SALARIO_MINIMO } from '@/lib/constants';
import DataNotice from '@/components/DataNotice';

const SALARY_MULTIPLES = [1, 1.5, 2, 3, 5];

interface SalaryRow {
  label: string;
  salary: number;
  pct: number;
  status: 'critical' | 'warning' | 'moderate' | 'ok';
  remaining: number;
}

function getSalaryStatus(pct: number): SalaryRow['status'] {
  if (pct >= 60) return 'critical';
  if (pct >= 40) return 'warning';
  if (pct >= 25) return 'moderate';
  return 'ok';
}

const STATUS_CONFIG = {
  critical: {
    label: 'Crítico',
    color: '#DC2626',
    bg: 'bg-danger/10',
    text: 'text-danger',
    icon: AlertTriangle,
  },
  warning: {
    label: 'Elevado',
    color: '#D97706',
    bg: 'bg-warning/10',
    text: 'text-warning',
    icon: TrendingUp,
  },
  moderate: {
    label: 'Moderado',
    color: '#0369A1',
    bg: 'bg-info/10',
    text: 'text-info',
    icon: Wallet,
  },
  ok: {
    label: 'Confortável',
    color: '#059669',
    bg: 'bg-success/10',
    text: 'text-success',
    icon: CheckCircle,
  },
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; payload: { salary: number; label: string; remaining: number } }>;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-xs">
      <p className="font-semibold text-foreground mb-1">{d.label}</p>
      <p className="text-muted-foreground">
        Salário: <span className="text-foreground font-medium">R$ {d.salary.toFixed(2)}</span>
      </p>
      <p className="text-muted-foreground">
        Cesta: <span className="text-danger font-medium">{payload[0].value.toFixed(1)}%</span>
      </p>
      <p className="text-muted-foreground">
        Sobra: <span className="text-success font-medium">R$ {d.remaining.toFixed(2)}</span>
      </p>
    </div>
  );
}

export default function CestaBasicaSalaryImpact() {
  const { items, comparableItems, chainPrices, chains, loading, error } = useCestaBasicaData();

  const cheapestChain = useMemo(() => {
    if (!chains.length || !items.length) return null;
    const totals = chains
      .map((c) => ({
        chain: c,
        ...computeBasketTotal(comparableItems, chainPrices, c.id, items.length),
      }))
      .filter((c) => c.total > 0)
      .sort((a, b) => a.total - b.total);
    return totals[0] ?? null;
  }, [chains, items, comparableItems, chainPrices]);

  const avgBasketCost = useMemo(() => {
    if (!chains.length || !items.length) return 0;
    const totals = chains
      .map((c) => computeBasketTotal(comparableItems, chainPrices, c.id, items.length).total)
      .filter((t) => t > 0);
    return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;
  }, [chains, items, comparableItems, chainPrices]);

  const salaryRows: SalaryRow[] = useMemo(() => {
    if (!avgBasketCost) return [];
    return SALARY_MULTIPLES.map((mult) => {
      const salary = SALARIO_MINIMO * mult;
      const pct = Math.round((avgBasketCost / salary) * 10000) / 100;
      return {
        label: mult === 1 ? '1 SM' : `${mult} SM`,
        salary,
        pct,
        status: getSalaryStatus(pct),
        remaining: Math.round((salary - avgBasketCost) * 100) / 100,
      };
    });
  }, [avgBasketCost]);

  const chartData = useMemo(() => {
    return salaryRows.map((r) => ({
      ...r,
      fill: STATUS_CONFIG[r.status].color,
    }));
  }, [salaryRows]);

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} />;
  if (!avgBasketCost) return null;

  const cheapestInflationMonthly: number | null = cheapestChain?.monthlyPct ?? null;
  const cheapestInflationAnnual: number | null = cheapestChain?.annualPct ?? null;
  const fmtPct = (v: number | null) =>
    v === null ? 'sem dados' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
  const pctClass = (v: number | null) =>
    v === null ? 'text-muted-foreground' : v > 0 ? 'text-danger' : 'text-success';

  return (
    <div className="card overflow-hidden">
      {comparableItems.length < items.length && (
        <div className="p-4 border-b border-border">
          <DataNotice tone="partial" title="Percentuais calculados sobre uma cesta incompleta">
            O valor da cesta usado aqui soma apenas {comparableItems.length} de {items.length} itens
            (os que todas as redes têm, sem hortifruti, carne e pão). Ele é bem menor que a cesta
            DIEESE completa, então os percentuais do salário estão <strong>subestimados</strong> e
            os rótulos abaixo não devem ser lidos como a situação real.
          </DataNotice>
        </div>
      )}
      <div className="px-5 py-4 border-b border-border">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0 mt-0.5">
            <Wallet size={16} className="text-accent" />
          </div>
          <div>
            <h2 className="section-header">Inteligência de Impacto Salarial</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Quanto da cesta básica (média das redes) consome de cada faixa salarial
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Left: salary impact table */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Comprometimento por Faixa
            </p>
            <span className="text-xs text-muted-foreground">
              Cesta média:{' '}
              <span className="font-semibold text-foreground">R$ {avgBasketCost.toFixed(2)}</span>
            </span>
          </div>
          <div className="space-y-2.5">
            {salaryRows.map((row) => {
              const cfg = STATUS_CONFIG[row.status];
              const Icon = cfg.icon;
              return (
                <div
                  key={row.label}
                  className={`rounded-xl p-3.5 ${cfg.bg} border border-transparent`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Icon size={14} className={cfg.text} />
                      <span className="font-semibold text-sm text-foreground">{row.label}</span>
                      <span className="text-xs text-muted-foreground">
                        R$ {row.salary.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-bold tabular-nums ${cfg.text}`}>
                        {row.pct.toFixed(1)}%
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.text}`}
                      >
                        {comparableItems.length < items.length ? 'parcial' : cfg.label}
                      </span>
                    </div>
                  </div>
                  {/* Progress bar */}
                  <div className="w-full bg-white/60 rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(row.pct, 100)}%`,
                        backgroundColor: cfg.color,
                      }}
                    />
                  </div>
                  <div className="flex justify-between mt-1.5 text-xs text-muted-foreground">
                    <span>
                      Sobra:{' '}
                      <span className="font-medium text-foreground">
                        R$ {row.remaining.toFixed(2)}
                      </span>
                    </span>
                    <span>para moradia, transporte, saúde...</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: chart + cheapest chain highlight */}
        <div className="flex flex-col gap-4">
          {/* Bar chart */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
              % do Salário Comprometido com a Cesta
            </p>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  accessibilityLayer
                  data={chartData}
                  margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                  />
                  <ReferenceLine
                    y={50}
                    stroke="#DC2626"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    label={{ value: '50%', position: 'right', fontSize: 10, fill: '#DC2626' }}
                  />
                  <ReferenceLine
                    y={30}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                    label={{ value: '30%', position: 'right', fontSize: 10, fill: '#D97706' }}
                  />
                  <Bar dataKey="pct" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-muted-foreground text-center mt-1">
              Linha vermelha = 50% · Linha laranja = 30% do salário
            </p>
          </div>

          {/* Cheapest chain callout */}
          {cheapestChain && (
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                Melhor Opção: {cheapestChain.chain.name}
              </p>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-2xl font-bold text-foreground tabular-nums">
                    R$ {cheapestChain.total.toFixed(2)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Economia de R$ {(avgBasketCost - cheapestChain.total).toFixed(2)} vs. média
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <div className="text-xs text-muted-foreground">
                    Inflação mensal:{' '}
                    <span className={`font-semibold ${pctClass(cheapestInflationMonthly)}`}>
                      {fmtPct(cheapestInflationMonthly)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Inflação anual:{' '}
                    <span className={`font-semibold ${pctClass(cheapestInflationAnnual)}`}>
                      {fmtPct(cheapestInflationAnnual)}
                    </span>
                  </div>
                </div>
              </div>
              {/* Salary impact for cheapest chain */}
              <div className="mt-3 pt-3 border-t border-border grid grid-cols-3 gap-2">
                {[1, 2, 3].map((mult) => {
                  const salary = SALARIO_MINIMO * mult;
                  const pct = (cheapestChain.total / salary) * 100;
                  return (
                    <div key={mult} className="text-center">
                      <p className="text-xs text-muted-foreground">{mult} SM</p>
                      <p
                        className={`text-sm font-bold tabular-nums ${pct >= 50 ? 'text-danger' : pct >= 30 ? 'text-warning' : 'text-success'}`}
                      >
                        {pct.toFixed(1)}%
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
