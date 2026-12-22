'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
  Legend,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { chainStatesIn, stateOrReachFilter } from '@/lib/chainStates';
import { fetchAllRows } from '@/lib/fetchAllRows';
import DataErrorState from '@/components/ui/DataErrorState';
import { TrendingUp, TrendingDown, Minus, Calendar } from 'lucide-react';

interface YoYRegionalTrendsProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface StateYoY {
  state: string;
  stateName: string;
  currentAvg: number;
  prevYearAvg: number;
  yoyPct: number;
  productCount: number;
  chainCount: number;
}

interface CategoryYoY {
  category: string;
  yoyPct: number;
  currentAvg: number;
  prevYearAvg: number;
  count: number;
}

const STATE_NAMES: Record<string, string> = {
  RS: 'Rio Grande do Sul',
  SC: 'Santa Catarina',
  PR: 'Paraná',
  SP: 'São Paulo',
  RJ: 'Rio de Janeiro',
  MG: 'Minas Gerais',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  DF: 'Distrito Federal',
  AM: 'Amazonas',
  PA: 'Pará',
  RO: 'Rondônia',
  AC: 'Acre',
  RR: 'Roraima',
  AP: 'Amapá',
  TO: 'Tocantins',
  BA: 'Bahia',
  PE: 'Pernambuco',
  CE: 'Ceará',
  MA: 'Maranhão',
  PB: 'Paraíba',
  RN: 'Rio Grande do Norte',
  AL: 'Alagoas',
  SE: 'Sergipe',
  PI: 'Piauí',
};

interface TooltipPayload {
  value: number;
  name: string;
  color: string;
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[200px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex justify-between gap-4 mt-1">
          <span className="text-muted-foreground">{p.name}</span>
          <span className="font-bold tabular-nums" style={{ color: p.color }}>
            {typeof p.value === 'number' && p.name.includes('%')
              ? `${p.value > 0 ? '+' : ''}${p.value.toFixed(2)}%`
              : typeof p.value === 'number'
                ? `R$ ${p.value.toFixed(2)}`
                : p.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function TrendBadge({ pct }: { pct: number }) {
  if (Math.abs(pct) < 0.5)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
        <Minus size={11} /> Estável
      </span>
    );
  const up = pct > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-bold ${up ? 'text-danger' : 'text-success'}`}
    >
      {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {up ? '+' : ''}
      {pct.toFixed(1)}%
    </span>
  );
}

export default function YoYRegionalTrends({ selectedStates, refreshKey }: YoYRegionalTrendsProps) {
  const [stateData, setStateData] = useState<StateYoY[]>([]);
  const [categoryData, setCategoryData] = useState<CategoryYoY[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'states' | 'categories'>('states');

  const load = useCallback(async () => {
    if (selectedStates.length === 0) {
      setStateData([]);
      setCategoryData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();

      // Get chains for selected states
      const { data: chains, error: chainsErr } = await supabase
        .from('supermarket_chains')
        .select('id, state, reach_states')
        .eq('enabled', true)
        .or(stateOrReachFilter(selectedStates));
      if (chainsErr) throw new Error(chainsErr.message);

      // rede de vários estados (Muffato PR+SP, Oba SP+DF+GO) entra em cada estado selecionado onde atua
      const chainStateMap: Record<string, string[]> = {};
      for (const c of chains ?? []) chainStateMap[c.id] = chainStatesIn(c, selectedStates);
      const chainIds = Object.keys(chainStateMap);

      if (chainIds.length === 0) {
        setStateData([]);
        setCategoryData([]);
        setLoading(false);
        return;
      }

      // Use cesta_basica_chain_prices which has price_prev_year (paged: 1000-row response cap)
      type YoYRow = {
        chain_id: string;
        price: number;
        price_prev_year: number | null;
        cesta_basica_items: { name: string; category: string } | null;
      };
      let prices: YoYRow[] = [];
      let pricesErr: Error | null = null;
      try {
        prices = await fetchAllRows<YoYRow>(
          (from, to) =>
            supabase
              .from('cesta_basica_chain_prices')
              .select('chain_id, price, price_prev_year, cesta_basica_items(name, category)')
              .eq('in_stock', true)
              .in('chain_id', chainIds)
              .not('price_prev_year', 'is', null)
              .order('id')
              .range(from, to) as unknown as PromiseLike<{
              data: YoYRow[] | null;
              error: { message: string } | null;
            }>
        );
      } catch (e) {
        pricesErr = e as Error;
      }
      if (pricesErr) throw new Error(pricesErr.message);

      // Aggregate by state
      const byState: Record<string, { current: number[]; prev: number[]; chainIds: Set<string> }> =
        {};
      const byCat: Record<string, { current: number[]; prev: number[] }> = {};

      for (const p of prices ?? []) {
        if (!p.price_prev_year) continue;
        const pStates = chainStateMap[p.chain_id];
        if (!pStates || pStates.length === 0) continue;
        const item = p.cesta_basica_items as { name: string; category: string } | null;
        const cat = item?.category ?? 'Outros';

        for (const state of pStates) {
          if (!byState[state]) byState[state] = { current: [], prev: [], chainIds: new Set() };
          byState[state].current.push(Number(p.price));
          byState[state].prev.push(Number(p.price_prev_year));
          byState[state].chainIds.add(p.chain_id);
        }

        if (!byCat[cat]) byCat[cat] = { current: [], prev: [] };
        byCat[cat].current.push(Number(p.price));
        byCat[cat].prev.push(Number(p.price_prev_year));
      }

      const stateRows: StateYoY[] = selectedStates
        .filter((s) => byState[s])
        .map((s) => {
          const d = byState[s];
          const cur = d.current.reduce((a, b) => a + b, 0) / d.current.length;
          const prev = d.prev.reduce((a, b) => a + b, 0) / d.prev.length;
          const yoy = prev > 0 ? ((cur - prev) / prev) * 100 : 0;
          return {
            state: s,
            stateName: STATE_NAMES[s] ?? s,
            currentAvg: cur,
            prevYearAvg: prev,
            yoyPct: yoy,
            productCount: d.current.length,
            chainCount: d.chainIds.size,
          };
        })
        .sort((a, b) => b.yoyPct - a.yoyPct);

      const catRows: CategoryYoY[] = Object.entries(byCat)
        .map(([cat, d]) => {
          const cur = d.current.reduce((a, b) => a + b, 0) / d.current.length;
          const prev = d.prev.reduce((a, b) => a + b, 0) / d.prev.length;
          const yoy = prev > 0 ? ((cur - prev) / prev) * 100 : 0;
          return {
            category: cat,
            yoyPct: yoy,
            currentAvg: cur,
            prevYearAvg: prev,
            count: d.current.length,
          };
        })
        .sort((a, b) => b.yoyPct - a.yoyPct);

      setStateData(stateRows);
      setCategoryData(catRows);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'Erro ao carregar tendências anuais');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedStates, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  const chartData =
    activeTab === 'states'
      ? stateData.map((d) => ({
          label: d.state,
          fullLabel: d.stateName,
          yoyPct: parseFloat(d.yoyPct.toFixed(2)),
          currentAvg: parseFloat(d.currentAvg.toFixed(2)),
          prevAvg: parseFloat(d.prevYearAvg.toFixed(2)),
        }))
      : categoryData.map((d) => ({
          label: d.category.length > 14 ? d.category.slice(0, 13) + '…' : d.category,
          fullLabel: d.category,
          yoyPct: parseFloat(d.yoyPct.toFixed(2)),
          currentAvg: parseFloat(d.currentAvg.toFixed(2)),
          prevAvg: parseFloat(d.prevYearAvg.toFixed(2)),
        }));

  const overallYoY =
    stateData.length > 0 ? stateData.reduce((s, d) => s + d.yoyPct, 0) / stateData.length : null;

  return (
    <div className="card">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-info/10">
            <Calendar size={16} className="text-info" />
          </div>
          <div>
            <h2 className="section-header">Tendências Ano a Ano (YoY)</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Variação de preços vs. mesmo período do ano anterior
            </p>
          </div>
        </div>
        {/* Summary badge */}
        {overallYoY !== null && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-muted-foreground">Média regional:</span>
            <TrendBadge pct={overallYoY} />
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="px-5 pt-4 flex gap-2">
        {(['states', 'categories'] as const).map((tab) => (
          <button
            aria-pressed={activeTab === tab}
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${activeTab === tab ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
          >
            {tab === 'states' ? 'Por Estado' : 'Por Categoria'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-5 animate-pulse bg-muted rounded-xl mx-5 my-4 h-[300px]" />
      ) : error ? (
        <div className="p-5">
          <DataErrorState kind="unknown" message={error} onRetry={load} />
        </div>
      ) : chartData.length === 0 ? (
        <div className="p-5">
          <DataErrorState
            kind="empty"
            message="Sem dados de variação anual para os estados selecionados."
            onRetry={load}
          />
        </div>
      ) : (
        <>
          {/* Chart */}
          <div className="px-5 pt-4 pb-2">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart
                accessibilityLayer
                data={chartData}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{
                    fontSize: 11,
                    fill: 'var(--muted-foreground)',
                    fontFamily: 'var(--font-sans)',
                  }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  yAxisId="pct"
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`}
                  tick={{
                    fontSize: 10,
                    fill: 'var(--muted-foreground)',
                    fontFamily: 'var(--font-sans)',
                  }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <YAxis
                  yAxisId="price"
                  orientation="right"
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
                <Tooltip
                  content={<CustomTooltip />}
                  cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                  formatter={(value) => (
                    <span style={{ color: 'var(--muted-foreground)' }}>{value}</span>
                  )}
                />
                <ReferenceLine yAxisId="pct" y={0} stroke="var(--border)" strokeWidth={1.5} />
                <Bar
                  yAxisId="pct"
                  dataKey="yoyPct"
                  name="Variação YoY %"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                >
                  {chartData.map((entry, i) => (
                    <Cell
                      key={i}
                      fill={entry.yoyPct > 0 ? '#ef4444' : '#22c55e'}
                      fillOpacity={0.8}
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="price"
                  type="monotone"
                  dataKey="currentAvg"
                  name="Preço Atual (R$)"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#6366f1' }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  yAxisId="price"
                  type="monotone"
                  dataKey="prevAvg"
                  name="Preço Ano Anterior (R$)"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 3, fill: '#94a3b8' }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* State cards (only in states tab) */}
          {activeTab === 'states' && stateData.length > 0 && (
            <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-2">
              {stateData.map((d) => (
                <div
                  key={d.state}
                  className="rounded-xl border border-border bg-muted/30 p-3.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-xs font-bold text-foreground bg-muted px-1.5 py-0.5 rounded">
                        {d.state}
                      </span>
                      <span className="text-xs text-muted-foreground truncate">{d.stateName}</span>
                    </div>
                    <p className="text-lg font-bold tabular-nums text-foreground">
                      R$ {d.currentAvg.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Anterior: R$ {d.prevYearAvg.toFixed(2)} · {d.chainCount} rede
                      {d.chainCount !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="shrink-0 mt-0.5">
                    <TrendBadge pct={d.yoyPct} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Category rows (only in categories tab) */}
          {activeTab === 'categories' && categoryData.length > 0 && (
            <div className="px-5 pb-5 mt-2 overflow-x-auto scrollbar-thin">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th
                      scope="col"
                      className="text-left py-2 text-xs font-medium text-muted-foreground"
                    >
                      Categoria
                    </th>
                    <th
                      scope="col"
                      className="text-right py-2 text-xs font-medium text-muted-foreground"
                    >
                      Preço Atual
                    </th>
                    <th
                      scope="col"
                      className="text-right py-2 text-xs font-medium text-muted-foreground"
                    >
                      Ano Anterior
                    </th>
                    <th
                      scope="col"
                      className="text-right py-2 text-xs font-medium text-muted-foreground"
                    >
                      Variação YoY
                    </th>
                    <th
                      scope="col"
                      className="text-right py-2 text-xs font-medium text-muted-foreground"
                    >
                      Registros
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {categoryData.map((d) => (
                    <tr
                      key={d.category}
                      className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 font-medium text-foreground">{d.category}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-foreground">
                        R$ {d.currentAvg.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                        R$ {d.prevYearAvg.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right">
                        <TrendBadge pct={d.yoyPct} />
                      </td>
                      <td className="py-2.5 text-right text-xs text-muted-foreground tabular-nums">
                        {d.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
