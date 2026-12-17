'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { csvCell } from '@/lib/csv';
import AppLayout from '@/components/AppLayout';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Building2,
  Package,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  Filter,
  ChevronDown,
  ChevronUp,
  Star,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Download,
  Eye,
  ArrowUpDown,
  Loader2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
} from 'recharts';

// ── Types ─────────────────────────────────────────────────────
interface ChainPrice {
  chainId: string;
  chain: string;
  price: number;
  lastUpdated: string;
  isLowest: boolean;
  isHighest: boolean;
  delta7d: number | null;
}

interface SupplierProduct {
  id: string;
  name: string;
  ean: string;
  brand: string;
  category: string;
  inPortfolio: boolean;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  spread: number;
  trend: 'up' | 'down' | 'stable' | null;
  change7d: number | null;
  coverageCount: number;
  totalChains: number;
}

interface PanelRow {
  product_id: string;
  product_name: string;
  brand: string | null;
  category: string | null;
  ean: string | null;
  in_portfolio: boolean;
  avg_price: number | string | null;
  min_price: number | string | null;
  max_price: number | string | null;
  chain_count: number;
  total_chains: number;
  change_7d_pct: number | string | null;
  chains_compared: number;
  last_scanned_at: string | null;
}

interface ChainPriceRow {
  chain_id: string;
  chain_name: string;
  price: number | string;
  scanned_at: string | null;
  price_7d_ago: number | string | null;
}

interface TrendRow {
  week_start: string;
  chain_id: string;
  chain_name: string;
  avg_price: number | string;
}

const LINE_COLORS = [
  '#ef4444',
  '#3b82f6',
  '#f59e0b',
  '#10b981',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#6366f1',
  '#84cc16',
];

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : 0;
};

const fmtShortDate = (iso: string | null): string => {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  });
};

const mapPanelRow = (r: PanelRow): SupplierProduct => {
  const avg = num(r.avg_price);
  // variação 7d vem do servidor: mesmo item na mesma rede (chain_price_history); sem comparação => null
  const change7d = r.change_7d_pct === null ? null : num(r.change_7d_pct);
  let trend: SupplierProduct['trend'] = null;
  if (change7d !== null) {
    trend = change7d > 1 ? 'up' : change7d < -1 ? 'down' : 'stable';
  }
  return {
    id: r.product_id,
    name: r.product_name,
    ean: r.ean ?? '—',
    brand: r.brand ?? '—',
    category: r.category ?? 'Sem categoria',
    inPortfolio: r.in_portfolio,
    avgPrice: avg,
    minPrice: num(r.min_price),
    maxPrice: num(r.max_price),
    spread: num(r.max_price) - num(r.min_price),
    trend,
    change7d,
    coverageCount: r.chain_count,
    totalChains: Math.max(r.total_chains, r.chain_count, 1),
  };
};

// ── Sub-components ─────────────────────────────────────────────
function TrendIcon({ trend }: { trend: 'up' | 'down' | 'stable' | null }) {
  if (trend === 'up') return <TrendingUp size={14} className="text-danger" />;
  if (trend === 'down') return <TrendingDown size={14} className="text-success" />;
  return <Minus size={14} className="text-muted-foreground" />;
}

function CoverageBar({ count, total }: { count: number; total: number }) {
  const pct = Math.round((count / total) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground whitespace-nowrap">
        {count}/{total}
      </span>
    </div>
  );
}

function ChainPricesDetail({ productId }: { productId: string }) {
  const [rows, setRows] = useState<ChainPrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc('get_supplier_product_chain_prices', {
        p_product_id: productId,
      });
      if (cancelled) return;
      if (rpcErr) {
        setError(rpcErr.message);
        setRows([]);
        setLoading(false);
        return;
      }
      const list = (data ?? []) as ChainPriceRow[];
      const prices = list.map((r) => num(r.price));
      const min = prices.length ? Math.min(...prices) : 0;
      const max = prices.length ? Math.max(...prices) : 0;
      setRows(
        list.map((r) => ({
          chainId: r.chain_id,
          chain: r.chain_name,
          price: num(r.price),
          lastUpdated: fmtShortDate(r.scanned_at),
          isLowest: num(r.price) === min && list.length > 1,
          isHighest: num(r.price) === max && list.length > 1,
          delta7d: r.price_7d_ago === null ? null : num(r.price) - num(r.price_7d_ago),
        }))
      );
      setLoading(false);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="flex items-center gap-2 text-sm text-muted-foreground py-4"
      >
        <Loader2 size={14} className="animate-spin" />
        Carregando preços por rede…
      </div>
    );
  }
  if (error) {
    return <p className="text-xs text-danger py-2">{error}</p>;
  }
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-2">Sem preços por rede para este produto.</p>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Chain price table */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Preço por Rede
        </p>
        <div className="space-y-1.5">
          {rows.map((cp) => (
            <div
              key={cp.chainId}
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                cp.isLowest
                  ? 'bg-success/10 border border-success/20'
                  : cp.isHighest
                    ? 'bg-danger/10 border border-danger/20'
                    : 'bg-background border border-border'
              }`}
            >
              <div className="flex items-center gap-2">
                {cp.isLowest && <Star size={12} className="text-success fill-success" />}
                {cp.isHighest && <AlertCircle size={12} className="text-danger" />}
                <span className="font-medium text-foreground">{cp.chain}</span>
              </div>
              <div className="flex items-center gap-3">
                {cp.delta7d !== null && (
                  <span
                    className={`text-xs ${
                      cp.delta7d > 0
                        ? 'text-danger'
                        : cp.delta7d < 0
                          ? 'text-success'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {cp.delta7d > 0 ? '+' : ''}
                    {cp.delta7d.toFixed(2)} 7d
                  </span>
                )}
                <span className="font-semibold text-foreground">{fmt(cp.price)}</span>
                <span className="text-xs text-muted-foreground">{cp.lastUpdated}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bar chart */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Comparativo Visual
        </p>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart
            accessibilityLayer
            data={rows}
            margin={{ top: 4, right: 8, left: 0, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis
              dataKey="chain"
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              angle={-30}
              textAnchor="end"
              height={40}
            />
            <YAxis
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              tickFormatter={(v) => `R$${v}`}
            />
            <Tooltip
              formatter={(v: number) => [fmt(v), 'Preço']}
              contentStyle={{
                background: 'var(--card)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Bar dataKey="price" fill="var(--primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ProductRow({
  product,
  isExpanded,
  onToggle,
}: {
  product: SupplierProduct;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const spreadPct =
    product.minPrice > 0 ? ((product.spread / product.minPrice) * 100).toFixed(1) : '0.0';

  return (
    <>
      <tr
        className="border-b border-border hover:bg-muted/30 cursor-pointer transition-colors"
        onClick={onToggle}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            {isExpanded ? (
              <ChevronUp size={14} className="text-muted-foreground" />
            ) : (
              <ChevronDown size={14} className="text-muted-foreground" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">
                {product.name}
                {product.inPortfolio && (
                  <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                    Meu portfólio
                  </span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {product.brand} · EAN {product.ean}
              </p>
            </div>
          </div>
        </td>
        <td className="px-4 py-3">
          <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
            {product.category}
          </span>
        </td>
        <td className="px-4 py-3 text-sm font-medium text-foreground">{fmt(product.avgPrice)}</td>
        <td className="px-4 py-3">
          <div className="text-xs space-y-0.5">
            <div className="text-success font-medium">{fmt(product.minPrice)}</div>
            <div className="text-danger font-medium">{fmt(product.maxPrice)}</div>
          </div>
        </td>
        <td className="px-4 py-3">
          <span className="text-sm font-medium text-warning">{spreadPct}%</span>
        </td>
        <td className="px-4 py-3">
          <CoverageBar count={product.coverageCount} total={product.totalChains} />
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-1">
            <TrendIcon trend={product.trend} />
            <span
              className={`text-xs ${
                product.trend === 'up'
                  ? 'text-danger'
                  : product.trend === 'down'
                    ? 'text-success'
                    : 'text-muted-foreground'
              }`}
            >
              {product.trend === null
                ? 'Sem comparação'
                : product.trend === 'up'
                  ? 'Subindo'
                  : product.trend === 'down'
                    ? 'Caindo'
                    : 'Estável'}
              {product.change7d !== null &&
                ` (${product.change7d > 0 ? '+' : ''}${product.change7d.toFixed(1)}%)`}
            </span>
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-muted/20">
          <td colSpan={7} className="px-4 py-4">
            <ChainPricesDetail productId={product.id} />
          </td>
        </tr>
      )}
    </>
  );
}

// ── Main Page ──────────────────────────────────────────────────
export default function PainelFornecedoresPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [portfolioOnly, setPortfolioOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todos');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [lastRefresh, setLastRefresh] = useState('');
  const [trendData, setTrendData] = useState<Record<string, string | number>[]>([]);
  const [trendChains, setTrendChains] = useState<string[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    // o PostgREST corta cada resposta em 1000 linhas: pagina até acabar (antes a tela mostrava só os 1000 primeiros por nome)
    const PAGE = 1000;
    const rows: PanelRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error: rpcErr } = await supabase
        .rpc('get_supplier_panel_products', { p_only_portfolio: portfolioOnly })
        .range(from, from + PAGE - 1);
      if (rpcErr) {
        setError(rpcErr.message);
        setProducts([]);
        setLoading(false);
        return;
      }
      const page = (data ?? []) as PanelRow[];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    const mapped = rows.map(mapPanelRow);
    setProducts(mapped);
    setSelectedProductId((prev) =>
      prev && mapped.some((p) => p.id === prev) ? prev : (mapped[0]?.id ?? '')
    );
    setLastRefresh(new Date().toLocaleString('pt-BR'));
    setLoading(false);
  }, [portfolioOnly]);

  useEffect(() => {
    if (user?.id) loadProducts();
    else setLoading(false);
  }, [user?.id, loadProducts]);

  useEffect(() => {
    if (!selectedProductId) {
      setTrendData([]);
      setTrendChains([]);
      return;
    }
    let cancelled = false;
    const run = async () => {
      setTrendLoading(true);
      setTrendError(null);
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc('get_supplier_product_trend', {
        p_product_id: selectedProductId,
        p_weeks: 6,
      });
      if (cancelled) return;
      if (rpcErr) {
        setTrendError(rpcErr.message);
        setTrendData([]);
        setTrendChains([]);
        setTrendLoading(false);
        return;
      }
      const rows = (data ?? []) as TrendRow[];
      const chains = Array.from(new Set(rows.map((r) => r.chain_name)));
      const byWeek = new Map<string, Record<string, string | number>>();
      rows.forEach((r) => {
        const label = new Date(`${r.week_start}T12:00:00`).toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
        });
        const cur = byWeek.get(r.week_start) ?? { week: label };
        cur[r.chain_name] = num(r.avg_price);
        byWeek.set(r.week_start, cur);
      });
      setTrendChains(chains);
      setTrendData(
        Array.from(byWeek.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, v]) => v)
      );
      setTrendLoading(false);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [selectedProductId]);

  const categories = useMemo(
    () => ['Todos', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        const q = search.toLowerCase();
        const matchSearch =
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.ean.includes(search);
        const matchCat = categoryFilter === 'Todos' || p.category === categoryFilter;
        return matchSearch && matchCat;
      }),
    [products, search, categoryFilter]
  );

  const selectedProduct = products.find((p) => p.id === selectedProductId);

  const kpis = useMemo(() => {
    const n = products.length;
    if (n === 0) return { totalProducts: 0, avgSpread: null, risingCount: 0, avgCoverage: 0 };
    // spread só existe com >= 2 redes: produto com 1 rede não entra na média (antes entrava como 0%)
    const multi = products.filter((p) => p.coverageCount >= 2 && p.minPrice > 0);
    // mediana: a média é puxada por poucos produtos com preço muito diferente entre redes
    const spreads = multi.map((p) => p.spread / p.minPrice).sort((a, b) => a - b);
    const mid = Math.floor(spreads.length / 2);
    const medianSpread =
      spreads.length === 0
        ? 0
        : spreads.length % 2
          ? spreads[mid]
          : (spreads[mid - 1] + spreads[mid]) / 2;
    return {
      totalProducts: n,
      avgSpread: multi.length > 0 ? (medianSpread * 100).toFixed(1) : null,
      risingCount: products.filter((p) => p.trend === 'up').length,
      avgCoverage: Math.round(
        (products.reduce((s, p) => s + p.coverageCount / p.totalChains, 0) / n) * 100
      ),
    };
  }, [products]);

  const handleExport = () => {
    const header = [
      'Produto',
      'Marca',
      'EAN',
      'Categoria',
      'Preço Médio',
      'Mínimo',
      'Máximo',
      'Cobertura',
    ];
    const lines = filtered.map((p) =>
      [
        p.name,
        p.brand,
        p.ean,
        p.category,
        p.avgPrice.toFixed(2),
        p.minPrice.toFixed(2),
        p.maxPrice.toFixed(2),
        `${p.coverageCount}/${p.totalChains}`,
      ]
        .map((c) => `${csvCell(String(c).replace(/"/g, '""'))}`)
        .join(',')
    );
    const blob = new Blob([`\uFEFF${[header.join(','), ...lines].join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'painel-fornecedores.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppLayout>
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Building2 size={22} className="text-primary" />
              <h1 className="page-title">Painel para Fornecedores</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Acompanhe como seus produtos estão precificados em cada rede varejista
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={portfolioOnly}
                onChange={(e) => setPortfolioOnly(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              Somente meu portfólio
            </label>
            <span className="text-xs text-muted-foreground">Atualizado: {lastRefresh || '—'}</span>
            <button
              onClick={loadProducts}
              disabled={loading}
              className="btn-ghost p-2 rounded-lg disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="btn-secondary flex items-center gap-2 text-sm px-3 py-2 rounded-lg disabled:opacity-50"
            >
              <Download size={15} />
              Exportar
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-xs"
          >
            <AlertCircle size={14} />
            {error}
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            {
              label: 'Produtos Monitorados',
              value: kpis.totalProducts,
              icon: <Package size={18} className="text-primary" />,
              sub: portfolioOnly ? 'no seu portfólio' : 'com preços coletados',
            },
            {
              label: 'Spread Mediano',
              value: kpis.avgSpread === null ? '—' : `${kpis.avgSpread}%`,
              icon: <ArrowUpDown size={18} className="text-warning" />,
              sub: 'entre menor e maior preço (produtos em 2+ redes)',
            },
            {
              label: 'Produtos em Alta',
              value: kpis.risingCount,
              icon: <TrendingUp size={18} className="text-danger" />,
              sub: 'mais de 1% em 7 dias (mesmo item, mesma rede)',
            },
            {
              label: 'Cobertura Média',
              value: `${kpis.avgCoverage}%`,
              icon: <CheckCircle2 size={18} className="text-success" />,
              sub: 'das redes com preço coletado',
            },
          ].map((kpi) => (
            <div key={kpi.label} className="card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{kpi.label}</span>
                {kpi.icon}
              </div>
              <p className="text-2xl font-bold text-foreground">{kpi.value}</p>
              <p className="text-xs text-muted-foreground">{kpi.sub}</p>
            </div>
          ))}
        </div>

        {/* Trend chart for selected product */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Evolução de Preço por Rede{selectedProduct ? ` — ${selectedProduct.name}` : ''}
              </p>
              <p className="text-xs text-muted-foreground">Últimas 6 semanas (média semanal)</p>
            </div>
            <div className="flex items-center gap-2">
              <Eye size={14} className="text-muted-foreground" />
              <select
                aria-label="Produto"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                disabled={products.length === 0}
                className="text-xs border border-border rounded-lg px-2 py-1.5 bg-background text-foreground max-w-[260px]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {trendError && <p className="text-xs text-danger mb-2">{trendError}</p>}
          {trendLoading ? (
            <div className="h-[220px] flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" />
              Carregando evolução…
            </div>
          ) : trendData.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-sm text-muted-foreground">
              Sem histórico de preços nas últimas 6 semanas para este produto.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart
                accessibilityLayer
                data={trendData}
                margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v) => `R$${v}`}
                />
                <Tooltip
                  formatter={(v: number, name: string) => [fmt(v), name]}
                  contentStyle={{
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {trendChains.map((chain, i) => (
                  <Line
                    key={chain}
                    type="monotone"
                    dataKey={chain}
                    stroke={LINE_COLORS[i % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                    activeDot={{ r: 4 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Buscar produto, marca ou EAN"
              type="text"
              placeholder="Buscar produto, marca ou EAN…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Filter size={14} className="text-muted-foreground" />
            {categories.map((cat) => (
              <button
                aria-pressed={categoryFilter === cat}
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:border-primary/50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Products table */}
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Produto
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Categoria
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Preço Médio
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Min / Max
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Spread
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Cobertura
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    Tendência
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-muted-foreground text-sm"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Loader2 size={14} className="animate-spin" />
                        Carregando produtos…
                      </span>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-muted-foreground text-sm"
                    >
                      {portfolioOnly && products.length === 0
                        ? 'Seu portfólio está vazio ou sem preços coletados.'
                        : 'Nenhum produto encontrado.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((product) => (
                    <ProductRow
                      key={product.id}
                      product={product}
                      isExpanded={expandedId === product.id}
                      onToggle={() => setExpandedId(expandedId === product.id ? null : product.id)}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {filtered.length} produto{filtered.length !== 1 ? 's' : ''} exibido
              {filtered.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
