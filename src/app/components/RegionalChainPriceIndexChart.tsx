'use client';

import React, { useEffect, useState, useCallback } from 'react';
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
import { createClient } from '@/lib/supabase/client';
import DataErrorState from '@/components/ui/DataErrorState';
import { ChevronDown, ChevronUp, MapPin } from 'lucide-react';

// ── Brazilian regions and states ──────────────────────────────────────────────
const REGIONS: { label: string; states: { code: string; name: string }[] }[] = [
  {
    label: 'Sul',
    states: [
      { code: 'RS', name: 'Rio Grande do Sul' },
      { code: 'SC', name: 'Santa Catarina' },
      { code: 'PR', name: 'Paraná' },
    ],
  },
  {
    label: 'Sudeste',
    states: [
      { code: 'SP', name: 'São Paulo' },
      { code: 'RJ', name: 'Rio de Janeiro' },
      { code: 'MG', name: 'Minas Gerais' },
      { code: 'ES', name: 'Espírito Santo' },
    ],
  },
  {
    label: 'Centro-Oeste',
    states: [
      { code: 'GO', name: 'Goiás' },
      { code: 'MT', name: 'Mato Grosso' },
      { code: 'MS', name: 'Mato Grosso do Sul' },
      { code: 'DF', name: 'Distrito Federal' },
    ],
  },
  {
    label: 'Norte',
    states: [
      { code: 'AM', name: 'Amazonas' },
      { code: 'PA', name: 'Pará' },
      { code: 'RO', name: 'Rondônia' },
      { code: 'AC', name: 'Acre' },
      { code: 'RR', name: 'Roraima' },
      { code: 'AP', name: 'Amapá' },
      { code: 'TO', name: 'Tocantins' },
    ],
  },
  {
    label: 'Nordeste',
    states: [
      { code: 'BA', name: 'Bahia' },
      { code: 'PE', name: 'Pernambuco' },
      { code: 'CE', name: 'Ceará' },
      { code: 'MA', name: 'Maranhão' },
      { code: 'PB', name: 'Paraíba' },
      { code: 'RN', name: 'Rio Grande do Norte' },
      { code: 'AL', name: 'Alagoas' },
      { code: 'SE', name: 'Sergipe' },
      { code: 'PI', name: 'Piauí' },
    ],
  },
];

interface ChainRow {
  chainId: string;
  chainName: string;
  shortName: string;
  state: string;
  index: number;
  avgPrice: number;
  totalSum: number;
  productsTracked: number;
}

interface TooltipPayloadItem {
  value: number;
  payload: ChainRow;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0];
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[200px]">
      <p className="font-semibold text-foreground mb-1">{d.payload.chainName}</p>
      <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
        <MapPin size={10} />
        {d.payload.state}
      </p>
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

// ── State selector dropdown ───────────────────────────────────────────────────
interface StateSelectorProps {
  selectedStates: string[];
  onChange: (states: string[]) => void;
}

function StateSelector({ selectedStates, onChange }: StateSelectorProps) {
  const [open, setOpen] = useState(false);

  function toggleState(code: string) {
    if (selectedStates.includes(code)) {
      onChange(selectedStates.filter((s) => s !== code));
    } else {
      onChange([...selectedStates, code]);
    }
  }

  function toggleRegion(regionStates: string[]) {
    const codes = regionStates.map((s) => s);
    const allSelected = codes.every((c) => selectedStates.includes(c));
    if (allSelected) {
      onChange(selectedStates.filter((s) => !codes.includes(s)));
    } else {
      const toAdd = codes.filter((c) => !selectedStates.includes(c));
      onChange([...selectedStates, ...toAdd]);
    }
  }

  const label =
    selectedStates.length === 0
      ? 'Selecionar estados…'
      : selectedStates.length === 1
        ? selectedStates[0]
        : `${selectedStates.length} estados selecionados`;

  return (
    <div className="relative">
      <button
        aria-expanded={open}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-card text-sm text-foreground hover:bg-muted transition-colors min-w-[200px] justify-between"
      >
        <span className="truncate">{label}</span>
        {open ? (
          <ChevronUp size={14} className="text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown size={14} className="text-muted-foreground shrink-0" />
        )}
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-card border border-border rounded-xl shadow-elevated w-72 max-h-80 overflow-y-auto p-2">
          {REGIONS.map((region) => {
            const regionCodes = region.states.map((s) => s.code);
            const allSelected = regionCodes.every((c) => selectedStates.includes(c));
            const someSelected = regionCodes.some((c) => selectedStates.includes(c));
            return (
              <div key={region.label} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleRegion(regionCodes)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted text-left"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                      allSelected
                        ? 'bg-primary border-primary'
                        : someSelected
                          ? 'bg-primary/40 border-primary'
                          : 'border-border'
                    }`}
                  >
                    {(allSelected || someSelected) && (
                      <span className="block w-1.5 h-1.5 rounded-sm bg-white" />
                    )}
                  </span>
                  <span className="text-xs font-semibold text-foreground uppercase tracking-wide">
                    Região {region.label}
                  </span>
                </button>
                <div className="pl-4">
                  {region.states.map((st) => (
                    <button
                      key={st.code}
                      type="button"
                      onClick={() => toggleState(st.code)}
                      className="w-full flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-muted text-left"
                    >
                      <span
                        className={`w-3 h-3 rounded border flex items-center justify-center shrink-0 ${
                          selectedStates.includes(st.code)
                            ? 'bg-primary border-primary'
                            : 'border-border'
                        }`}
                      >
                        {selectedStates.includes(st.code) && (
                          <span className="block w-1.5 h-1.5 rounded-sm bg-white" />
                        )}
                      </span>
                      <span className="text-xs text-foreground">
                        <span className="font-mono text-muted-foreground mr-1">{st.code}</span>
                        {st.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function RegionalChainPriceIndexChart({ refreshKey }: { refreshKey?: number }) {
  const [selectedStates, setSelectedStates] = useState<string[]>(['RS', 'SC', 'PR']);
  const [data, setData] = useState<ChainRow[]>([]);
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

      const [chainsRes, cestaRes, extraRes] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name, color, state')
          .eq('enabled', true)
          .in('state', selectedStates),
        supabase
          .from('cesta_basica_chain_prices')
          .select('chain_id, price, item_id')
          .eq('in_stock', true),
        supabase
          .from('chain_prices')
          .select('chain_id, price, product_id')
          .eq('in_stock', true)
          .limit(30 * 50),
      ]);

      if (chainsRes.error) throw new Error(chainsRes.error.message);

      const chains = chainsRes.data ?? [];
      if (!chains.length) {
        setData([]);
        setLoading(false);
        return;
      }

      const chainIds = new Set(chains.map((c) => c.id));

      // Build price rows filtered to selected chains
      const cestaRows: { chain_id: string; price: number }[] = [];
      if (!cestaRes.error && cestaRes.data) {
        for (const r of cestaRes.data) {
          if (chainIds.has(r.chain_id))
            cestaRows.push({ chain_id: r.chain_id, price: Number(r.price) });
        }
      }

      const extraRows: { chain_id: string; price: number }[] = [];
      let distinctExtraCount = 0;
      if (!extraRes.error && extraRes.data) {
        const seenProducts = new Set<string>();
        for (const r of extraRes.data) {
          if (!seenProducts.has(r.product_id)) seenProducts.add(r.product_id);
          if (seenProducts.size > 30) break;
        }
        const top30 = new Set(Array.from(seenProducts).slice(0, 30));
        distinctExtraCount = top30.size;
        for (const r of extraRes.data) {
          if (top30.has(r.product_id) && chainIds.has(r.chain_id)) {
            extraRows.push({ chain_id: r.chain_id, price: Number(r.price) });
          }
        }
      }

      const allPrices = [...cestaRows, ...extraRows];
      if (!allPrices.length) {
        setData([]);
        setLoading(false);
        return;
      }

      const cestaItemCount = cestaRes.data ? new Set(cestaRes.data.map((r) => r.item_id)).size : 0;
      const totalDistinctProducts = cestaItemCount + distinctExtraCount;

      const globalAvg = allPrices.reduce((s, p) => s + p.price, 0) / allPrices.length;

      const byChain: Record<string, number[]> = {};
      for (const p of allPrices) {
        if (!byChain[p.chain_id]) byChain[p.chain_id] = [];
        byChain[p.chain_id].push(p.price);
      }

      const stateMap: Record<string, string> = {};
      for (const c of chains) stateMap[c.id] = c.state ?? '';

      const result: ChainRow[] = chains
        .filter((c) => byChain[c.id] && byChain[c.id].length > 0)
        .map((c) => {
          const prices = byChain[c.id];
          const avgPrice = prices.reduce((s, v) => s + v, 0) / prices.length;
          const totalSum = prices.reduce((s, v) => s + v, 0);
          const index = globalAvg > 0 ? Math.round((avgPrice / globalAvg) * 1000) / 10 : 100;
          return {
            chainId: c.id,
            chainName: c.name,
            shortName: c.short_name ?? c.name,
            state: stateMap[c.id] ?? '',
            index,
            avgPrice: Math.round(avgPrice * 100) / 100,
            totalSum: Math.round(totalSum * 100) / 100,
            productsTracked: totalDistinctProducts,
          };
        })
        .sort((a, b) => b.index - a.index);

      setData(result);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'Erro ao carregar dados regionais');
      setData([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedStates, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  const chartHeight = Math.max(280, data.length * 28);

  const stateLabel =
    selectedStates.length > 0 ? selectedStates.join(', ') : 'nenhum estado selecionado';

  return (
    <div className="card p-5 h-full">
      <div className="mb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="section-header">Índice de Preços por Rede — Regional</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Base 100 = média dos estados selecionados · acima de 100 = mais caro
          </p>
        </div>
        <StateSelector selectedStates={selectedStates} onChange={setSelectedStates} />
      </div>

      {selectedStates.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[280px] text-muted-foreground gap-2">
          <MapPin size={28} className="opacity-40" />
          <p className="text-sm">Selecione ao menos um estado para visualizar o índice.</p>
        </div>
      ) : loading ? (
        <div className="animate-pulse bg-muted rounded-xl h-[280px] w-full" />
      ) : error ? (
        <DataErrorState kind="unknown" message={error} onRetry={load} minHeight="min-h-[280px]" />
      ) : data.length === 0 ? (
        <DataErrorState
          kind="empty"
          message={`Nenhuma rede encontrada para: ${stateLabel}. Execute uma varredura ou adicione redes para esses estados.`}
          onRetry={load}
          minHeight="min-h-[280px]"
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
              width={80}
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
