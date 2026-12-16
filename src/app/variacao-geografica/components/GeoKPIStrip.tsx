'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { MapPin, TrendingUp, TrendingDown, BarChart2, Building2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import DataErrorState from '@/components/ui/DataErrorState';
import { classifyError, type SupabaseErrorKind } from '@/lib/supabaseValidation';

interface GeoKPIStripProps {
  refreshKey: number;
}

interface LevelRow {
  nome: string;
  itens: number;
  indice: number | null;
}

interface ChainLevel {
  name: string;
  idx: number;
  items: number;
}

interface GeoKPIs {
  chainsCount: number;
  productsTracked: number;
  gapPct: number;
  cheapest: ChainLevel;
  priciest: ChainLevel;
  itemsMax: number;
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

    // Nível de preço relativo: preço / mediana entre redes do MESMO item (EAN). Nunca média de cestas diferentes.
    const [levelRes, countRes] = await Promise.all([
      supabase.rpc('get_chain_price_level', { p_max_age_days: 3 }),
      supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('product_status', 'tracked'),
    ]);

    const firstError = levelRes.error ?? countRes.error;
    if (firstError) {
      setErrorKind(classifyError(firstError));
      setErrorMsg(firstError.message);
      setLoading(false);
      return;
    }

    const rows = ((levelRes.data as { redes?: LevelRow[] } | null)?.redes ?? []).filter(
      (r) => r.indice !== null && r.indice !== undefined
    );
    if (rows.length === 0) {
      setErrorKind('empty');
      setErrorMsg('Dados insuficientes: nenhuma rede com itens comparáveis suficientes.');
      setLoading(false);
      return;
    }
    const sorted = [...rows].sort((x, y) => Number(x.indice) - Number(y.indice));
    const cheapest = sorted[0];
    const priciest = sorted[sorted.length - 1];
    const gap = (Number(priciest.indice) / Number(cheapest.indice) - 1) * 100;

    setKpis({
      chainsCount: rows.length,
      productsTracked: countRes.count ?? 0,
      gapPct: gap,
      cheapest: { name: cheapest.nome, idx: Number(cheapest.indice), items: cheapest.itens },
      priciest: { name: priciest.nome, idx: Number(priciest.indice), items: priciest.itens },
      itemsMax: Math.max(...rows.map((r) => Number(r.itens ?? 0))),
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
      label: 'Redes Comparáveis',
      value: String(kpis?.chainsCount ?? '—'),
      sub: 'Com itens suficientes para comparar',
      icon: <MapPin size={18} className="text-primary" />,
      bg: 'bg-primary/10',
    },
    {
      label: 'Produtos Ativos',
      value: String(kpis?.productsTracked ?? '—'),
      sub: 'No catálogo monitorado',
      icon: <Building2 size={18} className="text-info" />,
      bg: 'bg-info/10',
    },
    {
      label: 'Diferença entre Redes',
      value: kpis ? `+${kpis.gapPct.toFixed(1)}%` : '—',
      sub: kpis ? `${kpis.cheapest.name} vs. ${kpis.priciest.name} (mesmos itens)` : '—',
      icon: <TrendingUp size={18} className="text-danger" />,
      bg: 'bg-danger/10',
      valueClass: 'text-danger',
    },
    {
      label: 'Rede Mais Cara',
      value: kpis?.priciest.name ?? '—',
      sub: kpis
        ? `Índice ${kpis.priciest.idx.toFixed(2)} · ${kpis.priciest.items} itens comparados`
        : '—',
      icon: <TrendingUp size={18} className="text-warning" />,
      bg: 'bg-warning/10',
      valueClass: 'text-warning',
      smallValue: true,
    },
    {
      label: 'Rede Mais Barata',
      value: kpis?.cheapest.name ?? '—',
      sub: kpis
        ? `Índice ${kpis.cheapest.idx.toFixed(2)} · ${kpis.cheapest.items} itens comparados`
        : '—',
      icon: <TrendingDown size={18} className="text-success" />,
      bg: 'bg-success/10',
      valueClass: 'text-success',
      smallValue: true,
    },
    {
      label: 'Base de Comparação',
      value: kpis ? String(kpis.itemsMax) : '—',
      sub: 'Maior nº de itens iguais comparados',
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
