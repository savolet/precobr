'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { TrendingUp, TrendingDown, Calendar, CalendarDays, CalendarRange } from 'lucide-react';
import { fetchProductById } from '@/lib/services/dbService';

interface InflationMetric {
  id: string;
  label: string;
  value: string;
  numericValue: number | null;
  icon: React.ReactNode;
  benchmark: string;
  benchmarkDiff: string;
  severity: 'danger' | 'warning' | 'success';
  period: string;
}

const severityConfig: Record<string, { bg: string; icon: string; value: string }> = {
  danger: {
    bg: 'bg-danger/5 border-danger/20',
    icon: 'bg-danger/10 text-danger',
    value: 'text-danger',
  },
  warning: {
    bg: 'bg-warning/5 border-warning/20',
    icon: 'bg-warning/10 text-warning',
    value: 'text-warning',
  },
  success: {
    bg: 'bg-success/5 border-success/20',
    icon: 'bg-success/10 text-success',
    value: 'text-success',
  },
};

function getSeverity(
  value: number | null,
  thresholds: [number, number]
): 'danger' | 'warning' | 'success' {
  if (value == null) return 'warning';
  if (value > thresholds[1]) return 'danger';
  if (value > thresholds[0]) return 'warning';
  if (value < 0) return 'success';
  return 'success';
}

function fmt(v: number | null): string {
  if (v == null) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export default function ProductInflationBadges() {
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';

  const [metrics, setMetrics] = useState<InflationMetric[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchProductById(productId)
      .then((product) => {
        if (!product) {
          setMetrics(null);
          setLoading(false);
          return;
        }

        const weekly = product.weekly_change != null ? Number(product.weekly_change) : null;
        const monthly = product.monthly_change != null ? Number(product.monthly_change) : null;
        const yearly = product.yearly_change != null ? Number(product.yearly_change) : null;

        const trend: 'danger' | 'warning' | 'success' =
          weekly != null && weekly > 2
            ? 'danger'
            : weekly != null && weekly > 0
              ? 'warning'
              : 'success';

        setMetrics([
          {
            id: 'inf-weekly',
            label: 'Variação Semanal',
            value: fmt(weekly),
            numericValue: weekly,
            icon: <Calendar size={16} />,
            benchmark: 'vs semana anterior',
            benchmarkDiff:
              weekly != null
                ? weekly > 0
                  ? `Alta de ${weekly.toFixed(1)}pp`
                  : `Queda de ${Math.abs(weekly).toFixed(1)}pp`
                : '—',
            severity: getSeverity(weekly, [0, 2]),
            period: 'Comparado à semana passada',
          },
          {
            id: 'inf-monthly',
            label: 'Variação Mensal',
            value: fmt(monthly),
            numericValue: monthly,
            icon: <CalendarDays size={16} />,
            benchmark: 'vs 30 dias atrás',
            benchmarkDiff:
              monthly != null
                ? monthly > 0
                  ? `Alta de ${monthly.toFixed(1)}pp`
                  : `Queda de ${Math.abs(monthly).toFixed(1)}pp`
                : '—',
            severity: getSeverity(monthly, [2, 5]),
            period: 'Comparado a 30 dias atrás',
          },
          {
            id: 'inf-yearly',
            label: 'Variação Anual',
            value: fmt(yearly),
            numericValue: yearly,
            icon: <CalendarRange size={16} />,
            benchmark: 'vs 52 semanas atrás',
            benchmarkDiff:
              yearly != null
                ? yearly > 0
                  ? `Alta de ${yearly.toFixed(1)}pp`
                  : `Queda de ${Math.abs(yearly).toFixed(1)}pp`
                : '—',
            severity: getSeverity(yearly, [5, 15]),
            period: 'Comparado a 52 semanas atrás',
          },
          {
            id: 'inf-trend',
            label: 'Tendência',
            value:
              weekly != null && weekly > 0
                ? 'Alta'
                : weekly != null && weekly < 0
                  ? 'Queda'
                  : 'Estável',
            numericValue: null,
            icon:
              weekly != null && weekly > 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />,
            benchmark: `Spread: ${product.price_spread != null ? product.price_spread.toFixed(1) + '%' : '—'}`,
            benchmarkDiff: product.cheapest_chain ? `Mais barato: ${product.cheapest_chain}` : '—',
            severity: trend,
            period: product.last_updated
              ? `Atualizado em ${new Date(product.last_updated).toLocaleDateString('pt-BR')}`
              : '—',
          },
        ]);
        setLoading(false);
      })
      .catch((e) => {
        console.error('[ProductInflationBadges] load failed:', e);
        setLoading(false);
      });
  }, [productId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 xl:grid-cols-4 gap-4 mt-5"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border p-4 h-[120px] bg-muted animate-pulse" />
        ))}
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mt-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border p-4 flex flex-col gap-2 shadow-card bg-muted/30"
          >
            <p className="text-xs text-muted-foreground">Sem dados disponíveis</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mt-5">
      {metrics.map((metric) => {
        const styles = severityConfig[metric.severity] ?? severityConfig.warning;
        return (
          <div
            key={metric.id}
            className={`rounded-xl border p-4 flex flex-col gap-2 shadow-card ${styles.bg}`}
          >
            <div className="flex items-center justify-between">
              <p className="metric-label">{metric.label}</p>
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${styles.icon}`}>
                {metric.icon}
              </div>
            </div>
            <p className={`text-2xl font-bold tabular-nums ${styles.value}`}>{metric.value}</p>
            <p className="text-xs text-muted-foreground">{metric.period}</p>
            <div className="border-t border-border/60 pt-2">
              <p className="text-xs text-muted-foreground">{metric.benchmark}</p>
              <p className={`text-xs font-semibold mt-0.5 ${styles.value}`}>
                {metric.benchmarkDiff}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
