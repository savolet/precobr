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
// ── Types ─────────────────────────────────────────────────────
interface Product {
  id: string;
  name: string;
  category: string | null;
  unit: string | null;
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
  chain_name: string;
}

interface ForecastResult {
  chain_id: string;
  chain_name: string;
  chain_color: string;
  last_price: number;
  predicted_price: number;
  lower_bound: number;
  upper_bound: number;
  pct_change: number;
  trend: 'up' | 'down' | 'stable';
  confidence: number;
  data_points: number;
}

interface ChartPoint {
  label: string;
  price?: number;
  predicted?: number;
  lower?: number;
  upper?: number;
  isForecast?: boolean;
}

// ── Linear regression helper ──────────────────────────────────
function linearRegression(values: number[]): { slope: number; intercept: number; r2: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0, r2: 0 };
  const xs = values.map((_, i) => i);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  const ssXX = xs.reduce((a, x) => a + (x - meanX) ** 2, 0);
  const ssXY = xs.reduce((a, x, i) => a + (x - meanX) * (values[i] - meanY), 0);
  const slope = ssXX === 0 ? 0 : ssXY / ssXX;
  const intercept = meanY - slope * meanX;
  const ssRes = values.reduce((a, y, i) => a + (y - (slope * i + intercept)) ** 2, 0);
  const ssTot = values.reduce((a, y) => a + (y - meanY) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
  return { slope, intercept, r2 };
}

function computeForecast(points: PricePoint[], chain: Chain): ForecastResult | null {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 3) return null;
  const prices = sorted.map((p) => p.price);
  const { slope, intercept, r2 } = linearRegression(prices);
  const n = prices.length;
  const predicted = Math.max(0.01, slope * n + intercept);
  const lastPrice = prices[prices.length - 1];
  const pctChange = ((predicted - lastPrice) / lastPrice) * 100;
  const stdDev = Math.sqrt(
    prices.reduce((a, p, i) => a + (p - (slope * i + intercept)) ** 2, 0) / n
  );
  const margin = stdDev * 1.5;
  const trend: 'up' | 'down' | 'stable' =
    Math.abs(pctChange) < 0.5 ? 'stable' : pctChange > 0 ? 'up' : 'down';
  return {
    chain_id: chain.id,
    chain_name: chain.name,
    chain_color: chain.color,
    last_price: lastPrice,
    predicted_price: predicted,
    lower_bound: Math.max(0.01, predicted - margin),
    upper_bound: predicted + margin,
    pct_change: pctChange,
    trend,
    confidence: Math.min(0.99, Math.max(0.5, r2)),
    data_points: n,
  };
}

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

  // Load products and chains on mount
  useEffect(() => {
    async function load() {
      setLoadingProducts(true);
      let prodsData: Product[] | null = null;
      let chsData: Chain[] | null = null;
      const [prodsResult, chsResult] = await Promise.all([
        supabase.from('products').select('id, name, category, unit').order('name').limit(200),
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name, color')
          .eq('enabled', true)
          .order('name'),
      ]);
      prodsData = prodsResult.data;
      chsData = chsResult.data;
      setProducts(prodsData ?? []);
      setChains(chsData ?? []);
      setLoadingProducts(false);
    }
    load();
  }, [supabase]);

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(productSearch.toLowerCase())
  );

  const runForecast = useCallback(
    async (product: Product) => {
      setLoading(true);
      setError(null);
      setForecasts([]);
      setChartData([]);

      try {
        // Fetch last 12 weeks of price data for this product
        const twelveWeeksAgo = new Date();
        twelveWeeksAgo.setDate(twelveWeeksAgo.getDate() - 84);
        const dateStr = twelveWeeksAgo.toISOString().split('T')[0];

        const { data, error: fetchErr } = await supabase
          .from('chain_prices')
          .select('price, scanned_at, chain_id, supermarket_chains(id, name, short_name, color)')
          .eq('product_id', product.id)
          .gte('scanned_at', dateStr)
          .order('scanned_at', { ascending: true });

        if (fetchErr) throw fetchErr;

        if (!data || data.length === 0) {
          setError(
            'Sem dados históricos suficientes para este produto. São necessários pelo menos 3 registros de preço.'
          );
          setLoading(false);
          return;
        }

        // Group by chain
        const byChain: Record<string, PricePoint[]> = {};
        for (const row of data) {
          const chain = Array.isArray(row.supermarket_chains)
            ? row.supermarket_chains[0]
            : row.supermarket_chains;
          if (!chain) continue;
          if (!byChain[row.chain_id]) byChain[row.chain_id] = [];
          byChain[row.chain_id].push({
            date: row.scanned_at ? row.scanned_at.split('T')[0] : '',
            price: Number(row.price),
            chain_id: row.chain_id,
            chain_name: chain.name,
          });
        }

        const results: ForecastResult[] = [];
        for (const [chainId, points] of Object.entries(byChain)) {
          const chain = chains.find((c) => c.id === chainId);
          if (!chain) continue;
          const fc = computeForecast(points, chain);
          if (fc) results.push(fc);
        }

        results.sort((a, b) => a.predicted_price - b.predicted_price);
        setForecasts(results);
        setPriceHistory(
          data.map((r) => {
            const chain = Array.isArray(r.supermarket_chains)
              ? r.supermarket_chains[0]
              : r.supermarket_chains;
            return {
              date: r.scanned_at ? r.scanned_at.split('T')[0] : '',
              price: Number(r.price),
              chain_id: r.chain_id,
              chain_name: chain?.name ?? '',
            };
          })
        );

        // Build chart data for selected chain (or first chain)
        const targetChainId =
          selectedChainId === 'all' ? (results[0]?.chain_id ?? '') : selectedChainId;
        // buildChartData reads `scan_date`; the query returns `scanned_at` (passing raw rows made scan_date undefined).
        buildChartData(
          data.map((r) => ({
            price: Number(r.price),
            scan_date: r.scanned_at ? String(r.scanned_at).split('T')[0] : '',
            chain_id: r.chain_id,
          })),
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

    const historical: ChartPoint[] = chainPoints.slice(-8).map((p) => ({
      label: new Date(p.scan_date + 'T00:00:00').toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
      }),
      price: p.price,
    }));

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const nextLabel = nextWeek.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

    const forecastPoint: ChartPoint = forecast
      ? {
          label: `${nextLabel} ▶`,
          predicted: forecast.predicted_price,
          lower: forecast.lower_bound,
          upper: forecast.upper_bound,
          isForecast: true,
        }
      : { label: `${nextLabel} ▶`, isForecast: true };

    setChartData([...historical, forecastPoint]);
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
                Previsão para a próxima semana usando regressão linear sobre histórico de preços.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-lg">
              <Info size={13} />
              <span>Baseado nos últimos 12 semanas</span>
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
                    placeholder="Buscar produto por nome..."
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

              {showProductDropdown && filteredProducts.length > 0 && (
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
                          <span className="text-xs text-muted-foreground">
                            Previsão próx. semana
                          </span>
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
                          <span className="text-xs text-muted-foreground">Intervalo (95%)</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {fmt(f.lower_bound)} – {fmt(f.upper_bound)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {f.data_points} registros
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">Confiança</span>
                          <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${f.confidence * 100}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-foreground">
                            {Math.round(f.confidence * 100)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Methodology note */}
              <div className="flex items-start gap-3 p-4 bg-info/5 border border-info/20 rounded-xl text-xs text-muted-foreground">
                <Info size={14} className="flex-shrink-0 mt-0.5 text-info" />
                <div>
                  <strong className="text-foreground">Metodologia:</strong> Regressão linear simples
                  sobre os últimos 12 semanas de preços coletados. O intervalo de confiança é
                  calculado com base no desvio padrão dos resíduos (±1,5σ). Previsões com menos de 5
                  pontos de dados têm menor confiabilidade.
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
