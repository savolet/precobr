'use client';

import type { ChainPriceSlimRow, ProductNameRow } from '../types';
import React, { useEffect, useState } from 'react';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { TrendingUp, TrendingDown, Activity, ShoppingCart, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface Props {
  timeRange: '30d' | '60d' | '90d';
  refreshKey: number;
}

interface KPI {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
}

const DAYS: Record<string, number> = { '30d': 30, '60d': 60, '90d': 90 };

export default function ElasticityKPIStrip({ timeRange, refreshKey }: Props) {
  const supabase = createClient();
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const days = DAYS[timeRange];
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      const [pricesRes, chainsRes, productsRes] = await Promise.all([
        fetchAllRows<ChainPriceSlimRow>(
          (from, to) =>
            supabase
              .from('chain_prices')
              .select('price, product_id, chain_id')
              .gte('scanned_at', since)
              .order('id', { ascending: true })
              .range(from, to),
          20_000
        )
          .then((data) => ({ data, error: null }))
          .catch(() => ({ data: [] as ChainPriceSlimRow[], error: null })),
        supabase.from('supermarket_chains').select('id, name').eq('enabled', true),
        fetchAllRows<ProductNameRow>((from, to) =>
          supabase
            .from('products')
            .select('id, name')
            .order('id', { ascending: true })
            .range(from, to)
        )
          .then((data) => ({ data, error: null }))
          .catch(() => ({ data: [] as ProductNameRow[], error: null })),
      ]);

      const prices = pricesRes.data ?? [];
      const chains = chainsRes.data ?? [];
      const products = productsRes.data ?? [];

      // Unique products with prices
      const productSet = new Set(prices.map((p) => p.product_id));
      const chainSet = new Set(prices.map((p) => p.chain_id));

      // Compute avg price change per product
      const byProduct = new Map<string, number[]>();
      for (const row of prices) {
        if (!byProduct.has(row.product_id)) byProduct.set(row.product_id, []);
        byProduct.get(row.product_id)!.push(row.price);
      }

      let totalVariation = 0;
      let countVariation = 0;
      let highElasticityCount = 0;

      for (const [, priceList] of byProduct) {
        if (priceList.length < 2) continue;
        const min = Math.min(...priceList);
        const max = Math.max(...priceList);
        if (min === 0) continue;
        const spread = ((max - min) / min) * 100;
        totalVariation += spread;
        countVariation++;
        if (spread > 10) highElasticityCount++;
      }

      const avgVariation = countVariation > 0 ? totalVariation / countVariation : 0;
      const coverageRate = products.length > 0 ? (productSet.size / products.length) * 100 : 0;

      setKpis([
        {
          label: 'Produtos Analisados',
          value: productSet.size.toLocaleString('pt-BR'),
          sub: `de ${products.length} cadastrados`,
          icon: <Layers size={18} />,
          trend: 'neutral',
        },
        {
          label: 'Redes Cobertas',
          value: chainSet.size.toLocaleString('pt-BR'),
          sub: `de ${chains.length} ativas`,
          icon: <ShoppingCart size={18} />,
          trend: 'neutral',
        },
        {
          // Not a time series change: it is (max - min) / min of ALL prices seen for a product in the window,
          // i.e. the spread across chains AND dates. Labelled as such to avoid being read as inflation.
          label: 'Amplitude Média de Preço',
          value: `${avgVariation.toFixed(1)}%`,
          sub: `máx. vs mín. por produto (redes e datas) em ${timeRange}`,
          icon: <Activity size={18} />,
          trend: avgVariation > 5 ? 'up' : 'down',
        },
        {
          label: 'Alta Elasticidade',
          value: highElasticityCount.toLocaleString('pt-BR'),
          sub: 'produtos com spread > 10%',
          icon: <TrendingUp size={18} />,
          trend: highElasticityCount > 10 ? 'up' : 'neutral',
        },
        {
          label: 'Cobertura de Dados',
          value: `${coverageRate.toFixed(0)}%`,
          sub: 'produtos com preços registrados',
          icon: <TrendingDown size={18} />,
          trend: coverageRate > 70 ? 'down' : 'up',
        },
      ]);
      setLoading(false);
    }
    load();
  }, [timeRange, refreshKey, supabase]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
      >
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="card p-4 animate-pulse h-20 bg-muted/50" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {kpis.map((kpi, i) => (
        <div key={i} className="card p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-muted-foreground font-medium">{kpi.label}</span>
            <span className="text-primary opacity-70">{kpi.icon}</span>
          </div>
          <p className="text-xl font-bold text-foreground tabular-nums">{kpi.value}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
        </div>
      ))}
    </div>
  );
}
