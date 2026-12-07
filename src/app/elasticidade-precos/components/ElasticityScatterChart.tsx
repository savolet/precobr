'use client';

import type { ChainPriceJoinRow } from '../types';
import React, { useEffect, useState } from 'react';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { createClient } from '@/lib/supabase/client';
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { AlertCircle, Loader2 } from 'lucide-react';

interface Props {
  selectedCategory: string;
  selectedChain: string;
  timeRange: '30d' | '60d' | '90d';
  refreshKey: number;
}

interface ScatterPoint {
  priceChange: number;
  availability: number;
  productName: string;
  chainName: string;
}

const DAYS: Record<string, number> = { '30d': 30, '60d': 60, '90d': 90 };

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: ScatterPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="card p-3 text-xs shadow-lg min-w-[180px]">
      <p className="font-semibold text-foreground mb-1 truncate max-w-[160px]">{d.productName}</p>
      <p className="text-muted-foreground">{d.chainName}</p>
      <div className="mt-2 space-y-1">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Variação de preço</span>
          <span className={`font-semibold ${d.priceChange >= 0 ? 'text-danger' : 'text-success'}`}>
            {d.priceChange >= 0 ? '+' : ''}
            {d.priceChange.toFixed(1)}%
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Disponibilidade</span>
          <span className="font-semibold text-foreground">{d.availability.toFixed(0)}%</span>
        </div>
      </div>
    </div>
  );
}

export default function ElasticityScatterChart({
  selectedCategory,
  selectedChain,
  timeRange,
  refreshKey,
}: Props) {
  const supabase = createClient();
  const [data, setData] = useState<ScatterPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const days = DAYS[timeRange];
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
        const halfWay = new Date(Date.now() - (days / 2) * 24 * 60 * 60 * 1000).toISOString();

        // Paginated (PostgREST caps one response at ~1000 rows; the old .limit(3000) silently truncated).
        const rows = await fetchAllRows<ChainPriceJoinRow>((from, to) => {
          let q = supabase
            .from('chain_prices')
            .select(
              'price, scanned_at, product_id, chain_id, products(name, category), supermarket_chains(name)'
            )
            .gte('scanned_at', since)
            .order('scanned_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to);
          if (selectedChain !== 'all') q = q.eq('chain_id', selectedChain);
          return q;
        }, 20_000);

        const filtered = (rows ?? []).filter((r) => {
          if (selectedCategory === 'all') return true;
          const prod = Array.isArray(r.products) ? r.products[0] : r.products;
          return prod?.category === selectedCategory;
        });

        // Group by product+chain, compute price change and availability
        const groups = new Map<
          string,
          { prices: { price: number; date: string }[]; productName: string; chainName: string }
        >();
        for (const row of filtered) {
          const prod = Array.isArray(row.products) ? row.products[0] : row.products;
          const chain = Array.isArray(row.supermarket_chains)
            ? row.supermarket_chains[0]
            : row.supermarket_chains;
          const key = `${row.product_id}||${row.chain_id}`;
          if (!groups.has(key)) {
            groups.set(key, {
              prices: [],
              productName: prod?.name ?? 'Produto',
              chainName: chain?.name ?? 'Rede',
            });
          }
          groups.get(key)!.prices.push({ price: row.price, date: row.scanned_at });
        }

        // Total unique product+chain combos (for availability denominator)
        const _totalCombos = groups.size;

        const points: ScatterPoint[] = [];
        for (const [, g] of groups) {
          if (g.prices.length < 2) continue;
          const sorted = g.prices.sort((a, b) => a.date.localeCompare(b.date));
          const firstHalf = sorted.filter((p) => p.date < halfWay);
          const secondHalf = sorted.filter((p) => p.date >= halfWay);
          if (firstHalf.length === 0 || secondHalf.length === 0) continue;
          const avgFirst = firstHalf.reduce((s, p) => s + p.price, 0) / firstHalf.length;
          const avgSecond = secondHalf.reduce((s, p) => s + p.price, 0) / secondHalf.length;
          if (avgFirst === 0) continue;
          const priceChange = ((avgSecond - avgFirst) / avgFirst) * 100;
          // Availability: ratio of actual data points vs expected (days/7 weekly scans)
          const expectedScans = Math.max(1, Math.floor(days / 7));
          const availability = Math.min(100, (sorted.length / expectedScans) * 100);
          points.push({
            priceChange,
            availability,
            productName: g.productName,
            chainName: g.chainName,
          });
        }

        setData(points.slice(0, 200));
      } catch {
        setError('Erro ao carregar dados de elasticidade.');
      }
      setLoading(false);
    }
    load();
  }, [selectedCategory, selectedChain, timeRange, refreshKey, supabase]);

  // Split into quadrants for coloring
  const risingLow = data.filter((d) => d.priceChange > 0 && d.availability < 60);
  const risingHigh = data.filter((d) => d.priceChange > 0 && d.availability >= 60);
  const fallingLow = data.filter((d) => d.priceChange <= 0 && d.availability < 60);
  const fallingHigh = data.filter((d) => d.priceChange <= 0 && d.availability >= 60);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-sm font-semibold text-foreground">
          Variação de Preço × Disponibilidade
        </h3>
        <span className="text-xs text-muted-foreground">{data.length} pontos</span>
      </div>
      <p className="text-xs text-muted-foreground mb-4">
        Cada ponto representa um produto em uma rede. Eixo X = variação de preço no período; Eixo Y
        = disponibilidade de dados (%)
      </p>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 text-sm text-danger h-64 justify-center">
          <AlertCircle size={16} /> {error}
        </div>
      ) : data.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-sm text-muted-foreground">
          Sem dados suficientes para o período selecionado.
        </div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={280}>
            <ScatterChart accessibilityLayer margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.5} />
              <XAxis
                dataKey="priceChange"
                type="number"
                name="Variação %"
                tickFormatter={(v) => `${v.toFixed(0)}%`}
                tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                label={{
                  value: 'Variação de Preço (%)',
                  position: 'insideBottom',
                  offset: -10,
                  fontSize: 10,
                  fill: 'var(--muted-foreground)',
                }}
              />
              <YAxis
                dataKey="availability"
                type="number"
                name="Disponibilidade %"
                tickFormatter={(v) => `${v.toFixed(0)}%`}
                tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                label={{
                  value: 'Disponibilidade (%)',
                  angle: -90,
                  position: 'insideLeft',
                  fontSize: 10,
                  fill: 'var(--muted-foreground)',
                }}
              />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine x={0} stroke="var(--border)" strokeWidth={1.5} />
              <ReferenceLine y={60} stroke="var(--border)" strokeDasharray="4 4" strokeWidth={1} />
              <Scatter
                name="Preço subindo, baixa disp."
                data={risingLow}
                fill="#dc2626"
                opacity={0.65}
                r={4}
              />
              <Scatter
                name="Preço subindo, alta disp."
                data={risingHigh}
                fill="#d97706"
                opacity={0.65}
                r={4}
              />
              <Scatter
                name="Preço caindo, baixa disp."
                data={fallingLow}
                fill="#6366f1"
                opacity={0.65}
                r={4}
              />
              <Scatter
                name="Preço caindo, alta disp."
                data={fallingHigh}
                fill="#16a34a"
                opacity={0.65}
                r={4}
              />
            </ScatterChart>
          </ResponsiveContainer>
          <div className="flex items-center gap-4 mt-2 flex-wrap">
            {[
              { color: '#dc2626', label: 'Preço ↑ / Disp. baixa' },
              { color: '#d97706', label: 'Preço ↑ / Disp. alta' },
              { color: '#16a34a', label: 'Preço ↓ / Disp. alta' },
              { color: '#6366f1', label: 'Preço ↓ / Disp. baixa' },
            ].map((l) => (
              <div key={l.label} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: l.color }}
                />
                <span className="text-xs text-muted-foreground">{l.label}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
