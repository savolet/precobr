'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice from '@/components/DataNotice';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import {
  TrendingUp,
  Minus,
  RefreshCw,
  AlertTriangle,
  Calendar,
  MapPin,
  Zap,
  Info,
  ChevronDown,
  ChevronUp,
  Flame,
  ShieldAlert,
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
} from 'recharts';

// ── Types ─────────────────────────────────────────────────────────────────────
interface DemandForecast {
  id: string;
  product_id: string;
  product_name?: string;
  product_category?: string;
  chain_id: string | null;
  chain_name?: string;
  state_code: string | null;
  forecast_date: string;
  base_price: number | null;
  predicted_price: number;
  lower_bound: number | null;
  upper_bound: number | null;
  pct_change_expected: number | null;
  confidence: number;
  peak_risk: string;
  drivers: string[];
  computed_at: string;
}

interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  state_code: string | null;
  region: string | null;
  holiday_type: string;
  impact_level: string;
}

interface CrossCorrelation {
  product_a_id: string;
  product_a_name?: string;
  product_b_id: string;
  product_b_name?: string;
  correlation: number;
  lag_days: number;
}

type RiskLevel = 'all' | 'low' | 'medium' | 'high' | 'critical';

const RISK_CONFIG: Record<
  string,
  { label: string; color: string; bg: string; border: string; icon: React.ReactNode }
> = {
  low: {
    label: 'Baixo',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    icon: <Minus size={14} className="text-emerald-400" />,
  },
  medium: {
    label: 'Médio',
    color: 'text-yellow-400',
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/30',
    icon: <TrendingUp size={14} className="text-yellow-400" />,
  },
  high: {
    label: 'Alto',
    color: 'text-orange-400',
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/30',
    icon: <Flame size={14} className="text-orange-400" />,
  },
  critical: {
    label: 'Crítico',
    color: 'text-red-400',
    bg: 'bg-red-500/10',
    border: 'border-red-500/30',
    icon: <ShieldAlert size={14} className="text-red-400" />,
  },
};

const IMPACT_CONFIG: Record<string, { color: string; bg: string }> = {
  low: { color: 'text-blue-400', bg: 'bg-blue-500/10' },
  medium: { color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
  high: { color: 'text-red-400', bg: 'bg-red-500/10' },
};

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

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
function fmtCurrency(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
function fmtPct(v: number): string {
  return (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
}

// ── Main Component ─────────────────────────────────────────────────────────────
type ForecastRow = Omit<
  DemandForecast,
  'product_name' | 'product_category' | 'chain_name' | 'drivers'
> & {
  drivers?: unknown;
  products?: { name?: string; category?: string | null } | null;
  chains?: { name?: string | null } | null;
};

type CorrelationRow = Omit<CrossCorrelation, 'product_a_name' | 'product_b_name'> & {
  product_a?: { name?: string } | null;
  product_b?: { name?: string } | null;
};

export default function PrevisaoDemandaPage() {
  const [forecasts, setForecasts] = useState<DemandForecast[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [correlations, setCorrelations] = useState<CrossCorrelation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskLevel>('all');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState<'forecasts' | 'holidays' | 'correlations'>(
    'forecasts'
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const supabase = createClient();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      // Forecasts with product join
      const { data: fData, error: fErr } = await supabase
        .from('demand_forecasts')
        .select(
          `
          *,
          products:product_id (name, category),
          chains:chain_id (name)
        `
        )
        .gte('forecast_date', new Date().toISOString().split('T')[0])
        .order('forecast_date', { ascending: true })
        .limit(50);

      if (fErr) throw fErr;
      setForecasts(
        (fData ?? []).map((r: ForecastRow) => ({
          ...r,
          product_name: r.products?.name ?? r.product_id,
          product_category: r.products?.category ?? undefined,
          chain_name: r.chains?.name ?? undefined,
          drivers: Array.isArray(r.drivers) ? r.drivers : [],
        }))
      );

      // Holidays
      const { data: hData, error: hErr } = await supabase
        .from('regional_holidays')
        .select('*')
        .gte('holiday_date', new Date().toISOString().split('T')[0])
        .order('holiday_date', { ascending: true })
        .limit(20);

      if (hErr) throw hErr;
      setHolidays(hData ?? []);

      // Correlations
      const { data: cData, error: cErr } = await supabase
        .from('cross_price_correlations')
        .select(
          `
          *,
          product_a:product_a_id (name),
          product_b:product_b_id (name)
        `
        )
        .order('correlation', { ascending: false })
        .limit(20);

      if (cErr) throw cErr;
      setCorrelations(
        (cData ?? []).map((r: CorrelationRow) => ({
          ...r,
          product_a_name: r.product_a?.name,
          product_b_name: r.product_b?.name,
        }))
      );
    } catch (err: unknown) {
      setForecasts([]);
      setHolidays([]);
      setCorrelations([]);
      setLoadError(
        (err as { message?: string } | null)?.message ||
          'Não foi possível carregar os dados de previsão.'
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = forecasts.filter((f) => {
    if (riskFilter !== 'all' && f.peak_risk !== riskFilter) return false;
    if (stateFilter !== 'ALL' && f.state_code !== stateFilter && f.state_code !== null)
      return false;
    return true;
  });

  // KPIs
  const _criticalCount = forecasts.filter((f) => f.peak_risk === 'critical').length;
  const _highCount = forecasts.filter((f) => f.peak_risk === 'high').length;
  const _avgConfidence =
    forecasts.length > 0
      ? ((forecasts.reduce((s, f) => s + f.confidence, 0) / forecasts.length) * 100).toFixed(0)
      : '0';
  const _nextHoliday = holidays[0];

  // Chart data — risk distribution
  const riskDist = ['low', 'medium', 'high', 'critical'].map((r) => ({
    name: RISK_CONFIG[r].label,
    count: forecasts.filter((f) => f.peak_risk === r).length,
    fill:
      r === 'low' ? '#34d399' : r === 'medium' ? '#fbbf24' : r === 'high' ? '#fb923c' : '#f87171',
  }));

  // Timeline chart for selected forecast
  const selectedForecast = expandedId ? forecasts.find((f) => f.id === expandedId) : null;
  const timelineData = selectedForecast
    ? [
        { label: 'Preço Base', price: selectedForecast.base_price ?? 0, type: 'actual' },
        { label: 'Limite Inferior', price: selectedForecast.lower_bound ?? 0, type: 'bound' },
        { label: 'Previsto', price: selectedForecast.predicted_price, type: 'forecast' },
        { label: 'Limite Superior', price: selectedForecast.upper_bound ?? 0, type: 'bound' },
      ]
    : [];

  return (
    <RoleGuard minRole="viewer">
      <AppLayout>
        <div className="p-6 space-y-6">
          <DataNotice tone="partial" title="Sem previsões calculadas">
            Nenhuma rotina calcula previsões de demanda hoje: as previsões de exemplo (números
            sorteados) foram removidas e a correlação entre produtos está vazia. O que existe de
            real aqui é o calendário de feriados. Para a previsão de preço de um produto com
            histórico, use{' '}
            <a href="/previsao-precos" className="underline">
              Previsão de Preços
            </a>
            .
          </DataNotice>
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Zap size={22} className="text-yellow-400" />
                <h1 className="text-2xl font-bold text-foreground">Previsão de Demanda</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Picos de preço previstos com base em sazonalidade, feriados regionais e variações
                cruzadas
              </p>
            </div>
            <button
              onClick={load}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 text-sm text-muted-foreground transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>
          </div>

          {/* KPI Strip */}
          {loadError && (
            <div
              role="alert"
              className="flex items-center gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm"
            >
              <AlertTriangle size={16} />
              Erro ao carregar dados: {loadError}
            </div>
          )}

          <div className="flex items-start gap-3 p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span>
              Estas previsões, feriados e correlações são estimativas calculadas pelo sistema a
              partir do histórico de preços. Não são preços coletados em varredura. Quando não há
              dados no banco, nada é exibido.
            </span>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 bg-muted/40 rounded-lg p-1 w-fit">
            {(['forecasts', 'holidays', 'correlations'] as const).map((tab) => (
              <button
                aria-pressed={activeTab === tab}
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === tab ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {tab === 'forecasts'
                  ? 'Previsões'
                  : tab === 'holidays'
                    ? 'Feriados'
                    : 'Correlações'}
              </button>
            ))}
          </div>

          {/* ── FORECASTS TAB ── */}
          {activeTab === 'forecasts' && (
            <div className="space-y-4">
              {/* Filters + Chart row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Filters */}
                <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <AlertTriangle size={14} />
                    Filtros
                  </h3>
                  <div>
                    <label
                      htmlFor="previsao-demanda-nivel-de-risco"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Nível de Risco
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'low', 'medium', 'high', 'critical'] as RiskLevel[]).map((r) => (
                        <button
                          aria-pressed={riskFilter === r}
                          id="previsao-demanda-nivel-de-risco"
                          key={r}
                          onClick={() => setRiskFilter(r)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${riskFilter === r ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                        >
                          {r === 'all' ? 'Todos' : RISK_CONFIG[r].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="previsao-demanda-estado"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Estado
                    </label>
                    <select
                      id="previsao-demanda-estado"
                      value={stateFilter}
                      onChange={(e) => setStateFilter(e.target.value)}
                      className="w-full bg-muted border border-border rounded-lg px-3 py-1.5 text-sm text-foreground"
                    >
                      {STATES.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {filtered.length} previsões encontradas
                  </p>
                </div>

                {/* Risk distribution chart */}
                <div className="lg:col-span-2 bg-card border border-border rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Distribuição de Risco
                  </h3>
                  <ResponsiveContainer width="100%" height={140}>
                    <BarChart accessibilityLayer data={riskDist} barSize={40}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#888' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#888' }} />
                      <Tooltip
                        contentStyle={{
                          background: '#1a1a2e',
                          border: '1px solid #333',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {riskDist.map((entry, i) => (
                          <Cell key={i} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Forecast cards */}
              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  <RefreshCw size={20} className="animate-spin mr-2" />
                  Carregando previsões…
                </div>
              ) : filtered.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  {forecasts.length === 0
                    ? 'Nenhuma previsão calculada: não há rotina de previsão de demanda em execução (veja o aviso acima).'
                    : 'Nenhuma previsão encontrada para os filtros selecionados.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {filtered.map((f) => {
                    const risk = RISK_CONFIG[f.peak_risk] ?? RISK_CONFIG.low;
                    const isExpanded = expandedId === f.id;
                    const pct = f.pct_change_expected ?? 0;
                    return (
                      <div
                        key={f.id}
                        className={`bg-card border rounded-xl overflow-hidden transition-all ${risk.border}`}
                      >
                        <button
                          className="w-full text-left p-4"
                          onClick={() => setExpandedId(isExpanded ? null : f.id)}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className={`mt-0.5 p-1.5 rounded-lg ${risk.bg}`}>
                                {risk.icon}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground text-sm truncate">
                                  {f.product_name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {f.product_category} · {fmtDate(f.forecast_date)}
                                </p>
                                <div className="flex flex-wrap gap-1.5 mt-1.5">
                                  {f.drivers.map((d, i) => (
                                    <span
                                      key={i}
                                      className="px-2 py-0.5 rounded-full bg-muted text-xs text-muted-foreground"
                                    >
                                      {d}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-4 shrink-0">
                              <div className="text-right">
                                <p className="text-xs text-muted-foreground">Previsto</p>
                                <p className="font-bold text-foreground">
                                  {fmtCurrency(f.predicted_price)}
                                </p>
                                <p
                                  className={`text-xs font-medium ${pct > 0 ? 'text-red-400' : 'text-emerald-400'}`}
                                >
                                  {fmtPct(pct)}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-xs text-muted-foreground">Confiança</p>
                                <p className="font-semibold text-foreground">
                                  {(f.confidence * 100).toFixed(0)}%
                                </p>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${risk.bg} ${risk.color}`}
                              >
                                {risk.label}
                              </span>
                              {isExpanded ? (
                                <ChevronUp size={16} className="text-muted-foreground" />
                              ) : (
                                <ChevronDown size={16} className="text-muted-foreground" />
                              )}
                            </div>
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="border-t border-border p-4 bg-muted/20">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                  Detalhes da Previsão
                                </h4>
                                <div className="grid grid-cols-2 gap-2 text-sm">
                                  <div>
                                    <p className="text-xs text-muted-foreground">Preço Base</p>
                                    <p className="font-medium text-foreground">
                                      {f.base_price ? fmtCurrency(f.base_price) : '—'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-muted-foreground">Previsto</p>
                                    <p className="font-medium text-foreground">
                                      {fmtCurrency(f.predicted_price)}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-muted-foreground">Limite Inf.</p>
                                    <p className="font-medium text-foreground">
                                      {f.lower_bound ? fmtCurrency(f.lower_bound) : '—'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-muted-foreground">Limite Sup.</p>
                                    <p className="font-medium text-foreground">
                                      {f.upper_bound ? fmtCurrency(f.upper_bound) : '—'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-muted-foreground">Estado</p>
                                    <p className="font-medium text-foreground">
                                      {f.state_code ?? 'Nacional'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-muted-foreground">Rede</p>
                                    <p className="font-medium text-foreground">
                                      {f.chain_name ?? 'Todas'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div>
                                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                                  Intervalo de Confiança
                                </h4>
                                <ResponsiveContainer width="100%" height={100}>
                                  <BarChart
                                    accessibilityLayer
                                    data={timelineData}
                                    layout="vertical"
                                    barSize={14}
                                  >
                                    <XAxis
                                      type="number"
                                      tick={{ fontSize: 10, fill: '#888' }}
                                      tickFormatter={(v) => `R$${v.toFixed(0)}`}
                                    />
                                    <YAxis
                                      type="category"
                                      dataKey="label"
                                      tick={{ fontSize: 10, fill: '#888' }}
                                      width={80}
                                    />
                                    <Tooltip
                                      formatter={(v: number) => fmtCurrency(v)}
                                      contentStyle={{
                                        background: '#1a1a2e',
                                        border: '1px solid #333',
                                        borderRadius: 8,
                                        fontSize: 11,
                                      }}
                                    />
                                    <Bar dataKey="price" radius={[0, 4, 4, 0]}>
                                      {timelineData.map((entry, i) => (
                                        <Cell
                                          key={i}
                                          fill={
                                            entry.type === 'forecast'
                                              ? '#f59e0b'
                                              : entry.type === 'actual'
                                                ? '#60a5fa'
                                                : '#6b7280'
                                          }
                                        />
                                      ))}
                                    </Bar>
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── HOLIDAYS TAB ── */}
          {activeTab === 'holidays' && (
            <div className="space-y-4">
              {!loading && holidays.length === 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  Nenhum feriado futuro cadastrado.
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {holidays.map((h) => {
                  const impact = IMPACT_CONFIG[h.impact_level] ?? IMPACT_CONFIG.medium;
                  const daysAway = Math.ceil(
                    (new Date(h.holiday_date).getTime() - Date.now()) / 86400000
                  );
                  return (
                    <div
                      key={h.id}
                      className="bg-card border border-border rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Calendar size={16} className="text-purple-400 shrink-0" />
                          <p className="font-semibold text-foreground text-sm">{h.name}</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${impact.bg} ${impact.color}`}
                        >
                          {h.impact_level === 'high'
                            ? 'Alto Impacto'
                            : h.impact_level === 'medium'
                              ? 'Médio Impacto'
                              : 'Baixo Impacto'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{fmtDate(h.holiday_date)}</span>
                        <span
                          className={`font-medium ${daysAway <= 7 ? 'text-red-400' : daysAway <= 30 ? 'text-yellow-400' : 'text-muted-foreground'}`}
                        >
                          {daysAway <= 0 ? 'Hoje' : `em ${daysAway} dias`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <MapPin size={12} />
                        <span>
                          {h.state_code ? `${h.state_code} — ${h.region ?? ''}` : 'Nacional'}
                        </span>
                        <span className="ml-auto capitalize">{h.holiday_type}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── CORRELATIONS TAB ── */}
          {activeTab === 'correlations' && (
            <div className="space-y-4">
              <div className="bg-card border border-border rounded-xl p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Info size={14} className="text-blue-400" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Correlações de Preço Cruzado
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground mb-4">
                  Quando o preço do produto A sobe, o produto B tende a subir após o lag indicado.
                  Correlação próxima de 1 = forte relação positiva.
                </p>
                <div className="space-y-3">
                  {!loading && correlations.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      Nenhuma correlação calculada ainda.
                    </div>
                  )}
                  {correlations.map((c, i) => {
                    const strength = Math.abs(c.correlation);
                    const color =
                      strength > 0.8
                        ? 'bg-red-500'
                        : strength > 0.6
                          ? 'bg-orange-500'
                          : 'bg-yellow-500';
                    return (
                      <div key={i} className="flex items-center gap-4 p-3 rounded-lg bg-muted/30">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-medium text-foreground truncate">
                              {c.product_a_name ?? c.product_a_id}
                            </span>
                            <TrendingUp size={12} className="text-muted-foreground shrink-0" />
                            <span className="font-medium text-foreground truncate">
                              {c.product_b_name ?? c.product_b_id}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Lag: {c.lag_days} dias
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-foreground">
                            {(c.correlation * 100).toFixed(0)}%
                          </p>
                          <div className="w-20 h-1.5 bg-muted rounded-full mt-1">
                            <div
                              className={`h-full rounded-full ${color}`}
                              style={{ width: `${strength * 100}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </AppLayout>
    </RoleGuard>
  );
}
