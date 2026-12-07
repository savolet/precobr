'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  fetchProductPriceHistory,
  fetchChainPricesForProduct,
  type ProductPriceHistoryPoint,
} from '@/lib/services/dbService';
import { buildPriceContext } from '@/lib/priceContext';

const CHAIN_COLORS = [
  '#003087',
  '#E30613',
  '#F97316',
  '#7C3AED',
  '#009B3A',
  '#DC2626',
  '#0369A1',
  '#065F46',
  '#1D4ED8',
  '#92400E',
  '#0F4C81',
  '#6B7280',
];

interface TooltipPayloadItem {
  name: string;
  value: number;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  productBrand?: string | null;
  chainCount?: number;
}

function CustomTooltip({ active, payload, label, productBrand, chainCount }: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const sorted = [...payload].sort((a, b) => b.value - a.value);

  // Build context label for the tooltip header
  const ctx = buildPriceContext(productBrand, chainCount ?? sorted.length);

  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm w-56 max-h-72 overflow-y-auto scrollbar-thin">
      <p className="font-semibold text-foreground mb-1">Semana de {label}</p>
      {ctx.type !== 'single' && (
        <p className="text-[10px] text-primary mb-2 font-medium">{ctx.inlineLabel}</p>
      )}
      {sorted.map((item) => (
        <div key={`tip-${item.name}`} className="flex items-center justify-between gap-3 py-0.5">
          <div className="flex items-center gap-1.5">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <span className="text-muted-foreground text-xs">{item.name}</span>
          </div>
          <span className="font-semibold tabular-nums text-xs">R$ {item.value.toFixed(2)}</span>
        </div>
      ))}
      {productBrand && sorted.length > 1 && (
        <p className="text-[10px] text-muted-foreground mt-2 pt-2 border-t border-border">
          {ctx.tooltip}
        </p>
      )}
    </div>
  );
}

export default function ProductPriceHistoryChartInner() {
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';
  const productBrand = searchParams.get('brand') ?? null;

  const [data, setData] = useState<ProductPriceHistoryPoint[]>([]);
  const [chainLines, setChainLines] = useState<
    Array<{ key: string; label: string; color: string }>
  >([]);
  const [hiddenLines, setHiddenLines] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [avgPrice, setAvgPrice] = useState<number | null>(null);
  const [chainCount, setChainCount] = useState(0);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchProductPriceHistory(productId, 12), fetchChainPricesForProduct(productId)])
      .then(([history, chainPrices]) => {
        if (history && history.length > 0) {
          setData(history);

          const allKeys = new Set<string>();
          for (const point of history) {
            for (const key of Object.keys(point)) {
              if (key !== 'date') allKeys.add(key);
            }
          }

          const lines = Array.from(allKeys).map((key, idx) => ({
            key,
            label: key,
            color: key === 'Média' ? '#0F4C81' : CHAIN_COLORS[idx % CHAIN_COLORS.length],
          }));
          setChainLines(lines);
        }

        if (chainPrices && chainPrices.length > 0) {
          const prices = chainPrices.map((c) => c.price);
          setAvgPrice(prices.reduce((a, b) => a + b, 0) / prices.length);
          setChainCount(chainPrices.length);
        }

        setLoading(false);
      })
      .catch((e) => {
        console.error('[ProductPriceHistoryChartInner] load failed:', e);
        setLoading(false);
      });
  }, [productId]);

  const toggleLine = (key: string) => {
    setHiddenLines((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Carregando" className="card p-5">
        <div className="h-5 w-56 bg-muted animate-pulse rounded mb-4" />
        <div className="animate-pulse bg-muted rounded-xl h-[300px] w-full" />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="card p-5">
        <h2 className="section-header mb-1">Histórico de Preços por Rede</h2>
        <div className="flex items-center justify-center h-[300px] text-muted-foreground text-sm">
          Nenhum histórico de preços disponível para este produto.
        </div>
      </div>
    );
  }

  const allPrices = data.flatMap((d) =>
    Object.entries(d)
      .filter(([k]) => k !== 'date')
      .map(([, v]) => Number(v))
      .filter((v) => !isNaN(v))
  );
  const domainMin = allPrices.length > 0 ? Math.floor(Math.min(...allPrices) * 0.95) : 0;
  const domainMax = allPrices.length > 0 ? Math.ceil(Math.max(...allPrices) * 1.05) : 100;

  // Build context for the chart subtitle
  const priceCtx = buildPriceContext(productBrand, chainCount);
  const avgLabel =
    productBrand && chainCount > 1 ? `Média ${productBrand} em ${chainCount} redes` : 'Média';

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="section-header">Histórico de Preços por Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Últimas 12 semanas · dados reais de varredura
            {priceCtx.type !== 'single' && (
              <span className="ml-2 text-primary font-medium">{priceCtx.inlineLabel}</span>
            )}
          </p>
        </div>
        <div className="text-xs text-muted-foreground">Clique na legenda para ocultar redes</div>
      </div>

      {/* Custom legend toggles */}
      <div className="flex flex-wrap gap-2 mt-3 mb-4">
        {chainLines.map((chain) => (
          <button
            key={`legend-${chain.key}`}
            onClick={() => toggleLine(chain.key)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-all duration-150 ${
              hiddenLines.has(chain.key)
                ? 'opacity-40 bg-muted border-border text-muted-foreground'
                : 'bg-card border-border text-foreground hover:border-primary/40'
            }`}
          >
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: chain.color }}
            />
            {chain.label}
          </button>
        ))}
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          accessibilityLayer
          data={data}
          margin={{ top: 5, right: 10, left: -15, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)', fontFamily: 'var(--font-sans)' }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)', fontFamily: 'var(--font-sans)' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `R$${v}`}
            domain={[domainMin, domainMax]}
          />
          <Tooltip
            content={<CustomTooltip productBrand={productBrand} chainCount={chainCount} />}
          />
          {avgPrice != null && (
            <ReferenceLine
              y={avgPrice}
              stroke="var(--primary)"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{ value: avgLabel, position: 'right', fontSize: 10, fill: 'var(--primary)' }}
            />
          )}
          {chainLines.map((chain) => (
            <Line
              key={`line-${chain.key}`}
              type="monotone"
              dataKey={chain.key}
              name={chain.label}
              stroke={chain.color}
              strokeWidth={chain.key === 'Média' ? 2.5 : 1.5}
              strokeDasharray={chain.key === 'Média' ? '6 3' : undefined}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
              hide={hiddenLines.has(chain.key)}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
