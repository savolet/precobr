'use client';

import React, { useEffect, useState, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Link from 'next/link';
import {
  Bell,
  BellOff,
  BellRing,
  ChevronRight,
  ExternalLink,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Minus,
  X,
  Check,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  Eye,
} from 'lucide-react';
import {
  fetchWatchlist,
  removeFromWatchlist,
  updateWatchlistAlert,
  dismissWatchlistAlert,
  checkAndFlagWatchlistAlerts,
  fetchWatchlistPriceSummaries,
  addToWatchlist,
  type WatchlistItem,
} from '@/lib/services/dbService';
import { createClient } from '@/lib/supabase/client';
import { buildFullProductName } from '@/lib/priceContext';
import {
  parseAlertInput,
  validateAlertThresholds,
  type WatchlistPriceSummary,
} from '@/lib/watchlistPrices';

type ProductPriceSummary = WatchlistPriceSummary;

interface AlertEditState {
  productId: string;
  minVal: string;
  maxVal: string;
}

interface Product {
  id: string;
  name: string;
  category: string | null;
  brand: string | null;
  ean?: string | null;
}

type FilterMode = 'all' | 'with_alert' | 'triggered';

function formatPrice(v: number | null) {
  if (v == null) return '—';
  return `R$ ${v.toFixed(2).replace('.', ',')}`;
}

function ChangeIndicator({ change }: { change: number | null }) {
  if (change == null) return <span className="text-muted-foreground text-xs">—</span>;
  if (change > 0)
    return (
      <span className="flex items-center gap-1 text-danger text-xs font-semibold tabular-nums">
        <TrendingUp size={12} />+{change.toFixed(1)}%
      </span>
    );
  if (change < 0)
    return (
      <span className="flex items-center gap-1 text-success text-xs font-semibold tabular-nums">
        <TrendingDown size={12} />
        {change.toFixed(1)}%
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-muted-foreground text-xs font-semibold">
      <Minus size={12} />
      0%
    </span>
  );
}

export default function MonitorarProdutosPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [priceSummaries, setPriceSummaries] = useState<Record<string, ProductPriceSummary>>({});
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const [alertEdit, setAlertEdit] = useState<AlertEditState | null>(null);
  const [savingAlert, setSavingAlert] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add product panel
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [searchingProducts, setSearchingProducts] = useState(false);
  const [addingProduct, setAddingProduct] = useState<string | null>(null);

  const loadWatchlist = useCallback(async () => {
    setLoading(true);
    const data = await fetchWatchlist();
    setItems(data ?? []);

    if (data && data.length > 0) {
      const productIds = data.map((d) => d.product_id);
      // todas as redes com preço válido (em estoque, recente, > 0): o alerta olha todas, não só as 5 mais baratas
      const summaries = await fetchWatchlistPriceSummaries(productIds);
      setPriceSummaries(summaries);

      const chainPricesMap: Record<string, { chain_name: string; price: number }[]> = {};
      for (const pid of productIds) {
        chainPricesMap[pid] = summaries[pid]?.chain_prices ?? [];
      }
      const newlyTriggered = await checkAndFlagWatchlistAlerts(chainPricesMap);
      if (newlyTriggered > 0) {
        const refreshed = await fetchWatchlist();
        if (refreshed) setItems(refreshed);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  // Product search for add panel
  useEffect(() => {
    if (!productSearch.trim()) {
      setProductResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingProducts(true);
      // busca única no servidor (todas as palavras, sem acento, por relevância, sobre o catálogo inteiro)
      const supabase = createClient();
      const { data } = await supabase.rpc('search_products', {
        p_query: productSearch.trim(),
        p_limit: 12,
        p_with_ean: false,
      });
      setProductResults((data ?? []) as Product[]);
      setSearchingProducts(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [productSearch]);

  async function handleAddProduct(product: Product) {
    setAddingProduct(product.id);
    const result = await addToWatchlist({
      product_id: product.id,
      product_name: product.name,
      product_category: product.category,
      product_ean: product.ean ?? null,
    });
    if (result) {
      await loadWatchlist();
      setProductSearch('');
      setProductResults([]);
      setShowAddPanel(false);
    }
    setAddingProduct(null);
  }

  async function handleRemove(productId: string) {
    setRemoving(productId);
    await removeFromWatchlist(productId);
    setItems((prev) => prev.filter((i) => i.product_id !== productId));
    setRemoving(null);
  }

  function openAlertEdit(item: WatchlistItem) {
    setAlertError(null);
    setAlertEdit({
      productId: item.product_id,
      minVal: item.alert_min != null ? String(item.alert_min) : '',
      maxVal: item.alert_max != null ? String(item.alert_max) : '',
    });
  }

  async function saveAlert() {
    if (!alertEdit) return;
    const minNum = parseAlertInput(alertEdit.minVal);
    const maxNum = parseAlertInput(alertEdit.maxVal);
    const invalid = validateAlertThresholds(minNum, maxNum);
    if (invalid) {
      setAlertError(invalid);
      return;
    }
    setAlertError(null);
    setSavingAlert(alertEdit.productId);
    const ok = await updateWatchlistAlert(alertEdit.productId, minNum, maxNum);
    if (ok) {
      setItems((prev) =>
        prev.map((i) =>
          i.product_id === alertEdit.productId
            ? { ...i, alert_min: minNum, alert_max: maxNum, alert_triggered: false }
            : i
        )
      );
      setAlertEdit(null);
    } else {
      setAlertError('Não foi possível salvar o alerta. Tente novamente.');
    }
    setSavingAlert(null);
  }

  async function handleDismiss(productId: string) {
    setDismissing(productId);
    await dismissWatchlistAlert(productId);
    setItems((prev) =>
      prev.map((i) =>
        i.product_id === productId
          ? {
              ...i,
              alert_triggered: false,
              alert_triggered_chain: null,
              alert_triggered_price: null,
            }
          : i
      )
    );
    setDismissing(null);
  }

  const triggeredCount = items.filter((i) => i.alert_triggered).length;
  const withAlertCount = items.filter((i) => i.alert_min != null || i.alert_max != null).length;

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      !searchQuery ||
      item.product_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.product_category?.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (filterMode === 'with_alert') return item.alert_min != null || item.alert_max != null;
    if (filterMode === 'triggered') return item.alert_triggered;
    return true;
  });

  const alreadyMonitored = new Set(items.map((i) => i.product_id));

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-4">
            <Link href="/" className="hover:text-primary transition-colors duration-150">
              Painel
            </Link>
            <ChevronRight size={12} />
            <span className="text-foreground font-medium">Monitor de Produtos</span>
          </div>

          {/* Header */}
          <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
            <div>
              <h1 className="page-title flex items-center gap-2">
                <Eye size={22} className="text-primary" />
                Monitor de Produtos
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Salve produtos para acompanhar, defina alertas de preço personalizados e receba
                notificações quando os limites forem cruzados.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={loadWatchlist} className="btn-ghost" title="Atualizar">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
              <button
                aria-expanded={showAddPanel}
                onClick={() => setShowAddPanel((v) => !v)}
                className="btn-primary"
              >
                <Plus size={15} />
                Adicionar Produto
              </button>
            </div>
          </div>

          {/* Add product panel */}
          {showAddPanel && (
            <div className="card mb-6 p-5 border-primary/30 bg-primary/5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Package size={15} className="text-primary" />
                  Buscar e Adicionar Produto ao Monitor
                </h2>
                <button
                  onClick={() => {
                    setShowAddPanel(false);
                    setProductSearch('');
                    setProductResults([]);
                  }}
                  className="p-1 rounded text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  aria-label="Buscar por nome, marca ou categoria"
                  type="text"
                  placeholder="Buscar por nome, marca ou categoria..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- foco vai para o campo aberto por ação do usuário
                  autoFocus
                />
              </div>
              {searchingProducts && (
                <p className="text-xs text-muted-foreground mt-3 flex items-center gap-2">
                  <div className="w-3 h-3 border border-primary border-t-transparent rounded-full animate-spin" />
                  Buscando produtos...
                </p>
              )}
              {productResults.length > 0 && (
                <div className="mt-3 divide-y divide-border rounded-lg border border-border bg-background overflow-hidden">
                  {productResults.map((product) => {
                    const isAlreadyAdded = alreadyMonitored.has(product.id);
                    return (
                      <div
                        key={product.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            {product.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {[product.brand, product.category].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        {isAlreadyAdded ? (
                          <span className="flex items-center gap-1 text-xs text-success font-medium shrink-0">
                            <CheckCircle2 size={13} />
                            Monitorando
                          </span>
                        ) : (
                          <button
                            onClick={() => handleAddProduct(product)}
                            disabled={addingProduct === product.id}
                            className="btn-primary text-xs py-1 px-3 h-7 shrink-0 disabled:opacity-50"
                          >
                            {addingProduct === product.id ? (
                              <div className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Plus size={12} />
                            )}
                            Monitorar
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {productSearch.trim() && !searchingProducts && productResults.length === 0 && (
                <p className="text-xs text-muted-foreground mt-3 text-center py-4">
                  Nenhum produto encontrado para &quot;{productSearch}&quot;.{' '}
                  <Link href="/busca" className="text-primary hover:underline">
                    Busca avançada →
                  </Link>
                </p>
              )}
            </div>
          )}

          {/* Triggered alerts banner */}
          {triggeredCount > 0 && (
            <div className="mb-5 flex items-center gap-3 px-4 py-3 rounded-lg bg-warning/10 border border-warning/30">
              <BellRing size={16} className="text-warning shrink-0" />
              <p className="text-sm font-medium text-foreground">
                {triggeredCount === 1
                  ? '1 alerta de preço foi disparado'
                  : `${triggeredCount} alertas de preço foram disparados`}{' '}
                — verifique os produtos abaixo.
              </p>
              <button
                onClick={() => setFilterMode('triggered')}
                className="ml-auto text-xs text-warning font-semibold hover:underline shrink-0"
              >
                Ver alertas
              </button>
            </div>
          )}

          {/* KPI strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            <div className="card px-4 py-3">
              <p className="text-xs text-muted-foreground metric-label">Produtos monitorados</p>
              <p className="text-2xl font-bold tabular-nums text-foreground">{items.length}</p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs text-muted-foreground metric-label">Com alertas ativos</p>
              <p className="text-2xl font-bold tabular-nums text-primary">{withAlertCount}</p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs text-muted-foreground metric-label">Em alta esta semana</p>
              <p className="text-2xl font-bold tabular-nums text-danger">
                {Object.values(priceSummaries).filter((s) => (s.weekly_change ?? 0) > 0).length}
              </p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs text-muted-foreground metric-label">Alertas disparados</p>
              <p
                className={`text-2xl font-bold tabular-nums ${triggeredCount > 0 ? 'text-warning' : 'text-muted-foreground'}`}
              >
                {triggeredCount}
              </p>
            </div>
          </div>

          {/* Filters & search */}
          {items.length > 0 && (
            <div className="flex items-center gap-3 mb-5 flex-wrap">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  aria-label="Filtrar produtos"
                  type="text"
                  placeholder="Filtrar produtos..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1">
                {(
                  [
                    { key: 'all', label: 'Todos', count: items.length },
                    { key: 'with_alert', label: 'Com alerta', count: withAlertCount },
                    { key: 'triggered', label: 'Disparados', count: triggeredCount },
                  ] as { key: FilterMode; label: string; count: number }[]
                ).map((f) => (
                  <button
                    aria-pressed={filterMode === f.key}
                    key={f.key}
                    onClick={() => setFilterMode(f.key)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all duration-150 ${
                      filterMode === f.key
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {f.label}
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                        filterMode === f.key
                          ? 'bg-primary/10 text-primary'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground ml-auto">
                <SlidersHorizontal size={12} />
                {filteredItems.length} produto{filteredItems.length !== 1 ? 's' : ''}
              </div>
            </div>
          )}

          {/* Content */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="card p-5 animate-pulse">
                  <div className="h-4 bg-muted rounded w-2/3 mb-3" />
                  <div className="h-3 bg-muted rounded w-1/3 mb-4" />
                  <div className="space-y-2">
                    {[1, 2, 3].map((j) => (
                      <div key={j} className="h-3 bg-muted rounded w-full" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <Eye size={28} className="text-primary" />
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-2">
                Nenhum produto monitorado
              </h2>
              <p className="text-sm text-muted-foreground max-w-xs mb-6">
                Adicione produtos para acompanhar variações de preço e receber alertas quando os
                limites forem atingidos.
              </p>
              <button onClick={() => setShowAddPanel(true)} className="btn-primary">
                <Plus size={14} />
                Adicionar Produto
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-12 text-center">
              <Search size={24} className="text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">
                Nenhum produto encontrado para os filtros aplicados.
              </p>
              <button
                onClick={() => {
                  setFilterMode('all');
                  setSearchQuery('');
                }}
                className="btn-ghost mt-3 text-xs"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const summary = priceSummaries[item.product_id];
                const chains = summary?.chain_prices ?? [];
                const minPrice = summary?.min_price ?? null;
                const maxPrice = summary?.max_price ?? null;
                const shownChains = chains.slice(0, 5);
                const isEditing = alertEdit?.productId === item.product_id;
                const hasAlert = item.alert_min != null || item.alert_max != null;

                return (
                  <div
                    key={item.id}
                    className={`card flex flex-col transition-all duration-200 ${
                      item.alert_triggered
                        ? 'ring-2 ring-warning/60 shadow-lg shadow-warning/10'
                        : ''
                    }`}
                  >
                    {/* Triggered alert banner */}
                    {item.alert_triggered && (
                      <div className="px-4 py-2 bg-warning/10 border-b border-warning/20 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle size={13} className="text-warning shrink-0" />
                          <span className="text-xs font-semibold text-warning truncate">
                            Alerta disparado
                            {item.alert_triggered_chain && ` — ${item.alert_triggered_chain}`}
                            {item.alert_triggered_price != null &&
                              `: ${formatPrice(item.alert_triggered_price)}`}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDismiss(item.product_id)}
                          disabled={dismissing === item.product_id}
                          className="text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 flex items-center gap-1 disabled:opacity-50"
                          title="Dispensar alerta"
                        >
                          <X size={11} />
                          Dispensar
                        </button>
                      </div>
                    )}

                    {/* Card header */}
                    <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className="font-semibold text-foreground text-sm leading-tight truncate"
                            title={buildFullProductName({ name: item.product_name })}
                          >
                            {buildFullProductName({ name: item.product_name })}
                          </h3>
                          <ChangeIndicator change={summary?.weekly_change ?? null} />
                        </div>
                        {item.product_category && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {item.product_category}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => (isEditing ? setAlertEdit(null) : openAlertEdit(item))}
                          className={`p-1.5 rounded-md transition-all duration-150 ${
                            hasAlert
                              ? 'text-primary bg-primary/10 hover:bg-primary/20'
                              : 'text-muted-foreground hover:text-primary hover:bg-primary/10'
                          }`}
                          title={hasAlert ? 'Editar alerta de preço' : 'Configurar alerta de preço'}
                        >
                          {hasAlert ? <Bell size={13} /> : <BellOff size={13} />}
                        </button>
                        <Link
                          href={`/product-price-detail?id=${item.product_id}`}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all duration-150"
                          title="Ver detalhes do produto"
                        >
                          <ExternalLink size={13} />
                        </Link>
                        <button
                          onClick={() => handleRemove(item.product_id)}
                          disabled={removing === item.product_id}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-danger hover:bg-danger/10 transition-all duration-150 disabled:opacity-50"
                          title="Remover do monitor"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Alert config panel (inline) */}
                    {isEditing && (
                      <div className="px-5 py-4 border-b border-border bg-muted/30">
                        <p className="text-xs font-semibold text-foreground mb-3 flex items-center gap-1.5">
                          <Bell size={11} className="text-primary" />
                          Configurar Alerta de Preço
                        </p>
                        <div className="grid grid-cols-2 gap-3 mb-3">
                          <div>
                            <label
                              htmlFor="monitorar-produtos-preco-minimo-r"
                              className="text-xs text-muted-foreground block mb-1"
                            >
                              Preço mínimo (R$)
                            </label>
                            <input
                              id="monitorar-produtos-preco-minimo-r"
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="ex: 4,50"
                              value={alertEdit.minVal}
                              onChange={(e) =>
                                setAlertEdit((prev) =>
                                  prev ? { ...prev, minVal: e.target.value } : prev
                                )
                              }
                              className="w-full text-xs px-2.5 py-1.5 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              Alerta quando preço ≤ este valor
                            </p>
                          </div>
                          <div>
                            <label
                              htmlFor="monitorar-produtos-preco-maximo-r"
                              className="text-xs text-muted-foreground block mb-1"
                            >
                              Preço máximo (R$)
                            </label>
                            <input
                              id="monitorar-produtos-preco-maximo-r"
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="ex: 8,90"
                              value={alertEdit.maxVal}
                              onChange={(e) =>
                                setAlertEdit((prev) =>
                                  prev ? { ...prev, maxVal: e.target.value } : prev
                                )
                              }
                              className="w-full text-xs px-2.5 py-1.5 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              Alerta quando preço ≥ este valor
                            </p>
                          </div>
                        </div>
                        {alertError && (
                          <p role="alert" className="text-xs text-danger mb-2">
                            {alertError}
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={saveAlert}
                            disabled={savingAlert === item.product_id}
                            className="btn-primary text-xs py-1 px-3 h-7 disabled:opacity-50"
                          >
                            <Check size={11} />
                            {savingAlert === item.product_id ? 'Salvando…' : 'Salvar Alerta'}
                          </button>
                          <button
                            onClick={() => setAlertEdit(null)}
                            className="btn-ghost text-xs py-1 px-3 h-7"
                          >
                            <X size={11} />
                            Cancelar
                          </button>
                          {hasAlert && (
                            <button
                              onClick={async () => {
                                setSavingAlert(item.product_id);
                                const removed = await updateWatchlistAlert(
                                  item.product_id,
                                  null,
                                  null
                                );
                                if (removed) {
                                  setItems((prev) =>
                                    prev.map((i) =>
                                      i.product_id === item.product_id
                                        ? {
                                            ...i,
                                            alert_min: null,
                                            alert_max: null,
                                            alert_triggered: false,
                                          }
                                        : i
                                    )
                                  );
                                  setAlertEdit(null);
                                } else {
                                  setAlertError(
                                    'Não foi possível remover o alerta. Tente novamente.'
                                  );
                                }
                                setSavingAlert(null);
                              }}
                              disabled={savingAlert === item.product_id}
                              className="btn-ghost text-xs py-1 px-3 h-7 text-danger hover:bg-danger/10 ml-auto disabled:opacity-50"
                            >
                              Remover alerta
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Active alert summary (when not editing) */}
                    {!isEditing && hasAlert && (
                      <div className="px-5 py-2 border-b border-border bg-primary/5 flex items-center gap-3 flex-wrap">
                        <Bell size={11} className="text-primary shrink-0" />
                        {item.alert_min != null && (
                          <span className="text-xs text-success font-medium tabular-nums">
                            Mín: {formatPrice(item.alert_min)}
                          </span>
                        )}
                        {item.alert_min != null && item.alert_max != null && (
                          <span className="text-xs text-muted-foreground">·</span>
                        )}
                        {item.alert_max != null && (
                          <span className="text-xs text-danger font-medium tabular-nums">
                            Máx: {formatPrice(item.alert_max)}
                          </span>
                        )}
                        <button
                          onClick={() => openAlertEdit(item)}
                          className="ml-auto text-[10px] text-muted-foreground hover:text-primary transition-colors"
                        >
                          Editar
                        </button>
                      </div>
                    )}

                    {/* Price summary */}
                    <div className="px-5 py-3 border-b border-border flex items-center gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground metric-label">
                          Média entre {summary?.chain_count ?? 0} rede
                          {(summary?.chain_count ?? 0) === 1 ? '' : 's'}
                        </p>
                        <p className="text-lg font-bold tabular-nums text-foreground">
                          {formatPrice(summary?.avg_price ?? null)}
                        </p>
                      </div>
                      {minPrice != null && (
                        <>
                          <div className="w-px h-8 bg-border" />
                          <div>
                            <p className="text-xs text-muted-foreground metric-label">Menor</p>
                            <p className="text-base font-bold tabular-nums text-success">
                              {formatPrice(minPrice)}
                            </p>
                          </div>
                          <div className="w-px h-8 bg-border" />
                          <div>
                            <p className="text-xs text-muted-foreground metric-label">Maior</p>
                            <p className="text-base font-bold tabular-nums text-danger">
                              {formatPrice(maxPrice)}
                            </p>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Chain prices */}
                    <div className="px-5 py-3 flex-1">
                      {chains.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">
                          Sem preço atual: nenhuma rede com este produto em estoque nos últimos 14
                          dias.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {shownChains.map((c) => {
                            const isCheapest =
                              minPrice !== null && c.price === minPrice && chains.length > 1;
                            const isExpensive =
                              maxPrice !== null && c.price === maxPrice && chains.length > 1;
                            return (
                              <div
                                key={c.chain_name}
                                className="flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <div
                                    className="w-2 h-2 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: c.color ?? '#6B7280' }}
                                  />
                                  <span className="text-xs text-muted-foreground truncate">
                                    {c.chain_name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-xs font-semibold tabular-nums ${
                                      isCheapest
                                        ? 'text-success'
                                        : isExpensive
                                          ? 'text-danger'
                                          : 'text-foreground'
                                    }`}
                                  >
                                    {formatPrice(c.price)}
                                  </span>
                                  {isCheapest && (
                                    <span className="text-[9px] text-success font-bold">↓</span>
                                  )}
                                  {isExpensive && (
                                    <span className="text-[9px] text-danger font-bold">↑</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {chains.length > shownChains.length && (
                            <p className="text-[10px] text-muted-foreground pt-1">
                              + {chains.length - shownChains.length} rede
                              {chains.length - shownChains.length === 1 ? '' : 's'} mais cara
                              {chains.length - shownChains.length === 1 ? '' : 's'} (a maior está em
                              “Maior” acima)
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="px-5 py-2.5 border-t border-border bg-muted/30 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        Desde{' '}
                        {new Date(item.added_at).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                        })}
                      </span>
                      {item.product_ean && (
                        <span className="text-xs font-mono text-muted-foreground">
                          EAN {item.product_ean}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Notification info footer */}
          {items.length > 0 && (
            <div className="mt-8 flex items-start gap-3 px-4 py-3 rounded-lg bg-muted/40 border border-border">
              <BellRing size={15} className="text-muted-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                <span className="font-medium text-foreground">Como funcionam os alertas:</span> O
                alerta é verificado quando você abre esta tela (ou a Lista de Observação), com os
                preços atuais: em estoque, lidos nos últimos 14 dias, em todas as redes. Se algum
                preço cruzar o limite, o produto fica marcado como disparado aqui até você
                dispensar. Não há aviso por e-mail nem verificação em segundo plano.{' '}
                <Link href="/configurar-alertas" className="text-primary hover:underline">
                  Configurar alertas avançados →
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
