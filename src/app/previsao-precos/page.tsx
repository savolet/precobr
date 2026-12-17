'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  AlertCircle,
  Info,
  BarChart3,
  Loader2,
  Search,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Area,
  AreaChart,
} from 'recharts';

import { clickOnKey } from '@/lib/a11y';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { forecastNextWeek, forecastDay, toDaily, MIN_DAYS } from '@/lib/priceForecast';
// ── Types ─────────────────────────────────────────────────────
interface Product {
  id: string;
  name: string;
  category: string | null;
  unit: string | null;
  ean: string | null;
}

interface Chain {
  id: string;
  name: string;
  short_name: string;
  color: string;
}

interface PricePoint {
  date: string;
  price: number;
  chain_id: string;
}

interface ForecastResult {
  chain_id: string;
  chain_name: string;
  chain_color: string;
  last_price: number;
  last_day: string;
  predicted_price: number;
  lower_bound: number;
  upper_bound: number;
  pct_change: number;
  trend: 'up' | 'down' | 'stable';
  r2: number | null;
  data_points: number;
  jump_day: string | null;
  clamped: boolean;
}

interface SkippedChain {
  chain_id: string;
  chain_name: string;
  reason: string;
}

interface ChartPoint {
  label: string;
  price?: number;
  predicted?: number;
  lower?: number;
  upper?: number;
  isForecast?: boolean;
}

interface HistoryRow {
  price: number | string;
  scanned_at: string;
  chain_id: string;
}

const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// ── Formatters ────────────────────────────────────────────────
const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

// ── Custom tooltip ────────────────────────────────────────────
function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { value: number; name: string; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="card p-3 text-xs shadow-lg min-w-[140px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">{p.name}</span>
          <span className="font-semibold tabular-nums" style={{ color: p.color }}>
            {fmt(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
export default function PrevisaoPrecosPage() {
  const supabase = createClient();

  const [products, setProducts] = useState<Product[]>([]);
  const [chains, setChains] = useState<Chain[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [priceHistory, setPriceHistory] = useState<PricePoint[]>([]);
  const [forecasts, setForecasts] = useState<ForecastResult[]>([]);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [selectedChainId, setSelectedChainId] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [skipped, setSkipped] = useState<SkippedChain[]>([]);

  // Redes ativas (uma vez) e total de produtos com preço
  useEffect(() => {
    async function load() {
      setLoadingProducts(true);
      const { data: chsData } = await supabase
        .from('supermarket_chains')
        .select('id, name, short_name, color')
        .eq('enabled', true)
        .order('name');
      setChains(chsData ?? []);
      setLoadingProducts(false);
    }
    load();
  }, [supabase]);

  // Busca no servidor (antes só os 200 primeiros produtos por nome eram pesquisáveis)
  useEffect(() => {
    const q = productSearch.trim();
    if (q.length < 2 || (selectedProduct && selectedProduct.name === productSearch)) {
      setProducts([]);
      return;
    }
    const handle = setTimeout(async () => {
      const safe = q.replace(/[%,()]/g, ' ');
      const { data } = await supabase
        .from('products')
        .select('id, name, category, unit, ean')
        .neq('product_status', 'archived')
        .not('ean', 'is', null)
        .ilike('name', `%${safe}%`)
        .order('name')
        .limit(30);
      setProducts((data ?? []) as Product[]);
    }, 250);
    return () => clearTimeout(handle);
  }, [productSearch, selectedProduct, supabase]);

  const filteredProducts = products;

  const runForecast = useCallback(
    async (product: Product) => {
      setLoading(true);
      setError(null);
      setForecasts([]);
      setSkipped([]);
      setChartData([]);

      try {
        if (!product.ean) {
          setError(
            'Este produto não tem código de barras (EAN); não dá para garantir o mesmo item entre as leituras.'
          );
          setLoading(false);
          return;
        }
        // 12 semanas de leituras do MESMO item (EAN do produto) em chain_price_history; chain_prices só guarda o preço atual
        const since = new Date();
        since.setDate(since.getDate() - 84);
        const rows = await fetchAllRows<HistoryRow>((from, to) =>
          supabase
            .from('chain_price_history')
            .select('price, scanned_at, chain_id')
            .eq('product_id', product.id)
            .eq('ean', product.ean as string)
            .gt('price', 0)
            .gte('scanned_at', since.toISOString())
            .order('scanned_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        );

        if (rows.length === 0) {
          setError('Sem leituras de preço deste item nas últimas 12 semanas.');
          setLoading(false);
          return;
        }

        const byChain: Record<string, HistoryRow[]> = {};
        for (const row of rows) (byChain[row.chain_id] ??= []).push(row);

        const results: ForecastResult[] = [];
        const skippedList: SkippedChain[] = [];
        const history: PricePoint[] = [];
        for (const [chainId, chainRows] of Object.entries(byChain)) {
          const chain = chains.find((c) => c.id === chainId);
          if (!chain) continue;
          const daily = toDaily(
            chainRows.map((x) => ({ scanned_at: x.scanned_at, price: Number(x.price) }))
          );
          for (const d of daily) history.push({ date: d.day, price: d.price, chain_id: chainId });
          const out = forecastNextWeek(daily);
          if (!out.ok) {
            skippedList.push({ chain_id: chainId, chain_name: chain.name, reason: out.reason });
            continue;
          }
          const f = out.forecast;
          results.push({
            chain_id: chainId,
            chain_name: chain.name,
            chain_color: chain.color,
            last_price: f.lastPrice,
            last_day: f.lastDay,
            predicted_price: f.predicted,
            lower_bound: f.lower,
            upper_bound: f.upper,
            pct_change: f.pctChange,
            trend: f.trend,
            r2: f.r2,
            data_points: f.days,
            jump_day: f.jumpDay,
            clamped: f.clampedAtZero,
          });
        }

        results.sort((a, b) => a.predicted_price - b.predicted_price);
        setForecasts(results);
        setSkipped(skippedList);
        setPriceHistory(history);
        if (results.length === 0) {
          setError(
            `Nenhuma rede tem histórico suficiente para prever (mínimo ${MIN_DAYS} dias de preço sem mudança brusca).`
          );
        }

        const targetChainId =
          selectedChainId === 'all' ? (results[0]?.chain_id ?? '') : selectedChainId;
        buildChartData(
          history.map((h) => ({ price: h.price, scan_date: h.date, chain_id: h.chain_id })),
          results,
          targetChainId
        );
      } catch (e) {
        setError('Erro ao buscar dados. Tente novamente.');
        console.error(e);
      }
      setLoading(false);
    },
    [chains, selectedChainId, supabase]
  );

  function buildChartData(
    rawData: { price: number; scan_date: string; chain_id: string }[],
    results: ForecastResult[],
    chainId: string
  ) {
    const chainPoints = rawData
      .filter((r) => r.chain_id === chainId)
      .sort((a, b) => a.scan_date.localeCompare(b.scan_date));

    const forecast = results.find((r) => r.chain_id === chainId);

    const historical: ChartPoint[] = chainPoints.slice(-30).map((p) => ({
      label: dayLabel(p.scan_date),
      price: p.price,
    }));

    if (!forecast) {
      setChartData(historical);
      return;
    }
    const nextLabel = dayLabel(forecastDay(forecast.last_day, 7));
    // o ponto previsto sai do último preço real, para a linha tracejada ligar
    if (historical.length > 0) historical[historical.length - 1].predicted = forecast.last_price;
    setChartData([
      ...historical,
      {
        label: `${nextLabel} ▶`,
        predicted: forecast.predicted_price,
        lower: forecast.lower_bound,
        upper: forecast.upper_bound,
        isForecast: true,
      },
    ]);
  }

  useEffect(() => {
    if (selectedProduct && forecasts.length > 0) {
      const targetChainId = selectedChainId === 'all' ? forecasts[0].chain_id : selectedChainId;
      buildChartData(
        priceHistory.map((p) => ({ price: p.price, scan_date: p.date, chain_id: p.chain_id })),
        forecasts,
        targetChainId
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild the chart only when the chain or forecasts change, not on every price history update
  }, [selectedChainId, forecasts]);

  const displayedForecast =
    selectedChainId === 'all'
      ? forecasts[0]
      : forecasts.find((f) => f.chain_id === selectedChainId);

  return (
    <RoleGuard minRole="viewer">
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <TrendingUp size={22} className="text-primary" />
                <h1 className="page-title">Previsão de Preços</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Tendência de preço do mesmo item (mesmo EAN) em cada rede, projetada 7 dias à frente
                por reta sobre os preços diários.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-lg">
              <Info size={13} />
              <span>Baseado nas últimas 12 semanas</span>
            </div>
          </div>

          {/* Product selector */}
          <div className="card p-4">
            <label
              htmlFor="previsao-selecionar-produto"
              className="text-sm font-semibold text-foreground mb-2 block"
            >
              Selecionar Produto
            </label>
            <div className="relative">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    id="previsao-selecionar-produto"
                    type="text"
                    className="input-base pl-9"
                    placeholder="Buscar produto por nome (mín. 2 letras)..."
                    value={productSearch}
                    onChange={(e) => {
                      setProductSearch(e.target.value);
                      setShowProductDropdown(true);
                    }}
                    onFocus={() => setShowProductDropdown(true)}
                  />
                </div>
                {selectedProduct && (
                  <button
                    onClick={() => runForecast(selectedProduct)}
                    disabled={loading}
                    className="btn-primary flex-shrink-0"
                  >
                    {loading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <RefreshCw size={15} />
                    )}
                    {loading ? 'Calculando...' : 'Calcular Previsão'}
                  </button>
                )}
              </div>

              {showProductDropdown && (loadingProducts || filteredProducts.length > 0) && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-xl shadow-lg z-20 max-h-56 overflow-y-auto scrollbar-thin">
                  {loadingProducts ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      Carregando...
                    </div>
                  ) : (
                    filteredProducts.slice(0, 30).map((p) => (
                      <button
                        key={p.id}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted transition-colors duration-100 text-sm"
                        onClick={() => {
                          setSelectedProduct(p);
                          setProductSearch(p.name);
                          setShowProductDropdown(false);
                          runForecast(p);
                        }}
                      >
                        <span className="font-medium text-foreground">{p.name}</span>
                        {p.category && (
                          <span className="ml-2 text-xs text-muted-foreground">{p.category}</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {selectedProduct && (
              <div className="flex items-center gap-2 mt-3">
                <span className="text-xs text-muted-foreground">Produto selecionado:</span>
                <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                  {selectedProduct.name}
                </span>
                {selectedProduct.unit && (
                  <span className="text-xs text-muted-foreground">({selectedProduct.unit})</span>
                )}
              </div>
            )}
          </div>

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 bg-warning/10 border border-warning/20 rounded-xl text-sm text-warning"
            >
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="card p-8 flex flex-col items-center gap-3 text-muted-foreground">
              <Loader2 size={28} className="animate-spin text-primary" />
              <span className="text-sm">Calculando previsões com base no histórico...</span>
            </div>
          )}

          {/* Results */}
          {!loading && forecasts.length > 0 && (
            <>
              {/* Chain selector */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  aria-pressed={selectedChainId === 'all'}
                  onClick={() => setSelectedChainId('all')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                    selectedChainId === 'all'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Mais barata
                </button>
                {forecasts.map((f) => (
                  <button
                    aria-pressed={selectedChainId === f.chain_id}
                    key={f.chain_id}
                    onClick={() => setSelectedChainId(f.chain_id)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                      selectedChainId === f.chain_id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {f.chain_name}
                  </button>
                ))}
              </div>

              {/* Chart */}
              {chartData.length > 0 && (
                <div className="card p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="section-header">Histórico + Previsão</h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {displayedForecast?.chain_name} · Linha tracejada = previsão próxima semana
                      </p>
                    </div>
                    {displayedForecast && (
                      <div
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold ${
                          displayedForecast.trend === 'up'
                            ? 'bg-danger/10 text-danger'
                            : displayedForecast.trend === 'down'
                              ? 'bg-success/10 text-success'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {displayedForecast.trend === 'up' ? (
                          <TrendingUp size={15} />
                        ) : displayedForecast.trend === 'down' ? (
                          <TrendingDown size={15} />
                        ) : (
                          <Minus size={15} />
                        )}
                        {fmtPct(displayedForecast.pct_change)}
                      </div>
                    )}
                  </div>
                  <ResponsiveContainer width="100%" height={260}>
                    <AreaChart
                      accessibilityLayer
                      data={chartData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.15} />
                          <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorForecast" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="var(--accent)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        tickFormatter={(v) => `R$${v.toFixed(2)}`}
                        width={70}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <ReferenceLine
                        x={chartData[chartData.length - 1]?.label}
                        stroke="var(--accent)"
                        strokeDasharray="4 4"
                        label={{
                          value: 'Previsão',
                          position: 'top',
                          fontSize: 10,
                          fill: 'var(--accent)',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="price"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        fill="url(#colorPrice)"
                        name="Preço real"
                        connectNulls
                        dot={{ r: 3, fill: 'var(--primary)' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="predicted"
                        stroke="var(--accent)"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        fill="url(#colorForecast)"
                        name="Previsão"
                        connectNulls
                        dot={{ r: 4, fill: 'var(--accent)' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Forecast cards */}
              <div>
                <h2 className="section-header mb-3 flex items-center gap-2">
                  <BarChart3 size={18} className="text-primary" />
                  Previsões por Rede
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {forecasts.map((f, idx) => (
                    <div
                      role="button"
                      tabIndex={0}
                      onKeyDown={clickOnKey}
                      key={f.chain_id}
                      className={`card p-4 cursor-pointer transition-all duration-150 hover:shadow-md ${
                        (selectedChainId === 'all' && idx === 0) || selectedChainId === f.chain_id
                          ? 'ring-2 ring-primary/40'
                          : ''
                      }`}
                      onClick={() => setSelectedChainId(f.chain_id)}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: f.chain_color || 'var(--primary)' }}
                          />
                          <span className="text-sm font-semibold text-foreground truncate">
                            {f.chain_name}
                          </span>
                        </div>
                        {idx === 0 && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-success/10 text-success font-semibold">
                            Mais barata
                          </span>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">Último preço</span>
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {fmt(f.last_price)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">Previsão em 7 dias</span>
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              f.trend === 'up'
                                ? 'text-danger'
                                : f.trend === 'down'
                                  ? 'text-success'
                                  : 'text-foreground'
                            }`}
                          >
                            {fmt(f.predicted_price)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">Variação esperada</span>
                          <span
                            className={`text-xs font-semibold flex items-center gap-1 ${
                              f.trend === 'up'
                                ? 'text-danger'
                                : f.trend === 'down'
                                  ? 'text-success'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {f.trend === 'up' ? (
                              <TrendingUp size={12} />
                            ) : f.trend === 'down' ? (
                              <TrendingDown size={12} />
                            ) : (
                              <Minus size={12} />
                            )}
                            {fmtPct(f.pct_change)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">
                            Intervalo de previsão (95%)
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {fmt(f.lower_bound)} – {fmt(f.upper_bound)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {f.data_points} dias de preço
                          {f.jump_day ? ` (desde ${dayLabel(f.jump_day)})` : ''}
                          {f.clamped ? ' · previsão limitada a R$ 0,01' : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">Ajuste (R²)</span>
                          <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${(f.r2 ?? 0) * 100}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-foreground">
                            {f.r2 === null ? '—' : `${Math.round(f.r2 * 100)}%`}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {skipped.length > 0 && (
                <div className="card p-4 text-sm">
                  <h3 className="font-semibold text-foreground mb-2">Redes sem previsão</h3>
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {skipped.map((k) => (
                      <li key={k.chain_id}>
                        <span className="font-medium text-foreground">{k.chain_name}:</span>{' '}
                        {k.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {forecasts.some((f) => f.jump_day) && (
                <p className="text-xs text-muted-foreground">
                  Redes com mudança brusca de preço usam só os dias depois dela (indicado no
                  cartão).
                </p>
              )}

              {/* Methodology note */}
              <div className="flex items-start gap-3 p-4 bg-info/5 border border-info/20 rounded-xl text-xs text-muted-foreground">
                <Info size={14} className="flex-shrink-0 mt-0.5 text-info" />
                <div>
                  <strong className="text-foreground">Metodologia:</strong> reta de mínimos
                  quadrados sobre o último preço de cada dia do MESMO item (mesmo EAN) em cada rede,
                  nas últimas 12 semanas. Só entram os dias depois da última mudança brusca de preço
                  (20% ou mais entre dias seguidos), pois uma reta sobre um degrau de promoção gera
                  previsão absurda. Mínimo de {MIN_DAYS} dias de preço por rede; sem isso a rede
                  aparece abaixo como &ldquo;sem previsão&rdquo;. O intervalo é de predição de 95%
                  (t de Student) e o R² mostra o quanto a reta explica a série (— = preço
                  constante). É uma extrapolação de tendência, não uma previsão de mercado.
                </div>
              </div>
            </>
          )}

          {/* Empty state */}
          {!loading && !error && forecasts.length === 0 && !selectedProduct && (
            <div className="card p-12 flex flex-col items-center gap-3 text-center">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                <TrendingUp size={28} className="text-primary" />
              </div>
              <h3 className="text-base font-semibold text-foreground">Selecione um produto</h3>
              <p className="text-sm text-muted-foreground max-w-xs">
                Busque um produto acima para ver a previsão de preços da próxima semana por rede
                varejista.
              </p>
            </div>
          )}
        </div>
      </AppLayout>
    </RoleGuard>
  );
}
