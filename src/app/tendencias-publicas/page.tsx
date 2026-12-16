'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  ArrowUp,
  ArrowDown,
  ShoppingBasket,
  BarChart3,
  Scale,
  ArrowRight,
  RefreshCw,
  Globe,
  Shield,
  Zap,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  EconomicStrata,
  StrataBasket,
  fetchStrata,
  fetchBaskets,
  fetchAvailableQuarters,
  getCurrentQuarterLabel,
} from '@/app/comparacao-ibge/components/ibgeData';

// ── Types ──────────────────────────────────────────────────────────────────────
interface TopMover {
  id: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  avg_price?: number | null;
  weekly_change?: number | null;
  monthly_change?: number | null;
}

interface InflationPoint {
  week: string;
  PrecoBR: number;
  IPCA: number | null;
}

interface InflationMetric {
  week_label?: string;
  week_date?: string;
  inflacao: number;
  ipca: number | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function ChangeChip({ value }: { value: number | null | undefined }) {
  const v = value ?? 0;
  const pos = v > 0;
  const neg = v < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${pos ? 'bg-red-50 text-red-600' : neg ? 'bg-green-50 text-green-700' : 'bg-muted text-muted-foreground'}`}
    >
      {pos ? <ArrowUp size={10} /> : neg ? <ArrowDown size={10} /> : null}
      {pos ? '+' : ''}
      {v.toFixed(1)}%
    </span>
  );
}

interface TooltipPayloadItem {
  name: string;
  value: number;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}

function ChartTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const pb = payload.find((p) => p.name === 'PrecoBR');
  const ipca = payload.find((p) => p.name === 'IPCA' && typeof p.value === 'number');
  return (
    <div className="bg-card border border-border rounded-xl p-3 shadow-elevated text-sm min-w-[150px]">
      <p className="font-semibold text-foreground mb-1.5 text-xs">{label}</p>
      {pb && (
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground text-xs">PrecoBR</span>
          <span className="font-bold text-primary tabular-nums">
            {pb.value >= 0 ? '+' : ''}
            {pb.value.toFixed(2)}%
          </span>
        </div>
      )}
      {ipca && (
        <div className="flex justify-between gap-4 mt-1">
          <span className="text-muted-foreground text-xs">IPCA</span>
          <span className="font-bold text-amber-500 tabular-nums">
            {ipca.value >= 0 ? '+' : ''}
            {ipca.value.toFixed(2)}%
          </span>
        </div>
      )}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function TendenciasPublicasPage() {
  const [topMovers, setTopMovers] = useState<TopMover[]>([]);
  const [inflationData, setInflationData] = useState<InflationPoint[]>([]);
  const [strata, setStrata] = useState<EconomicStrata[]>([]);
  const [strataBaskets, setStrataBaskets] = useState<StrataBasket[]>([]);
  const [divergenceQuarter, setDivergenceQuarter] = useState<string>(getCurrentQuarterLabel());
  const [productsCount, setProductsCount] = useState<number | null>(null);
  const [chainsCount, setChainsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState('');

  useEffect(() => {
    const now = new Date();
    setLastUpdated(
      now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    );

    const supabase = createClient();

    async function loadData() {
      try {
        // Top movers
        const { data: movers } = await supabase
          .from('products')
          .select('id, name, brand, category, avg_price, weekly_change, monthly_change')
          .neq('product_status', 'archived')
          .not('weekly_change', 'is', null)
          .order('weekly_change', { ascending: false })
          .limit(8);
        if (movers) setTopMovers(movers as TopMover[]);

        // Inflation trend
        const { data: metrics } = await supabase
          .from('inflation_metrics')
          .select('week_label, week_date, inflacao, ipca')
          .order('week_date', { ascending: false })
          .limit(26);
        if (metrics && metrics.length > 0) {
          setInflationData(
            (metrics as InflationMetric[]).reverse().map((m) => ({
              week: m.week_label ?? m.week_date ?? '',
              PrecoBR: Number(m.inflacao),
              IPCA: m.ipca === null || m.ipca === undefined ? null : Number(m.ipca),
            }))
          );
        }

        // Counters
        const [prodRes, chainRes] = await Promise.all([
          supabase.from('products').select('id', { count: 'exact', head: true }),
          supabase
            .from('supermarket_chains')
            .select('id', { count: 'exact', head: true })
            .eq('enabled', true),
        ]);
        if (typeof prodRes.count === 'number') setProductsCount(prodRes.count);
        if (typeof chainRes.count === 'number') setChainsCount(chainRes.count);

        // Class divergence: latest quarter that has IBGE reference data, computed from real basket prices
        const [strataRows, quarters] = await Promise.all([fetchStrata(), fetchAvailableQuarters()]);
        setStrata(strataRows);
        const candidates = [...quarters].reverse();
        for (const q of candidates) {
          const baskets = await fetchBaskets(q);
          if (baskets.some((b) => b.divergencePct !== null)) {
            setStrataBaskets(baskets);
            setDivergenceQuarter(q);
            break;
          }
        }
      } catch {
        // Public page: sections without data show their own empty state
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  const chartData = inflationData;

  const withDivergence = strataBaskets.filter((b) => b.divergencePct !== null);
  const avgDivergence =
    withDivergence.length > 0
      ? Math.round(
          (withDivergence.reduce((s, b) => s + (b.divergencePct as number), 0) /
            withDivergence.length) *
            10
        ) / 10
      : null;

  const avgInflacao =
    inflationData.length > 0
      ? inflationData.reduce((s, p) => s + p.PrecoBR, 0) / inflationData.length
      : null;
  const ipcaValues = inflationData.filter((p) => p.IPCA !== null).map((p) => p.IPCA as number);
  const avgIpca =
    ipcaValues.length > 0 ? ipcaValues.reduce((s, v) => s + v, 0) / ipcaValues.length : null;

  const divergenceData = withDivergence.map((b) => ({
    name: b.strataId,
    label: `Classe ${b.strataId}`,
    divergence: b.divergencePct as number,
    precobrTotal: b.totalPrecobr,
    ibgeTotal: b.totalIbge,
  }));

  const strataColor = (id: string) => strata.find((s) => s.id === id)?.color ?? '#64748b';
  const maxAbsDivergence = Math.max(
    1,
    ...withDivergence.map((b) => Math.abs(b.divergencePct as number))
  );
  const topDivergence = withDivergence.reduce<StrataBasket | null>(
    (acc, b) => (!acc || (b.divergencePct as number) > (acc.divergencePct as number) ? b : acc),
    null
  );

  const fmtCount = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR'));

  return (
    <div className="min-h-screen bg-background">
      {/* ── Top Nav ── */}
      <header className="sticky top-0 z-50 bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center">
              <BarChart3 size={14} className="text-white" />
            </div>
            <span className="font-bold text-foreground text-sm tracking-tight">PrecoBR</span>
            <span className="hidden sm:inline text-xs text-muted-foreground border-l border-border pl-2.5 ml-0.5">
              Tendências de Preços
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <RefreshCw size={11} />
              Atualizado {lastUpdated || '—'}
            </span>
            <Link href="/login" className="btn-primary text-xs px-3 py-1.5">
              Acessar Plataforma
            </Link>
          </div>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0F4C81] via-[#1a5c96] to-[#0d3d6b] py-16 sm:py-20">
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 bg-white/10 text-white/90 text-xs font-medium px-3 py-1.5 rounded-full mb-5 border border-white/20">
              <Zap size={11} />
              Dados de supermercados brasileiros — sem cadastro
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight mb-4">
              Inflação real dos
              <br />
              <span className="text-amber-400">supermercados</span> brasileiros
            </h1>
            <p className="text-white/75 text-base sm:text-lg leading-relaxed mb-8 max-w-xl">
              Monitoramos preços nas principais redes varejistas e comparamos com o IPCA oficial do
              IBGE — por classe social, categoria e região.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 bg-white text-primary font-semibold text-sm px-5 py-2.5 rounded-lg hover:bg-white/90 transition-colors"
              >
                Acesso completo <ArrowRight size={14} />
              </Link>
              <a
                href="#tendencias"
                className="inline-flex items-center gap-2 bg-white/10 text-white font-semibold text-sm px-5 py-2.5 rounded-lg hover:bg-white/20 transition-colors border border-white/20"
              >
                Ver tendências
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── KPI Strip ── */}
      <section className="bg-card border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              {
                label: 'Inflação semanal média',
                value: avgInflacao === null ? '—' : `${avgInflacao.toFixed(2)}%`,
                sub:
                  avgIpca === null ? 'sem IPCA real disponível' : `vs IPCA ${avgIpca.toFixed(2)}%`,
                icon: <TrendingUp size={16} />,
                color: 'text-danger',
              },
              {
                label: 'Divergência vs IBGE',
                value:
                  avgDivergence === null
                    ? '—'
                    : `${avgDivergence >= 0 ? '+' : ''}${avgDivergence}%`,
                sub:
                  avgDivergence === null ? 'aguardando referência IBGE' : 'média todas as classes',
                icon: <Scale size={16} />,
                color: 'text-warning',
              },
              {
                label: 'Produtos monitorados',
                value: fmtCount(productsCount),
                sub: 'no catálogo',
                icon: <ShoppingBasket size={16} />,
                color: 'text-primary',
              },
              {
                label: 'Redes cobertas',
                value: fmtCount(chainsCount),
                sub: 'redes ativas',
                icon: <Globe size={16} />,
                color: 'text-success',
              },
            ].map((kpi, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className={`mt-0.5 ${kpi.color}`}>{kpi.icon}</div>
                <div>
                  <p className="text-xs text-muted-foreground leading-tight">{kpi.label}</p>
                  <p className={`text-xl font-bold tabular-nums ${kpi.color} mt-0.5`}>
                    {kpi.value}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <main id="tendencias" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        {/* ── Inflation Trend Chart ── */}
        <section>
          <div className="flex items-start justify-between mb-4 gap-4">
            <div>
              <h2 className="text-xl font-bold text-foreground">Tendência de Inflação Semanal</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Variação de preços do mesmo item na mesma rede vs. IPCA oficial (últimas 26
                semanas). Semanas antes de 30/11/2026 não têm dados suficientes para o cálculo.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-primary inline-block rounded" />
                PrecoBR
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-500 inline-block rounded border-dashed" />
                IPCA
              </span>
            </div>
          </div>
          <div className="card p-5">
            {loading ? (
              <div className="animate-pulse bg-muted rounded-xl h-64 w-full" />
            ) : chartData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-muted-foreground text-center px-6">
                A tendência semanal aparece após as primeiras medições de inflação.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart
                  accessibilityLayer
                  data={chartData}
                  margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="pubGradPB" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="pubGradIPCA" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="week"
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    tickLine={false}
                    axisLine={false}
                    interval={chartData.length <= 12 ? 0 : 3}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="PrecoBR"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    fill="url(#pubGradPB)"
                    dot={false}
                    activeDot={{ r: 4, fill: 'var(--primary)', strokeWidth: 0 }}
                  />
                  {inflationData.some((p) => p.IPCA !== null) && (
                    <Area
                      type="monotone"
                      dataKey="IPCA"
                      stroke="#F59E0B"
                      strokeWidth={1.5}
                      strokeDasharray="5 3"
                      fill="url(#pubGradIPCA)"
                      dot={false}
                      activeDot={{ r: 3, fill: '#F59E0B', strokeWidth: 0 }}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* ── Bento: Top Movers + Divergence ── */}
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Top Movers — spans 3 cols */}
          <div className="lg:col-span-3 card flex flex-col">
            <div className="p-5 border-b border-border">
              <h2 className="section-header">Maiores Altas da Semana</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Produtos com maior variação de preço nos últimos 7 dias
              </p>
            </div>
            <div className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="px-5 py-3 flex items-center gap-3">
                    <div className="h-4 bg-muted animate-pulse rounded flex-1" />
                    <div className="h-4 w-16 bg-muted animate-pulse rounded" />
                  </div>
                ))
              ) : topMovers.length === 0 ? (
                <div className="px-5 py-10 text-center text-muted-foreground text-sm">
                  Dados disponíveis após a primeira varredura de preços.
                </div>
              ) : (
                topMovers.slice(0, 8).map((p, i) => (
                  <div
                    key={p.id}
                    className="px-5 py-3 flex items-center gap-3 hover:bg-muted/40 transition-colors"
                  >
                    <span className="text-xs font-bold text-muted-foreground w-5 tabular-nums">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.brand ?? p.category ?? '—'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums text-foreground">
                        {p.avg_price != null ? `R$ ${p.avg_price.toFixed(2)}` : '—'}
                      </p>
                      <ChangeChip value={p.weekly_change} />
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="p-4 border-t border-border mt-auto">
              <Link
                href="/login"
                className="text-xs text-primary font-semibold flex items-center gap-1 hover:underline"
              >
                Ver todos os produtos <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          {/* Inflation Benchmarks — spans 2 cols */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* Divergence bar chart */}
            <div className="card p-5 flex-1">
              <h2 className="section-header mb-1">Divergência vs. IBGE</h2>
              <p className="text-xs text-muted-foreground mb-4">
                Diferença dos preços coletados em relação ao IPCA por classe social (
                {divergenceQuarter.replace('-', ' ')})
              </p>
              {loading ? (
                <div className="animate-pulse bg-muted rounded-xl h-40 w-full" />
              ) : divergenceData.length === 0 ? (
                <div className="h-40 flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                  A comparação por classe aparece quando os preços de referência do IBGE são
                  cadastrados.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart
                    accessibilityLayer
                    data={divergenceData}
                    margin={{ top: 0, right: 0, left: -30, bottom: 0 }}
                    barSize={28}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      formatter={(value: number) => [
                        `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`,
                        'Divergência',
                      ]}
                      contentStyle={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="divergence" radius={[4, 4, 0, 0]}>
                      {divergenceData.map((entry) => (
                        <Cell key={entry.name} fill={strataColor(entry.name)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Basket cost summary */}
            <div className="card p-5">
              <h2 className="section-header mb-1">Custo da Cesta Básica</h2>
              <p className="text-xs text-muted-foreground mb-3">
                Comparativo PrecoBR vs. IBGE por classe ({divergenceQuarter.replace('-', ' ')})
              </p>
              {withDivergence.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Sem dados de referência IBGE para comparar.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {withDivergence.slice(0, 5).map((b) => (
                      <div key={b.strataId} className="flex items-center gap-2">
                        <span className="text-xs font-bold text-muted-foreground w-14 shrink-0">
                          Classe {b.strataId}
                        </span>
                        <div className="flex-1 bg-muted rounded-full h-1.5 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(100, (Math.abs(b.divergencePct as number) / maxAbsDivergence) * 100)}%`,
                              backgroundColor: strataColor(b.strataId),
                            }}
                          />
                        </div>
                        <span className="text-xs font-bold tabular-nums text-foreground w-14 text-right shrink-0">
                          {(b.divergencePct as number) >= 0 ? '+' : ''}
                          {(b.divergencePct as number).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                  {topDivergence && (topDivergence.divergencePct as number) > 0 && (
                    <p className="text-xs text-muted-foreground mt-3 pt-3 border-t border-border">
                      A maior diferença está na{' '}
                      <strong className="text-danger">Classe {topDivergence.strataId}</strong>:{' '}
                      <strong className="text-danger">
                        +{(topDivergence.divergencePct as number).toFixed(1)}%
                      </strong>{' '}
                      acima da referência do IPCA.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </section>

        {/* ── Trust Strip ── */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            {
              icon: <Shield size={20} className="text-primary" />,
              title: 'Dados verificados',
              desc: 'Preços coletados diretamente dos sites das redes varejistas.',
            },
            {
              icon: <RefreshCw size={20} className="text-success" />,
              title: 'Atualização semanal',
              desc: 'Varreduras automáticas toda semana garantem dados frescos e confiáveis.',
            },
            {
              icon: <Scale size={20} className="text-warning" />,
              title: 'Metodologia IBGE',
              desc: 'Comparamos com preços de referência do IPCA, por classe social e item da cesta.',
            },
          ].map((item, i) => (
            <div key={i} className="card p-5 flex gap-4">
              <div className="mt-0.5 shrink-0">{item.icon}</div>
              <div>
                <p className="font-semibold text-foreground text-sm">{item.title}</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </section>

        {/* ── CTA ── */}
        <section className="card p-8 bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20 text-center">
          <h2 className="text-xl font-bold text-foreground mb-2">Acesso completo à plataforma</h2>
          <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
            Alertas de preço, comparação entre redes, previsão de tendências e relatórios salariais
            — tudo em um só lugar.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link href="/login" className="btn-primary">
              Entrar na plataforma <ArrowRight size={14} />
            </Link>
            <Link href="/comparacao-ibge" className="btn-secondary">
              Comparação IBGE detalhada
            </Link>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border bg-card mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>© 2026 PrecoBR — Monitoramento de preços no varejo brasileiro</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground transition-colors">
              Plataforma
            </Link>
            <Link href="/comparacao-ibge" className="hover:text-foreground transition-colors">
              Comparação IBGE
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
