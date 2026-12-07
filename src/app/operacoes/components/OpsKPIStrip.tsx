'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Clock, TrendingUp, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface KPI {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
}

interface OpsKPIStripProps {
  timeRange: '7d' | '30d' | '90d';
}

const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

export default function OpsKPIStrip({ timeRange }: OpsKPIStripProps) {
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const days = RANGE_DAYS[timeRange];
      const since = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

      const { data } = await supabase
        .from('scan_runs')
        .select('run_status, products_found, chains_scanned, created_at')
        .gte('run_date', since);

      const runs = data ?? [];
      const total = runs.length;
      const success = runs.filter(
        (r) => r.run_status === 'completed' || r.run_status === 'success'
      ).length;
      const failed = runs.filter(
        (r) => r.run_status === 'error' || r.run_status === 'failed'
      ).length;
      const partial = runs.filter(
        (r) => r.run_status === 'partial' || r.run_status === 'warning'
      ).length;
      const successRate = total > 0 ? Math.round((success / total) * 100) : 0;
      const failRate = total > 0 ? Math.round((failed / total) * 100) : 0;
      const avgProducts =
        total > 0 ? Math.round(runs.reduce((s, r) => s + (r.products_found ?? 0), 0) / total) : 0;

      // Latest scan freshness
      const latest = runs.sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
      )[0];
      let freshness = '—';
      if (latest?.created_at) {
        const diffH = Math.floor((Date.now() - new Date(latest.created_at).getTime()) / 3600000);
        freshness = diffH < 1 ? '< 1h' : diffH < 24 ? `${diffH}h` : `${Math.floor(diffH / 24)}d`;
      }

      setKpis([
        {
          label: 'Taxa de Sucesso',
          value: `${successRate}%`,
          sub: `${success} de ${total} varreduras`,
          icon: <CheckCircle2 size={16} />,
          color:
            successRate >= 80 ? 'text-success' : successRate >= 60 ? 'text-warning' : 'text-danger',
          bg:
            successRate >= 80
              ? 'bg-success/10'
              : successRate >= 60
                ? 'bg-warning/10'
                : 'bg-danger/10',
        },
        {
          label: 'Taxa de Falha',
          value: `${failRate}%`,
          sub: `${failed} varreduras com erro`,
          icon: <XCircle size={16} />,
          color: failRate <= 10 ? 'text-success' : failRate <= 25 ? 'text-warning' : 'text-danger',
          bg: failRate <= 10 ? 'bg-success/10' : failRate <= 25 ? 'bg-warning/10' : 'bg-danger/10',
        },
        {
          label: 'Parciais',
          value: String(partial),
          sub: 'varreduras incompletas',
          icon: <AlertTriangle size={16} />,
          color: 'text-warning',
          bg: 'bg-warning/10',
        },
        {
          label: 'Frescor dos Dados',
          value: freshness,
          sub: 'desde última varredura',
          icon: <Clock size={16} />,
          color: 'text-primary',
          bg: 'bg-primary/10',
        },
        {
          label: 'Média Produtos/Scan',
          value: avgProducts.toLocaleString('pt-BR'),
          sub: `em ${days} dias`,
          icon: <TrendingUp size={16} />,
          color: 'text-foreground',
          bg: 'bg-muted',
        },
        {
          label: 'Total Varreduras',
          value: String(total),
          sub: `últimos ${days} dias`,
          icon: <Zap size={16} />,
          color: 'text-primary',
          bg: 'bg-primary/10',
        },
      ]);
      setLoading(false);
    }
    load();
  }, [timeRange]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card p-4 animate-pulse">
            <div className="h-3 bg-muted rounded w-2/3 mb-3" />
            <div className="h-6 bg-muted rounded w-1/2 mb-2" />
            <div className="h-2 bg-muted rounded w-3/4" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {kpis.map((k) => (
        <div key={k.label} className="card p-4 flex flex-col gap-1.5">
          <div className={`w-7 h-7 rounded-lg ${k.bg} flex items-center justify-center ${k.color}`}>
            {k.icon}
          </div>
          <p className={`text-xl font-bold tabular-nums ${k.color}`}>{k.value}</p>
          <p className="text-xs font-semibold text-foreground leading-tight">{k.label}</p>
          <p className="text-xs text-muted-foreground leading-tight">{k.sub}</p>
        </div>
      ))}
    </div>
  );
}
