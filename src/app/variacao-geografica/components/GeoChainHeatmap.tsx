'use client';

import type { GeoPriceRow, GeoChainRef, GeoProductRef } from '../types';
import React, { useEffect, useState, useCallback } from 'react';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import DataErrorState from '@/components/ui/DataErrorState';
import { classifyError, type SupabaseErrorKind } from '@/lib/supabaseValidation';

interface GeoChainHeatmapProps {
  selectedState: string;
  selectedChain: string;
  refreshKey: number;
}

interface ChainCategoryData {
  category: string;
  [chainId: string]: number | string;
}

interface ChainMeta {
  id: string;
  name: string;
  shortName: string;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
  chainMeta: Record<string, ChainMeta>;
}

function CustomTooltip({ active, payload, label, chainMeta }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-lg text-sm">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload
        .filter((p) => p.value > 0)
        .map((p) => (
          <div key={p.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
              <span className="text-muted-foreground">
                {chainMeta[p.name]?.shortName ?? p.name}
              </span>
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              R$ {Number(p.value).toFixed(2)}
            </span>
          </div>
        ))}
    </div>
  );
}

export default function GeoChainHeatmap({ selectedChain, refreshKey }: GeoChainHeatmapProps) {
  const [chartData, setChartData] = useState<ChainCategoryData[]>([]);
  const [chainMeta, setChainMeta] = useState<Record<string, ChainMeta>>({});
  const [visibleChains, setVisibleChains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    const supabase = createClient();

    // Paginated: a single PostgREST response is capped at ~1000 rows (chain_prices has thousands).
    const { data, error } = await fetchAllRowsResult<GeoPriceRow>((from, to) => {
      let q = supabase
        .from('chain_prices')
        .select(
          'chain_id, price, products(category), supermarket_chains(id, name, short_name, color)'
        )
        .eq('in_stock', true)
        .order('id', { ascending: true })
        .range(from, to);
      if (selectedChain !== 'all') q = q.eq('chain_id', selectedChain);
      return q;
    });

    if (error) {
      setErrorKind(classifyError(error));
      setErrorMsg(error.message);
      setLoading(false);
      return;
    }

    if (!data || data.length === 0) {
      setErrorKind('empty');
      setErrorMsg('Nenhum dado de preço disponível para os filtros selecionados.');
      setLoading(false);
      return;
    }

    // Validate that at least some rows have valid prices
    const hasValidPrices = data.some((r) => r.price !== null && Number(r.price) > 0);
    if (!hasValidPrices) {
      setErrorKind('incomplete');
      setErrorMsg('Preços retornados são todos nulos ou zero.');
      setLoading(false);
      return;
    }

    // Build chain meta
    const metaMap: Record<string, ChainMeta> = {};
    for (const row of data) {
      const sc = row.supermarket_chains as GeoChainRef | null;
      if (sc && !metaMap[row.chain_id]) {
        metaMap[row.chain_id] = {
          id: row.chain_id,
          name: sc.name,
          shortName: sc.short_name || sc.name,
          color: sc.color || '#6B7280',
        };
      }
    }

    // Aggregate avg price per category per chain
    const catChainMap: Record<string, Record<string, { total: number; count: number }>> = {};
    for (const row of data) {
      const cat = (row.products as GeoProductRef | null)?.category || 'Outros';
      const cid = row.chain_id;
      if (!catChainMap[cat]) catChainMap[cat] = {};
      if (!catChainMap[cat][cid]) catChainMap[cat][cid] = { total: 0, count: 0 };
      catChainMap[cat][cid].total += Number(row.price);
      catChainMap[cat][cid].count += 1;
    }

    const allChainIds = Object.keys(metaMap);
    const categories = Object.keys(catChainMap).sort();

    const built: ChainCategoryData[] = categories.map((cat) => {
      const row: ChainCategoryData = { category: cat };
      for (const cid of allChainIds) {
        const agg = catChainMap[cat]?.[cid];
        row[cid] = agg && agg.count > 0 ? parseFloat((agg.total / agg.count).toFixed(2)) : 0;
      }
      return row;
    });

    setChartData(built);
    setChainMeta(metaMap);
    setVisibleChains(allChainIds);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedChain, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  const chains = selectedChain === 'all' ? visibleChains : [selectedChain];

  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="section-header">Preço Médio por Rede e Categoria</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {selectedChain === 'all'
              ? 'Comparativo entre redes por categoria de produto'
              : `Categorias da rede selecionada`}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center min-h-[280px]">
          <div className="text-sm text-muted-foreground animate-pulse">Carregando dados...</div>
        </div>
      ) : errorKind ? (
        <DataErrorState
          kind={errorKind}
          message={errorMsg}
          onRetry={load}
          minHeight="min-h-[280px]"
        />
      ) : chartData.length === 0 ? (
        <DataErrorState
          kind="empty"
          message="Nenhum dado disponível para os filtros selecionados."
          onRetry={load}
          minHeight="min-h-[280px]"
        />
      ) : (
        <div className="flex-1 min-h-0" style={{ minHeight: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              accessibilityLayer
              data={chartData}
              margin={{ top: 4, right: 8, left: 0, bottom: 4 }}
              barCategoryGap="20%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="category"
                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `R$${v}`}
                width={48}
              />
              <Tooltip content={<CustomTooltip chainMeta={chainMeta} />} />
              <Legend
                formatter={(value) => chainMeta[value]?.shortName ?? value}
                wrapperStyle={{ fontSize: 11 }}
              />
              {chains.map((cid) => (
                <Bar
                  key={cid}
                  dataKey={cid}
                  name={cid}
                  fill={chainMeta[cid]?.color ?? '#64748b'}
                  radius={[3, 3, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
