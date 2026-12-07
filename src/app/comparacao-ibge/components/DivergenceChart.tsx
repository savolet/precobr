'use client';

import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from 'recharts';
import { EconomicStrata, StrataBasket } from './ibgeData';
import { TrendingUp, TrendingDown, AlertTriangle, Info } from 'lucide-react';

interface DivergenceChartProps {
  strata: EconomicStrata[];
  baskets: StrataBasket[];
  selectedStrata: string;
  selectedQuarter: string;
}

interface TooltipPayload {
  name: string;
  value: number;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-lg text-xs">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 mb-1">
          <span
            className="w-2 h-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-semibold text-foreground">
            {p.name.includes('%') ? `${p.value.toFixed(2)}%` : `R$ ${p.value.toFixed(2)}`}
          </span>
        </div>
      ))}
    </div>
  );
}

function signed(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

export default function DivergenceChart({
  strata,
  baskets,
  selectedStrata,
  selectedQuarter,
}: DivergenceChartProps) {
  const singleBasket = useMemo(
    () =>
      selectedStrata !== 'all'
        ? (baskets.find((b) => b.strataId === selectedStrata) ?? null)
        : null,
    [baskets, selectedStrata]
  );

  const barData = useMemo(() => {
    if (selectedStrata !== 'all') return [];
    return baskets
      .filter((b) => b.divergencePct !== null)
      .map((b) => {
        const s = strata.find((x) => x.id === b.strataId);
        return {
          name: s?.label ?? b.strataId,
          strataId: b.strataId,
          color: s?.color ?? '#64748b',
          'PrecoBR (R$)': b.totalPrecobr,
          'IBGE/IPCA (R$)': b.totalIbge,
          'Divergência (%)': b.divergencePct as number,
          'Divergência (R$)': b.divergenceR$ as number,
        };
      });
  }, [baskets, strata, selectedStrata]);

  const hasAnyReference = baskets.some((b) => b.divergencePct !== null);
  const aboveCount = barData.filter((d) => d['Divergência (%)'] > 0).length;

  if (!hasAnyReference) {
    return (
      <div className="card p-6 flex items-start gap-3">
        <Info size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-sm font-semibold text-foreground">
            Sem preços de referência IBGE/IPCA para {selectedQuarter}
          </p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Os preços PrecoBR vêm das varreduras da cesta básica. Para calcular a divergência, um
            administrador precisa informar os preços de referência IBGE/IPCA deste trimestre no
            painel &quot;Referências IBGE/IPCA&quot; abaixo.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div
        className={`grid gap-3 ${selectedStrata === 'all' ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'}`}
      >
        {selectedStrata === 'all' ? (
          baskets.map((b) => {
            const s = strata.find((x) => x.id === b.strataId);
            const up = (b.divergencePct ?? 0) >= 0;
            return (
              <div
                key={b.strataId}
                className="card p-4 border-l-4"
                style={{ borderLeftColor: s?.color }}
              >
                <p className="metric-label mb-1">{s?.label ?? b.strataId}</p>
                {b.divergencePct === null ? (
                  <p className="text-xs text-muted-foreground">
                    Sem referência IBGE neste trimestre
                  </p>
                ) : (
                  <>
                    <p className="text-lg font-bold text-foreground tabular-nums">
                      R$ {b.totalPrecobr.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      IBGE: R$ {b.totalIbge.toFixed(2)}
                    </p>
                    <div className="flex items-center gap-1 mt-1.5">
                      {up ? (
                        <TrendingUp size={10} className="text-danger" />
                      ) : (
                        <TrendingDown size={10} className="text-success" />
                      )}
                      <span
                        className={`text-xs font-semibold ${up ? 'text-danger' : 'text-success'}`}
                      >
                        {signed(b.divergencePct)} {up ? 'acima' : 'abaixo'}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {b.itemsWithReference}/{b.totalItems} itens com referência
                    </p>
                  </>
                )}
              </div>
            );
          })
        ) : singleBasket && singleBasket.divergencePct !== null ? (
          <>
            <div className="card p-4">
              <p className="metric-label mb-1">Total PrecoBR</p>
              <p className="text-xl font-bold text-foreground tabular-nums">
                R$ {singleBasket.totalPrecobr.toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Preços reais coletados</p>
            </div>
            <div className="card p-4">
              <p className="metric-label mb-1">Total IBGE/IPCA</p>
              <p className="text-xl font-bold text-foreground tabular-nums">
                R$ {singleBasket.totalIbge.toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Referência cadastrada</p>
            </div>
            <div className="card p-4 border-l-4 border-l-danger/50">
              <p className="metric-label mb-1">Divergência (%)</p>
              <p
                className={`text-xl font-bold tabular-nums ${singleBasket.divergencePct >= 0 ? 'text-danger' : 'text-success'}`}
              >
                {signed(singleBasket.divergencePct)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {singleBasket.divergencePct >= 0
                  ? 'PrecoBR acima do IBGE'
                  : 'PrecoBR abaixo do IBGE'}
              </p>
            </div>
            <div className="card p-4 border-l-4 border-l-accent/50">
              <p className="metric-label mb-1">Divergência (R$)</p>
              <p className="text-xl font-bold text-accent tabular-nums">
                R$ {(singleBasket.divergenceR$ ?? 0).toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {singleBasket.itemsWithReference}/{singleBasket.totalItems} itens com referência
              </p>
            </div>
          </>
        ) : (
          <div className="card p-4 col-span-full">
            <p className="text-xs text-muted-foreground">
              Sem referência IBGE/IPCA para este estrato em {selectedQuarter}.
            </p>
          </div>
        )}
      </div>

      {selectedStrata === 'all' && barData.length > 0 && (
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="section-header">Comparação por Estrato — {selectedQuarter}</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Valor total da cesta PrecoBR vs. IBGE/IPCA por classe econômica (itens com
                referência)
              </p>
            </div>
            {aboveCount > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 bg-danger/10 rounded-full">
                <AlertTriangle size={11} className="text-danger" />
                <span className="text-xs font-semibold text-danger">
                  PrecoBR acima do IBGE em {aboveCount} de {barData.length} classes
                </span>
              </div>
            )}
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              accessibilityLayer
              data={barData}
              margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
              <YAxis
                tickFormatter={(v) => `R$${Number(v).toFixed(0)}`}
                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="PrecoBR (R$)" radius={[3, 3, 0, 0]}>
                {barData.map((entry, index) => (
                  <Cell key={`cell-precobr-${index}`} fill={entry.color} fillOpacity={0.9} />
                ))}
              </Bar>
              <Bar
                dataKey="IBGE/IPCA (R$)"
                fill="var(--muted-foreground)"
                fillOpacity={0.5}
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {selectedStrata === 'all' && barData.length > 0 && (
        <div className="card p-5">
          <h2 className="section-header mb-1">Divergência Percentual por Estrato</h2>
          <p className="text-xs text-muted-foreground mb-4">
            % de diferença do PrecoBR em relação ao IBGE/IPCA em cada classe
          </p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart
              accessibilityLayer
              data={barData}
              margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
              <YAxis
                tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Bar dataKey="Divergência (%)" radius={[3, 3, 0, 0]}>
                {barData.map((entry, index) => (
                  <Cell key={`cell-div-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
