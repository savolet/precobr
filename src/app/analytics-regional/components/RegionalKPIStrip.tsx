'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { MapPin, Store, TrendingUp, BarChart2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchChainPriceIndex } from '@/lib/services/dbService';
import { stateOrReachFilter } from '@/lib/chainStates';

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
          .or(stateOrReachFilter(selectedStates)),
        fetchChainPriceIndex(null, selectedStates),
      ]);

      const chains = chainsRes.data ?? [];
      const levels = stats ?? [];
      const totalStores = chains.reduce((s, c) => s + (c.stores ?? 0), 0);
      // Diferença entre a rede mais cara e a mais barata no MESMO conjunto de itens (índice relativo), nunca média de cestas diferentes.
      const idx = levels.map((l) => l.index);
      const gap = idx.length > 1 ? (Math.max(...idx) / Math.min(...idx) - 1) * 100 : null;
      const maxItems = levels.length > 0 ? Math.max(...levels.map((l) => l.itemsCompared)) : 0;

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
          label: 'Itens Comparados',
          value: maxItems > 0 ? maxItems.toLocaleString('pt-BR') : '—',
          sub: `maior base de itens iguais entre redes (${levels.length} com índice)`,
          icon: <TrendingUp size={18} />,
          color: 'text-success',
        },
        {
          label: 'Diferença entre Redes',
          value: gap !== null ? `+${gap.toFixed(1)}%` : 'Dados insuficientes',
          sub: 'mais cara vs mais barata, mesmos itens',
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
