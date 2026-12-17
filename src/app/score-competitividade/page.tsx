'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice, { STALE_AFTER_DAYS, daysSince } from '@/components/DataNotice';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';
import {
  Trophy,
  RefreshCw,
  Filter,
  BarChart3,
  ShoppingCart,
  MapPin,
  Star,
  Award,
  Medal,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  Legend,
} from 'recharts';

// ── Types ─────────────────────────────────────────────────────────────────────
interface CompScore {
  id: string;
  chain_name: string;
  state_code: string;
  category: string;
  score: number;
  avg_price: number;
  min_price: number;
  max_price: number;
  product_count: number;
  rank_position: number;
  rank_total: number;
  computed_at: string;
}

interface AggregatedChain {
  chain_name: string;
  avg_score: number;
  categories: Record<string, number>;
  products: number;
  rank: number;
}

const STATES = [
  { code: 'ALL', name: 'Nacional' },
  { code: 'SP', name: 'São Paulo' },
  { code: 'RJ', name: 'Rio de Janeiro' },
  { code: 'MG', name: 'Minas Gerais' },
  { code: 'BA', name: 'Bahia' },
  { code: 'PE', name: 'Pernambuco' },
  { code: 'AL', name: 'Alagoas' },
  { code: 'CE', name: 'Ceará' },
  { code: 'RS', name: 'Rio Grande do Sul' },
  { code: 'PR', name: 'Paraná' },
];

const CATEGORIES = [
  'ALL',
  'Laticínios',
  'Carnes',
  'Hortifruti',
  'Padaria',
  'Bebidas',
  'Limpeza',
  'Higiene',
  'Congelados',
];

const _SCORE_COLORS = ['#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444'];

function getScoreColor(score: number): string {
  if (score >= 80) return '#22c55e';
  if (score >= 65) return '#84cc16';
  if (score >= 50) return '#eab308';
  if (score >= 35) return '#f97316';
  return '#ef4444';
}

function getScoreLabel(score: number): string {
  if (score >= 80) return 'Excelente';
  if (score >= 65) return 'Bom';
  if (score >= 50) return 'Regular';
  if (score >= 35) return 'Fraco';
  return 'Crítico';
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <Award size={18} className="text-yellow-500" />;
  if (rank === 2) return <Medal size={18} className="text-slate-400" />;
  if (rank === 3) return <Medal size={18} className="text-amber-600" />;
  return <span className="text-xs font-bold text-muted-foreground">#{rank}</span>;
}

// ── Score Bar ─────────────────────────────────────────────────────────────────
function ScoreBar({ score }: { score: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${score}%`, backgroundColor: getScoreColor(score) }}
        />
      </div>
      <span className="text-xs font-bold w-8 text-right" style={{ color: getScoreColor(score) }}>
        {score.toFixed(0)}
      </span>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ScoreCompetitividadePage() {
  const supabase = createClient();
  const { refreshKey } = useRealtimeScanRefresh();
  const [scores, setScores] = useState<CompScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedState, setSelectedState] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [viewMode, setViewMode] = useState<'ranking' | 'radar' | 'heatmap'>('ranking');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [computedAt, setComputedAt] = useState<string | null>(null);

  const fetchScores = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('chain_competitiveness_scores')
        .select('*')
        .eq('state_code', selectedState)
        .order('score', { ascending: false });

      if (selectedCategory !== 'ALL') {
        query = query.eq('category', selectedCategory);
      } else {
        query = query.eq('category', 'ALL');
      }

      const { data, error } = await query.limit(200);
      if (!error && data) {
        setScores(data);
        if (data.length > 0) {
          setLastUpdated(new Date(data[0].computed_at).toLocaleString('pt-BR'));
          setComputedAt(data[0].computed_at);
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [selectedState, selectedCategory, supabase]);

  useEffect(() => {
    fetchScores();
  }, [fetchScores, refreshKey]);

  // Aggregate by chain for ranking view
  const chainRanking: AggregatedChain[] = React.useMemo(() => {
    const map: Record<
      string,
      { total: number; count: number; products: number; categories: Record<string, number> }
    > = {};
    scores.forEach((s) => {
      if (!map[s.chain_name])
        map[s.chain_name] = { total: 0, count: 0, products: 0, categories: {} };
      map[s.chain_name].total += s.score;
      map[s.chain_name].count += 1;
      map[s.chain_name].products = Math.max(map[s.chain_name].products, s.product_count);
      map[s.chain_name].categories[s.category] = s.score;
    });
    return Object.entries(map)
      .map(([chain_name, v]) => ({
        chain_name,
        avg_score: v.count > 0 ? v.total / v.count : 0,
        categories: v.categories,
        products: v.products,
        rank: 0,
      }))
      .sort((a, b) => b.avg_score - a.avg_score)
      .map((c, i) => ({ ...c, rank: i + 1 }));
  }, [scores]);

  // Bar chart data
  const barData = chainRanking.slice(0, 10).map((c) => ({
    name: c.chain_name.length > 12 ? c.chain_name.slice(0, 12) + '…' : c.chain_name,
    score: parseFloat(c.avg_score.toFixed(1)),
    fill: getScoreColor(c.avg_score),
  }));

  // Radar data for top 3 chains across categories
  const top3 = chainRanking.slice(0, 3);
  const radarCategories = CATEGORIES.filter((c) => c !== 'ALL');
  const radarData = radarCategories.map((cat) => {
    const entry: Record<string, string | number> = { category: cat };
    top3.forEach((chain) => {
      // sem dado na categoria = lacuna (null), nunca uma nota neutra inventada
      const v = chain.categories[cat];
      entry[chain.chain_name] =
        v === undefined ? (null as unknown as number) : parseFloat(v.toFixed(1));
    });
    return entry;
  });

  const RADAR_COLORS = ['#3b82f6', '#22c55e', '#f59e0b'];

  // KPIs
  const topChain = chainRanking[0];
  const avgScore =
    chainRanking.length > 0
      ? chainRanking.reduce((s, c) => s + c.avg_score, 0) / chainRanking.length
      : 0;
  const highCompetitive = chainRanking.filter((c) => c.avg_score >= 65).length;

  return (
    <AppLayout>
      <RoleGuard minRole="viewer">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            {(daysSince(computedAt) ?? 0) >= STALE_AFTER_DAYS && (
              <DataNotice tone="stale" title="Scores desatualizados">
                Os scores são recalculados no fim da varredura semanal e o último cálculo foi em{' '}
                {lastUpdated} (há {daysSince(computedAt)} dias). Os valores não refletem os preços
                atuais.
              </DataNotice>
            )}
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Trophy size={22} className="text-yellow-500" />
                  <h1 className="text-xl font-bold text-foreground">Score de Competitividade</h1>
                </div>
                <p className="text-sm text-muted-foreground">
                  Ranking automático das redes mais competitivas por categoria e estado
                  {lastUpdated && <span className="ml-2 text-xs">· Atualizado: {lastUpdated}</span>}
                </p>
              </div>
              <button
                onClick={fetchScores}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>

            <p className="text-xs text-muted-foreground bg-muted/40 border border-border rounded-lg px-3 py-2 leading-relaxed">
              Como é calculado: cada produto da rede é comparado com a média do mesmo produto nas
              redes que o vendem (só preços em estoque dos últimos 14 dias, em 3 ou mais redes). A
              nota vai de 0 a 100: 50 = preço igual à média; cada 1% abaixo da média soma 2,5
              pontos. Redes com poucos produtos comparáveis (menos de 30 no geral, 10 por categoria
              ou estado) não entram, para não classificar com base em amostra pequena.
            </p>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: 'Rede Líder',
                  value: topChain?.chain_name ?? '—',
                  sub: topChain ? `Score ${topChain.avg_score.toFixed(0)}` : '',
                  icon: <Trophy size={18} className="text-yellow-500" />,
                  color: 'text-yellow-500',
                },
                {
                  label: 'Score Médio',
                  value: avgScore.toFixed(1),
                  sub: getScoreLabel(avgScore),
                  icon: <BarChart3 size={18} className="text-primary" />,
                  color: 'text-primary',
                },
                {
                  label: 'Redes Competitivas',
                  value: highCompetitive.toString(),
                  sub: `de ${chainRanking.length} avaliadas`,
                  icon: <Star size={18} className="text-green-500" />,
                  color: 'text-green-500',
                },
                {
                  label: 'Categorias',
                  value: (selectedCategory === 'ALL' ? radarCategories.length : 1).toString(),
                  sub: selectedCategory === 'ALL' ? 'todas as categorias' : selectedCategory,
                  icon: <ShoppingCart size={18} className="text-accent" />,
                  color: 'text-accent',
                },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    {kpi.icon}
                    <span className="text-xs text-muted-foreground font-medium">{kpi.label}</span>
                  </div>
                  <p className={`text-xl font-bold ${kpi.color} truncate`}>{kpi.value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Filters */}
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <Filter size={14} className="text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">Filtros:</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin size={14} className="text-muted-foreground" />
                  <select
                    aria-label="Estado"
                    value={selectedState}
                    onChange={(e) => setSelectedState(e.target.value)}
                    className="text-sm bg-muted border border-border rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <ShoppingCart size={14} className="text-muted-foreground" />
                  <select
                    aria-label="Categoria"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="text-sm bg-muted border border-border rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'ALL' ? 'Todas as categorias' : c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ml-auto flex items-center gap-1 bg-muted rounded-lg p-1">
                  {(['ranking', 'radar', 'heatmap'] as const).map((mode) => (
                    <button
                      aria-pressed={viewMode === mode}
                      key={mode}
                      onClick={() => setViewMode(mode)}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors capitalize ${
                        viewMode === mode
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode === 'ranking' ? 'Ranking' : mode === 'radar' ? 'Radar' : 'Heatmap'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <RefreshCw size={24} className="animate-spin text-primary" />
              </div>
            ) : (
              <>
                {/* Ranking View */}
                {viewMode === 'ranking' && (
                  <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
                    {/* Bar Chart */}
                    <div className="xl:col-span-3 bg-card border border-border rounded-xl p-5">
                      <h2 className="text-sm font-semibold text-foreground mb-4">Score por Rede</h2>
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart
                          accessibilityLayer
                          data={barData}
                          layout="vertical"
                          margin={{ left: 8, right: 24 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tick={{ fontSize: 11 }}
                            stroke="var(--muted-foreground)"
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            tick={{ fontSize: 11 }}
                            stroke="var(--muted-foreground)"
                            width={90}
                          />
                          <Tooltip
                            contentStyle={{
                              background: 'var(--card)',
                              border: '1px solid var(--border)',
                              borderRadius: 8,
                            }}
                            formatter={(v: number) => [`${v} pts`, 'Score']}
                          />
                          <Bar dataKey="score" radius={[0, 4, 4, 0]}>
                            {barData.map((entry, i) => (
                              <Cell key={i} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Ranking Table */}
                    <div className="xl:col-span-2 bg-card border border-border rounded-xl p-5">
                      <h2 className="text-sm font-semibold text-foreground mb-4">
                        Classificação Completa
                      </h2>
                      <div className="space-y-2 overflow-y-auto max-h-72">
                        {chainRanking.map((chain) => (
                          <div
                            key={chain.chain_name}
                            className="flex items-center gap-3 p-2.5 rounded-lg bg-muted/40 hover:bg-muted/70 transition-colors"
                          >
                            <div className="w-6 flex items-center justify-center flex-shrink-0">
                              <RankBadge rank={chain.rank} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">
                                {chain.chain_name}
                              </p>
                              <ScoreBar score={chain.avg_score} />
                            </div>
                            <span
                              className="text-xs font-bold px-2 py-0.5 rounded-full"
                              style={{
                                color: getScoreColor(chain.avg_score),
                                background: `${getScoreColor(chain.avg_score)}20`,
                              }}
                            >
                              {getScoreLabel(chain.avg_score)}
                            </span>
                            <span className="text-[10px] text-muted-foreground w-20 text-right flex-shrink-0">
                              {chain.products} produtos
                            </span>
                          </div>
                        ))}
                        {chainRanking.length === 0 && (
                          <p className="text-sm text-muted-foreground text-center py-8">
                            Nenhum dado disponível para os filtros selecionados.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Radar View */}
                {viewMode === 'radar' && (
                  <div className="bg-card border border-border rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-foreground mb-1">
                      Radar de Competitividade — Top 3 Redes
                    </h2>
                    <p className="text-xs text-muted-foreground mb-4">
                      Comparação multidimensional por categoria
                    </p>
                    <ResponsiveContainer width="100%" height={380}>
                      <RadarChart accessibilityLayer data={radarData}>
                        <PolarGrid stroke="var(--border)" />
                        <PolarAngleAxis
                          dataKey="category"
                          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        />
                        {top3.map((chain, i) => (
                          <Radar
                            key={chain.chain_name}
                            name={chain.chain_name}
                            dataKey={chain.chain_name}
                            stroke={RADAR_COLORS[i]}
                            fill={RADAR_COLORS[i]}
                            fillOpacity={0.15}
                          />
                        ))}
                        <Legend />
                        <Tooltip
                          contentStyle={{
                            background: 'var(--card)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                          }}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Heatmap View */}
                {viewMode === 'heatmap' && (
                  <div className="bg-card border border-border rounded-xl p-5 overflow-x-auto">
                    <h2 className="text-sm font-semibold text-foreground mb-1">
                      Heatmap de Scores
                    </h2>
                    <p className="text-xs text-muted-foreground mb-4">Score por rede × categoria</p>
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr>
                          <th
                            scope="col"
                            className="text-left p-2 text-muted-foreground font-medium sticky left-0 bg-card"
                          >
                            Rede
                          </th>
                          {radarCategories.map((cat) => (
                            <th
                              scope="col"
                              key={cat}
                              className="p-2 text-muted-foreground font-medium text-center whitespace-nowrap"
                            >
                              {cat}
                            </th>
                          ))}
                          <th
                            scope="col"
                            className="p-2 text-muted-foreground font-medium text-center"
                          >
                            Média
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {chainRanking.map((chain) => (
                          <tr key={chain.chain_name} className="border-t border-border/50">
                            <td className="p-2 font-semibold text-foreground sticky left-0 bg-card whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <RankBadge rank={chain.rank} />
                                {chain.chain_name}
                              </div>
                            </td>
                            {radarCategories.map((cat) => {
                              const s = chain.categories[cat] ?? 50;
                              return (
                                <td key={cat} className="p-1 text-center">
                                  <div
                                    className="inline-block px-2 py-1 rounded font-bold text-white text-xs"
                                    style={{ backgroundColor: getScoreColor(s) }}
                                  >
                                    {s.toFixed(0)}
                                  </div>
                                </td>
                              );
                            })}
                            <td className="p-1 text-center">
                              <div
                                className="inline-block px-2 py-1 rounded font-bold text-white text-xs"
                                style={{ backgroundColor: getScoreColor(chain.avg_score) }}
                              >
                                {chain.avg_score.toFixed(0)}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {/* Legend */}
                    <div className="flex items-center gap-3 mt-4 flex-wrap">
                      <span className="text-xs text-muted-foreground">Legenda:</span>
                      {[
                        { label: 'Excelente (≥80)', color: '#22c55e' },
                        { label: 'Bom (65–79)', color: '#84cc16' },
                        { label: 'Regular (50–64)', color: '#eab308' },
                        { label: 'Fraco (35–49)', color: '#f97316' },
                        { label: 'Crítico (<35)', color: '#ef4444' },
                      ].map((l) => (
                        <div key={l.label} className="flex items-center gap-1">
                          <div className="w-3 h-3 rounded" style={{ backgroundColor: l.color }} />
                          <span className="text-xs text-muted-foreground">{l.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
