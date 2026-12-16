'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Link from 'next/link';
import {
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Flame,
  RefreshCw,
  BarChart2,
  AlertTriangle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import DataErrorState from '@/components/ui/DataErrorState';
import {
  classifyError,
  validateInflationData,
  type SupabaseErrorKind,
} from '@/lib/supabaseValidation';

interface PriceSpike {
  productId: string;
  productName: string;
  brand: string | null;
  category: string | null;
  avgPrice: number | null;
  weeklyChange: number;
  minPrice: number | null;
  maxPrice: number | null;
  cheapestChain: string | null;
}

interface DailyInflationMetric {
  weekDate: string;
  weekLabel: string;
  inflacao: number;
  ipca: number | null;
  produtos: number;
}

function formatPrice(v: number | null) {
  if (v == null) return '—';
  return `R$ ${v.toFixed(2).replace('.', ',')}`;
}

function formatPct(v: number) {
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}

function SpikeBar({ pct }: { pct: number }) {
  const width = Math.min(Math.abs(pct) * 4, 100);
  const isUp = pct >= 0;
  return (
    <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all ${isUp ? 'bg-danger' : 'bg-success'}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

export default function InflacaoDiariaPage() {
  const { refreshKey } = useRealtimeScanRefresh();
  const [spikes, setSpikes] = useState<PriceSpike[]>([]);
  const [drops, setDrops] = useState<PriceSpike[]>([]);
  const [todayMetric, setTodayMetric] = useState<DailyInflationMetric | null>(null);
  const [recentMetrics, setRecentMetrics] = useState<DailyInflationMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [tab, setTab] = useState<'spikes' | 'drops'>('spikes');
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    const supabase = createClient();

    const [productsRes, metricsRes] = await Promise.all([
      supabase
        .from('products')
        .select(
          'id, name, brand, category, avg_price, min_price, max_price, weekly_change, cheapest_chain'
        )
        .neq('product_status', 'archived')
        .not('weekly_change', 'is', null)
        .order('weekly_change', { ascending: false })
        .limit(100),
      supabase
        .from('inflation_metrics')
        .select('week_date, week_label, inflacao, ipca, produtos')
        .order('week_date', { ascending: false })
        .limit(14),
    ]);

    // Validate products response
    if (productsRes.error) {
      setErrorKind(classifyError(productsRes.error));
      setErrorMsg(productsRes.error.message);
      setLoading(false);
      return;
    }

    // Validate inflation metrics
    const metricsValidation = validateInflationData(metricsRes.data, metricsRes.error);
    if (!metricsValidation.ok && metricsRes.error) {
      setErrorKind(metricsValidation.kind);
      setErrorMsg(metricsValidation.message);
      setLoading(false);
      return;
    }

    const products = productsRes.data ?? [];
    const metrics = metricsRes.data ?? [];

    // Top 20 spikes (positive weekly_change)
    const topSpikes: PriceSpike[] = products
      .filter((p) => Number(p.weekly_change) > 0)
      .slice(0, 20)
      .map((p) => ({
        productId: p.id,
        productName: p.name,
        brand: p.brand,
        category: p.category,
        avgPrice: p.avg_price,
        weeklyChange: Number(p.weekly_change),
        minPrice: p.min_price,
        maxPrice: p.max_price,
        cheapestChain: p.cheapest_chain,
      }));

    // Top 20 drops (negative weekly_change)
    const topDrops: PriceSpike[] = products
      .filter((p) => Number(p.weekly_change) < 0)
      .sort((a, b) => Number(a.weekly_change) - Number(b.weekly_change))
      .slice(0, 20)
      .map((p) => ({
        productId: p.id,
        productName: p.name,
        brand: p.brand,
        category: p.category,
        avgPrice: p.avg_price,
        weeklyChange: Number(p.weekly_change),
        minPrice: p.min_price,
        maxPrice: p.max_price,
        cheapestChain: p.cheapest_chain,
      }));

    setSpikes(topSpikes);
    setDrops(topDrops);

    if (metrics.length > 0) {
      setTodayMetric({
        weekDate: metrics[0].week_date,
        weekLabel: metrics[0].week_label,
        inflacao: Number(metrics[0].inflacao),
        ipca:
          metrics[0].ipca === null || metrics[0].ipca === undefined
            ? null
            : Number(metrics[0].ipca),
        produtos: metrics[0].produtos,
      });
      setRecentMetrics(
        metrics.reverse().map((m) => ({
          weekDate: m.week_date,
          weekLabel: m.week_label,
          inflacao: Number(m.inflacao),
          ipca: m.ipca === null || m.ipca === undefined ? null : Number(m.ipca),
          produtos: m.produtos,
        }))
      );
    }

    setLastUpdated(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  const displayList = tab === 'spikes' ? spikes : drops;
  const _avgSpike =
    spikes.length > 0 ? spikes.reduce((s, p) => s + p.weeklyChange, 0) / spikes.length : 0;

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-4">
            <Link href="/" className="hover:text-primary transition-colors">
              Painel
            </Link>
            <ChevronRight size={12} />
            <span className="text-foreground font-medium">Inflação Diária</span>
          </div>

          {/* Header */}
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="page-title flex items-center gap-2">
                <Flame size={24} className="text-danger" />
                Painel de Inflação Diária
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Top 20 maiores altas e quedas de preço do dia, atualizadas a cada varredura.
              </p>
            </div>
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              {lastUpdated ? `Atualizado às ${lastUpdated}` : 'Atualizar'}
            </button>
          </div>

          {/* Error state */}
          {!loading && errorKind && (
            <DataErrorState
              kind={errorKind}
              message={errorMsg}
              onRetry={loadData}
              className="mb-6"
            />
          )}

          {/* KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="text-xs text-muted-foreground mb-1">Inflação do dia</div>
              <div
                className={`text-2xl font-bold tabular-nums ${(todayMetric?.inflacao ?? 0) >= 0 ? 'text-danger' : 'text-success'}`}
              >
                {loading ? '—' : formatPct(todayMetric?.inflacao ?? 0)}
              </div>
              <div className="text-xs text-muted-foreground mt-1">média dos produtos</div>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="text-xs text-muted-foreground mb-1">Maior alta</div>
              <div className="text-2xl font-bold tabular-nums text-danger">
                {loading ? '—' : spikes.length > 0 ? formatPct(spikes[0].weeklyChange) : '—'}
              </div>
              <div className="text-xs text-muted-foreground mt-1 truncate">
                {spikes[0]?.productName ?? '—'}
              </div>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="text-xs text-muted-foreground mb-1">Maior queda</div>
              <div className="text-2xl font-bold tabular-nums text-success">
                {loading ? '—' : drops.length > 0 ? formatPct(drops[0].weeklyChange) : '—'}
              </div>
              <div className="text-xs text-muted-foreground mt-1 truncate">
                {drops[0]?.productName ?? '—'}
              </div>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="text-xs text-muted-foreground mb-1">Produtos monitorados</div>
              <div className="text-2xl font-bold tabular-nums text-foreground">
                {loading ? '—' : (todayMetric?.produtos ?? spikes.length + drops.length)}
              </div>
              <div className="text-xs text-muted-foreground mt-1">com variação registrada</div>
            </div>
          </div>

          {/* Inflation trend chart */}
          {recentMetrics.length > 0 && (
            <div className="bg-card border border-border rounded-xl p-5 mb-6">
              <div className="flex items-center gap-2 mb-4">
                <BarChart2 size={16} className="text-primary" />
                <h2 className="text-sm font-semibold text-foreground">
                  Tendência de Inflação (últimas {recentMetrics.length} varreduras)
                </h2>
              </div>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart
                  accessibilityLayer
                  data={recentMetrics}
                  margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="weekLabel"
                    tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    formatter={(v: number) => [`${v.toFixed(2)}%`, 'Inflação']}
                    contentStyle={{
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="inflacao" radius={[4, 4, 0, 0]}>
                    {recentMetrics.map((m, i) => (
                      <Cell
                        key={i}
                        fill={
                          m.inflacao >= 0 ? 'var(--danger, #ef4444)' : 'var(--success, #22c55e)'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-muted/40 rounded-xl p-1 w-fit">
            <button
              aria-pressed={tab === 'spikes'}
              onClick={() => setTab('spikes')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === 'spikes'
                  ? 'bg-card shadow-sm text-danger'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingUp size={14} />
              Top 20 Altas
              {spikes.length > 0 && (
                <span className="text-xs bg-danger/10 text-danger px-1.5 py-0.5 rounded-full">
                  {spikes.length}
                </span>
              )}
            </button>
            <button
              aria-pressed={tab === 'drops'}
              onClick={() => setTab('drops')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === 'drops'
                  ? 'bg-card shadow-sm text-success'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingDown size={14} />
              Top 20 Quedas
              {drops.length > 0 && (
                <span className="text-xs bg-success/10 text-success px-1.5 py-0.5 rounded-full">
                  {drops.length}
                </span>
              )}
            </button>
          </div>

          {/* Spikes / Drops table */}
          {loading ? (
            <div className="space-y-2">
              {[...Array(10)].map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-muted animate-pulse" />
              ))}
            </div>
          ) : displayList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <AlertTriangle size={36} className="text-muted-foreground mb-3 opacity-40" />
              <p className="text-foreground font-medium">Nenhuma variação registrada hoje</p>
              <p className="text-sm text-muted-foreground mt-1">
                Execute uma varredura diária para registrar as variações de preço.
              </p>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide w-8"
                    >
                      #
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Produto
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell"
                    >
                      Categoria
                    </th>
                    <th
                      scope="col"
                      className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Preço médio
                    </th>
                    <th
                      scope="col"
                      className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Variação
                    </th>
                    <th scope="col" className="px-4 py-3 hidden lg:table-cell w-32">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        Intensidade
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-3 w-10">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayList.map((p, idx) => {
                    const isSpike = p.weeklyChange >= 0;
                    return (
                      <tr key={p.productId} className="hover:bg-muted/30 transition-colors group">
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-bold tabular-nums ${idx < 3 ? (isSpike ? 'text-danger' : 'text-success') : 'text-muted-foreground'}`}
                          >
                            {idx + 1}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground leading-tight">
                            {p.productName}
                          </div>
                          {p.brand && (
                            <div className="text-xs text-muted-foreground mt-0.5">{p.brand}</div>
                          )}
                          {p.cheapestChain && (
                            <div className="text-xs text-muted-foreground mt-0.5">
                              Mais barato: {p.cheapestChain}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="text-xs text-muted-foreground">{p.category ?? '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-semibold tabular-nums text-foreground">
                            {formatPrice(p.avgPrice)}
                          </span>
                          {p.minPrice != null && p.maxPrice != null && (
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {formatPrice(p.minPrice)} – {formatPrice(p.maxPrice)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-flex items-center gap-0.5 text-sm font-bold tabular-nums px-2 py-1 rounded-lg ${
                              isSpike ? 'text-danger bg-danger/10' : 'text-success bg-success/10'
                            }`}
                          >
                            {isSpike ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                            {formatPct(p.weeklyChange)}
                          </span>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <SpikeBar pct={p.weeklyChange} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/product-price-detail?id=${p.productId}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            Detalhes
                            <ChevronRight size={12} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
