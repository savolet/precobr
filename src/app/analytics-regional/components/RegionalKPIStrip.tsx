'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { MapPin, Store, TrendingUp, BarChart2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchChainPriceStats } from '@/lib/chainPriceStats';

interface KPI {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  color: string;
}

interface RegionalKPIStripProps {
  selectedStates: string[];
  refreshKey?: number;
}

export default function RegionalKPIStrip({ selectedStates, refreshKey }: RegionalKPIStripProps) {
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (selectedStates.length === 0) {
      setKpis([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const [chainsRes, stats] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, name, state, stores')
          .eq('enabled', true)
          .in('state', selectedStates),
        fetchChainPriceStats(),
      ]);

      const chains = chainsRes.data ?? [];
      const chainStats = chains
        .map((c) => stats.get(c.id))
        .filter((s): s is NonNullable<typeof s> => !!s && s.count > 0);
      const priceCount = chainStats.reduce((n, s) => n + s.count, 0);

      const totalStores = chains.reduce((s, c) => s + (c.stores ?? 0), 0);
      const avgPrice = priceCount > 0 ? chainStats.reduce((t, s) => t + s.sum, 0) / priceCount : 0;

      // Price spread: max avg - min avg per chain
      const chainAvgs = chainStats.map((s) => s.sum / s.count);
      const spread = chainAvgs.length > 1 ? Math.max(...chainAvgs) - Math.min(...chainAvgs) : 0;

      setKpis([
        {
          label: 'Redes Monitoradas',
          value: chains.length.toString(),
          sub: `${selectedStates.length} estado${selectedStates.length > 1 ? 's' : ''}`,
          icon: <Store size={18} />,
          color: 'text-primary',
        },
        {
          label: 'Lojas Totais',
          value: totalStores.toLocaleString('pt-BR'),
          sub: 'unidades na região',
          icon: <MapPin size={18} />,
          color: 'text-info',
        },
        {
          label: 'Preço Médio Regional',
          value: avgPrice > 0 ? `R$ ${avgPrice.toFixed(2)}` : '—',
          sub: `${priceCount.toLocaleString('pt-BR')} registros`,
          icon: <TrendingUp size={18} />,
          color: 'text-success',
        },
        {
          label: 'Spread entre Redes',
          value: spread > 0 ? `R$ ${spread.toFixed(2)}` : '—',
          sub: 'diferença máx. vs mín.',
          icon: <BarChart2 size={18} />,
          color: 'text-warning',
        },
      ]);
    } catch {
      setKpis([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [selectedStates, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-4 animate-pulse h-20 bg-muted rounded-xl" />
        ))}
      </div>
    );
  }

  if (kpis.length === 0) return null;

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="card p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="metric-label">{kpi.label}</p>
              <p className="text-2xl font-bold text-foreground mt-1 tabular-nums">{kpi.value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
            </div>
            <div className={`p-2 rounded-lg bg-muted ${kpi.color}`}>{kpi.icon}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
