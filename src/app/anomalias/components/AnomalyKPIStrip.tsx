'use client';

import React, { useEffect, useState } from 'react';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { AlertTriangle, AlertCircle, CheckCircle2, Eye, TrendingUp, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { TimeRange } from '../page';

interface KPIData {
  total: number;
  open: number;
  critical: number;
  high: number;
  reviewed: number;
  avgDeviation: number;
}

interface AnomalyKPIStripProps {
  timeRange: TimeRange;
  refreshKey: number;
}

const DAYS: Record<TimeRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export default function AnomalyKPIStrip({ timeRange, refreshKey }: AnomalyKPIStripProps) {
  const supabase = createClient();
  const [data, setData] = useState<KPIData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const since = new Date();
      since.setDate(since.getDate() - DAYS[timeRange]);

      // Paginated: a single PostgREST response is capped at ~1000 rows, which made these totals wrong.
      let rows: { anomaly_status: string; severity: string; pct_deviation: number }[] | null = null;
      try {
        rows = await fetchAllRows<{
          anomaly_status: string;
          severity: string;
          pct_deviation: number;
        }>((from, to) =>
          supabase
            .from('anomaly_detections')
            .select('anomaly_status, severity, pct_deviation')
            .neq('detection_method', 'demo_seed')
            .gte('detected_at', since.toISOString())
            .order('id', { ascending: true })
            .range(from, to)
        );
      } catch (err) {
        console.error('[AnomalyKPIStrip] failed to load anomalies:', err);
      }

      if (rows) {
        setData({
          total: rows.length,
          open: rows.filter((r) => r.anomaly_status === 'open').length,
          critical: rows.filter((r) => r.severity === 'critical').length,
          high: rows.filter((r) => r.severity === 'high').length,
          reviewed: rows.filter(
            (r) => r.anomaly_status === 'reviewed' || r.anomaly_status === 'confirmed'
          ).length,
          avgDeviation:
            rows.length > 0
              ? rows.reduce((s, r) => s + Number(r.pct_deviation), 0) / rows.length
              : 0,
        });
      }
      setLoading(false);
    }
    load();
  }, [timeRange, refreshKey, supabase]);

  const kpis = [
    {
      label: 'Total Detectadas',
      value: loading || !data ? '—' : String(data?.total ?? 0),
      icon: <AlertTriangle size={16} className="text-warning" />,
      bg: 'bg-warning/10',
    },
    {
      label: 'Abertas',
      value: loading || !data ? '—' : String(data?.open ?? 0),
      icon: <AlertCircle size={16} className="text-danger" />,
      bg: 'bg-danger/10',
      highlight: (data?.open ?? 0) > 0,
    },
    {
      label: 'Críticas',
      value: loading || !data ? '—' : String(data?.critical ?? 0),
      icon: <Zap size={16} className="text-danger" />,
      bg: 'bg-danger/10',
    },
    {
      label: 'Alta Severidade',
      value: loading || !data ? '—' : String(data?.high ?? 0),
      icon: <TrendingUp size={16} className="text-warning" />,
      bg: 'bg-warning/10',
    },
    {
      label: 'Revisadas',
      value: loading || !data ? '—' : String(data?.reviewed ?? 0),
      icon: <Eye size={16} className="text-primary" />,
      bg: 'bg-primary/10',
    },
    {
      label: 'Desvio Médio',
      value: loading || !data ? '—' : `${(data?.avgDeviation ?? 0).toFixed(1)}%`,
      icon: <CheckCircle2 size={16} className="text-success" />,
      bg: 'bg-success/10',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {kpis.map((kpi) => (
        <div
          key={kpi.label}
          className={`card p-4 flex flex-col gap-2 ${kpi.highlight ? 'ring-1 ring-danger/30' : ''}`}
        >
          <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>
            {kpi.icon}
          </div>
          <div>
            <p className="text-xl font-bold text-foreground tabular-nums">{kpi.value}</p>
            <p className="metric-label mt-0.5">{kpi.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
