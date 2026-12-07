'use client';

import type { GeoPriceRow, GeoChainRef } from '../types';
import React, { useEffect, useState, useCallback } from 'react';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import { MapPin, TrendingUp, TrendingDown, BarChart2, Building2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import DataErrorState from '@/components/ui/DataErrorState';
import { classifyError, type SupabaseErrorKind } from '@/lib/supabaseValidation';

interface GeoKPIStripProps {
  refreshKey: number;
}

interface GeoKPIs {
  chainsCount: number;
  productsTracked: number;
  maxSpreadPct: number;
  maxSpreadChain: string;
  minAvgChain: string;
  minAvgPrice: number;
  maxAvgChain: string;
  maxAvgPrice: number;
  avgSpreadPct: number;
}

export default function GeoKPIStrip({ refreshKey }: GeoKPIStripProps) {
  const [kpis, setKpis] = useState<GeoKPIs | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    const supabase = createClient();

    const [chainsRes, productsRes, chainPricesRes] = await Promise.all([
      supabase.from('supermarket_chains').select('id, name, short_name').eq('enabled', true),
      supabase
        .from('products')
        .select(
          'avg_price, price_spread, min_price, max_price, cheapest_chain, most_expensive_chain'
        )
        .eq('product_status', 'tracked'),
      // Paginated: a single PostgREST response is capped at ~1000 rows (chain_prices has thousands).
      fetchAllRowsResult<GeoPriceRow>((from, to) =>
        supabase
          .from('chain_prices')
          .select('chain_id, price, supermarket_chains(name, short_name)')
          .eq('in_stock', true)
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);

    // Surface the first real error encountered
    const firstError = chainsRes.error ?? productsRes.error ?? chainPricesRes.error;
    if (firstError) {
      const kind = classifyError(firstError);
      setErrorKind(kind);
      setErrorMsg(firstError.message);
      setLoading(false);
      return;
    }

    const chains = chainsRes.data ?? [];
    const products = productsRes.data ?? [];
    const chainPrices = chainPricesRes.data ?? [];

    // Require at least chains and prices to render meaningful KPIs
    if (chains.length === 0 && chainPrices.length === 0) {
      setErrorKind('empty');
      setErrorMsg('Nenhuma rede ou preço disponível. Execute uma varredura para popular os dados.');
      setLoading(false);
      return;
    }

    // Compute avg price per chain
    const chainAvgMap: Record<string, { total: number; count: number; name: string }> = {};
    for (const cp of chainPrices) {
      const chainName =
        (cp.supermarket_chains as GeoChainRef | null)?.short_name ||
        (cp.supermarket_chains as GeoChainRef | null)?.name ||
        cp.chain_id;
      if (!chainAvgMap[cp.chain_id]) {
        chainAvgMap[cp.chain_id] = { total: 0, count: 0, name: chainName };
      }
      chainAvgMap[cp.chain_id].total += Number(cp.price);
      chainAvgMap[cp.chain_id].count += 1;
    }

    const chainAvgs = Object.entries(chainAvgMap).map(([id, v]) => ({
      id,
      name: v.name,
      avg: v.count > 0 ? v.total / v.count : 0,
    }));

    const sortedByAvg = [...chainAvgs].sort((a, b) => a.avg - b.avg);
    const cheapestChain = sortedByAvg[0];
    const mostExpensiveChain = sortedByAvg[sortedByAvg.length - 1];

    const spreads = products.map((p) => Number(p.price_spread ?? 0)).filter((s) => s > 0);
    const avgSpread = spreads.length > 0 ? spreads.reduce((a, b) => a + b, 0) / spreads.length : 0;

    const maxVariation =
      cheapestChain && mostExpensiveChain && cheapestChain.avg > 0
        ? ((mostExpensiveChain.avg - cheapestChain.avg) / cheapestChain.avg) * 100
        : 0;

    setKpis({
      chainsCount: chains.length,
      productsTracked: products.length,
      maxSpreadPct: maxVariation,
      maxSpreadChain: mostExpensiveChain?.name ?? '—',
      minAvgChain: cheapestChain?.name ?? '—',
      minAvgPrice: cheapestChain?.avg ?? 0,
      maxAvgChain: mostExpensiveChain?.name ?? '—',
      maxAvgPrice: mostExpensiveChain?.avg ?? 0,
      avgSpreadPct: avgSpread,
    });
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3"
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card p-4 animate-pulse">
            <div className="w-8 h-8 rounded-lg bg-muted mb-2" />
            <div className="h-6 bg-muted rounded w-16 mb-1" />
            <div className="h-3 bg-muted rounded w-24" />
          </div>
        ))}
      </div>
    );
  }

  if (errorKind) {
    return (
      <DataErrorState
        kind={errorKind}
        message={errorMsg}
        onRetry={load}
        minHeight="min-h-[100px]"
      />
    );
  }

  const items = [
    {
      label: 'Redes Monitoradas',
      value: String(kpis?.chainsCount ?? '—'),
      sub: 'Redes ativas com preços',
      icon: <MapPin size={18} className="text-primary" />,
      bg: 'bg-primary/10',
    },
    {
      label: 'Produtos Rastreados',
      value: String(kpis?.productsTracked ?? '—'),
      sub: 'Produtos com status ativo',
      icon: <Building2 size={18} className="text-info" />,
      bg: 'bg-info/10',
    },
    {
      label: 'Maior Variação entre Redes',
      value: kpis ? `+${kpis.maxSpreadPct.toFixed(1)}%` : '—',
      sub: `${kpis?.minAvgChain ?? '—'} vs. ${kpis?.maxAvgChain ?? '—'}`,
      icon: <TrendingUp size={18} className="text-danger" />,
      bg: 'bg-danger/10',
      valueClass: 'text-danger',
    },
    {
      label: 'Rede Mais Cara',
      value: kpis?.maxAvgChain ?? '—',
      sub: kpis ? `Preço médio R$ ${kpis.maxAvgPrice.toFixed(2)}` : '—',
      icon: <TrendingUp size={18} className="text-warning" />,
      bg: 'bg-warning/10',
      valueClass: 'text-warning',
      smallValue: true,
    },
    {
      label: 'Rede Mais Barata',
      value: kpis?.minAvgChain ?? '—',
      sub: kpis ? `Preço médio R$ ${kpis.minAvgPrice.toFixed(2)}` : '—',
      icon: <TrendingDown size={18} className="text-success" />,
      bg: 'bg-success/10',
      valueClass: 'text-success',
      smallValue: true,
    },
    {
      label: 'Dispersão Média',
      value: kpis ? `${kpis.avgSpreadPct.toFixed(2)}` : '—',
      sub: 'Spread médio entre redes (R$)',
      icon: <BarChart2 size={18} className="text-primary" />,
      bg: 'bg-primary/10',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {items.map((kpi) => (
        <div key={kpi.label} className="card p-4 flex flex-col gap-2">
          <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>
            {kpi.icon}
          </div>
          <div>
            <p
              className={`font-bold tabular-nums leading-tight ${kpi.smallValue ? 'text-base' : 'text-xl'} ${kpi.valueClass ?? 'text-foreground'}`}
            >
              {kpi.value}
            </p>
            <p className="metric-label mt-0.5">{kpi.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
