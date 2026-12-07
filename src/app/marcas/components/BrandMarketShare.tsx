'use client';

import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface BrandRow {
  brand: string;
  product_count: number;
  avg_price: number;
  avg_yearly_change: number | null;
}

interface BrandMarketShareProps {
  brands: BrandRow[];
  loading: boolean;
}

const PALETTE = [
  '#3B82F6',
  '#F59E0B',
  '#10B981',
  '#EF4444',
  '#8B5CF6',
  '#06B6D4',
  '#F97316',
  '#84CC16',
  '#EC4899',
  '#6366F1',
];

export default function BrandMarketShare({ brands, loading }: BrandMarketShareProps) {
  const [metric, setMetric] = useState<'products' | 'price'>('products');

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="bg-card border border-border rounded-xl p-5"
      >
        <div className="h-4 bg-muted rounded w-40 mb-4 animate-pulse" />
        <div className="h-52 bg-muted rounded animate-pulse" />
      </div>
    );
  }

  const totalProducts = brands.reduce((s, b) => s + b.product_count, 0);
  const totalPrice = brands.reduce((s, b) => s + (b.avg_price ?? 0), 0);

  const top10 = [...brands]
    .sort((a, b) =>
      metric === 'products'
        ? b.product_count - a.product_count
        : (b.avg_price ?? 0) - (a.avg_price ?? 0)
    )
    .slice(0, 10);

  const chartData = top10.map((b, i) => ({
    name: b.brand.length > 10 ? b.brand.slice(0, 10) + '…' : b.brand,
    fullName: b.brand,
    value:
      metric === 'products'
        ? totalProducts > 0
          ? Math.round((b.product_count / totalProducts) * 1000) / 10
          : 0
        : totalPrice > 0
          ? Math.round(((b.avg_price ?? 0) / totalPrice) * 1000) / 10
          : 0,
    raw: metric === 'products' ? b.product_count : (b.avg_price ?? 0),
    color: PALETTE[i % PALETTE.length],
  }));

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Presença no Catálogo</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Top 10 marcas (parte dos produtos rastreados; não é participação de vendas)
          </p>
        </div>
        <div className="flex gap-1 bg-muted rounded-lg p-0.5">
          {(['products', 'price'] as const).map((m) => (
            <button
              aria-pressed={metric === m}
              key={m}
              onClick={() => setMetric(m)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                metric === m
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m === 'products' ? 'Nº de produtos' : 'Preço médio relativo'}
            </button>
          ))}
        </div>
      </div>
      <div className="p-5">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart
            accessibilityLayer
            data={chartData}
            layout="vertical"
            margin={{ left: 0, right: 20, top: 0, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
            <XAxis
              type="number"
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={80}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(
                value: number,
                _: string,
                props: { payload?: { fullName?: string; raw?: number } }
              ) => [
                `${value}% (${metric === 'products' ? props.payload?.raw + ' produtos' : 'R$ ' + (props.payload?.raw ?? 0).toFixed(2)})`,
                props.payload?.fullName ?? '',
              ]}
              contentStyle={{
                background: 'var(--card)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Bar dataKey="value" radius={[0, 4, 4, 0]}>
              {chartData.map((entry, i) => (
                <Cell key={`cell-${i}`} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
