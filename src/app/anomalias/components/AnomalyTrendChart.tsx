'use client';

import React, { useEffect, useState } from 'react';
import { fetchAllRows } from '@/lib/fetchAllRows';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { Loader2 } from 'lucide-react';
import type { TimeRange } from '../page';

interface ChartPoint {
  label: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

interface AnomalyTrendChartProps {
  timeRange: TimeRange;
  refreshKey: number;
}

const DAYS: Record<TimeRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

function buildBuckets(timeRange: TimeRange): { label: string; start: Date; end: Date }[] {
  const days = DAYS[timeRange];
  const buckets: { label: string; start: Date; end: Date }[] = [];
  const bucketCount = timeRange === '7d' ? 7 : timeRange === '30d' ? 6 : 9;
  const bucketDays = Math.ceil(days / bucketCount);

  for (let i = bucketCount - 1; i >= 0; i--) {
    const end = new Date();
    end.setDate(end.getDate() - i * bucketDays);
    const start = new Date(end);
    start.setDate(start.getDate() - bucketDays);
    const label =
      timeRange === '7d'
        ? end.toLocaleDateString('pt-BR', { weekday: 'short' })
        : end.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
    buckets.push({ label, start, end });
  }
  return buckets;
}

export default function AnomalyTrendChart({ timeRange, refreshKey }: AnomalyTrendChartProps) {
  const supabase = createClient();
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const since = new Date();
      since.setDate(since.getDate() - DAYS[timeRange]);

      // Paginated: a single PostgREST response is capped at ~1000 rows (ascending order dropped the newest).
      let rows: { detected_at: string; severity: string }[] = [];
      try {
        rows = await fetchAllRows<{ detected_at: string; severity: string }>((from, to) =>
          supabase
            .from('anomaly_detections')
            .select('detected_at, severity')
            .neq('detection_method', 'demo_seed')
            .gte('detected_at', since.toISOString())
            .order('detected_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        );
      } catch (err) {
        console.error('[AnomalyTrendChart] failed to load anomalies:', err);
      }

      const buckets = buildBuckets(timeRange);
      const points: ChartPoint[] = buckets.map((b) => {
        const inBucket = (rows ?? []).filter((r) => {
          const d = new Date(r.detected_at);
          return d >= b.start && d < b.end;
        });
        return {
          label: b.label,
          critical: inBucket.filter((r) => r.severity === 'critical').length,
          high: inBucket.filter((r) => r.severity === 'high').length,
          medium: inBucket.filter((r) => r.severity === 'medium').length,
          low: inBucket.filter((r) => r.severity === 'low').length,
        };
      });

      setChartData(points);
      setLoading(false);
    }
    load();
  }, [timeRange, refreshKey, supabase]);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-foreground text-sm">Anomalias ao Longo do Tempo</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Distribuição por severidade no período
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={20} className="animate-spin text-muted-foreground" />
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart accessibilityLayer data={chartData} barSize={14} barGap={2}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                background: 'var(--card)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
            <Bar
              dataKey="critical"
              name="Crítica"
              stackId="a"
              fill="var(--danger)"
              radius={[0, 0, 0, 0]}
            />
            <Bar dataKey="high" name="Alta" stackId="a" fill="#f97316" radius={[0, 0, 0, 0]} />
            <Bar
              dataKey="medium"
              name="Média"
              stackId="a"
              fill="var(--warning)"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="low"
              name="Baixa"
              stackId="a"
              fill="var(--muted-foreground)"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
