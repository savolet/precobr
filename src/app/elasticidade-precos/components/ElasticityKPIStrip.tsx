'use client';

import { fetchVolatility } from '../volatility';
import React, { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, Activity, ShoppingCart, Layers } from 'lucide-react';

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
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const days = DAYS[timeRange];
      const vol = await fetchVolatility(days, 'all', 'all');
      const t = vol?.totais;
      const avgVariation = t?.amplitude_media ?? 0;
      const highElasticityCount = t?.alta_volatilidade ?? 0;
      const coverageRate =
        t && t.produtos_total > 0 ? (t.produtos_com_preco / t.produtos_total) * 100 : 0;
      const productSet = { size: t?.produtos ?? 0 };
      const chainSet = { size: t?.redes ?? 0 };
      const products = { length: t?.produtos_total ?? 0 };
      const chains = { length: vol?.cobertura_por_rede.length ?? 0 };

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
          sub: `máx. vs mín. do mesmo item na mesma rede em ${timeRange}`,
          icon: <Activity size={18} />,
          trend: avgVariation > 5 ? 'up' : 'down',
        },
        {
          label: 'Alta Volatilidade',
          value: highElasticityCount.toLocaleString('pt-BR'),
          sub: 'itens (produto + rede) com amplitude > 10%',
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
  }, [timeRange, refreshKey]);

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
