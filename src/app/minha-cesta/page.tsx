'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import {
  ShoppingBasket,
  Plus,
  Trash2,
  Bell,
  BellOff,
  Save,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  CheckCircle2,
  Package,
  ChevronDown,
  ChevronUp,
  X,
  Search,
  SlidersHorizontal,
  ShoppingCart,
  Info,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { searchRank } from '@/lib/searchText';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { useAuth } from '@/contexts/AuthContext';

interface Product {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  unit: string | null;
  avg_price: number | null;
  weekly_change: number | null;
}

interface BasketItemRow {
  id: string;
  product_id: string;
  quantity: number | string;
  unit: string;
  products: unknown;
}

interface BasketItem {
  id: string;
  product_id: string;
  quantity: number;
  unit: string;
  product: Product;
  /** produto arquivado/descontinuado: a leitura pública não o devolve mais */
  discontinued?: boolean;
}

interface CustomBasket {
  id: string;
  name: string;
  alert_threshold_pct: number;
  alert_enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface BasketAlert {
  id: string;
  previous_cost: number;
  current_cost: number;
  change_pct: number;
  threshold_pct: number;
  triggered_at: string;
  dismissed: boolean;
}

interface Snapshot {
  snapshot_month: string;
  total_cost: number;
  item_count: number;
}

export default function MinhaCestaPage() {
  const { user } = useAuth();
  const supabase = createClient();

  const [basket, setBasket] = useState<CustomBasket | null>(null);
  const [items, setItems] = useState<BasketItem[]>([]);
  const [alerts, setAlerts] = useState<BasketAlert[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [basketName, setBasketName] = useState('Minha Cesta');
  const [thresholdPct, setThresholdPct] = useState(5);
  const [alertEnabled, setAlertEnabled] = useState(true);
  const [addingProduct, setAddingProduct] = useState<string | null>(null);
  const [removingItem, setRemovingItem] = useState<string | null>(null);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotSuccess, setSnapshotSuccess] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const totalCost = items.reduce((sum, item) => {
    return sum + (item.product.avg_price ?? 0) * item.quantity;
  }, 0);

  const filteredProducts = searchRank(products, searchQuery, (p) => [
    p.name,
    p.brand,
    p.category,
  ]).filter((p) => !items.some((i) => i.product_id === p.id));

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Load or create basket
      const { data: baskets } = await supabase
        .from('custom_baskets')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1);

      let currentBasket = baskets?.[0] ?? null;

      if (!currentBasket) {
        const { data: newBasket } = await supabase
          .from('custom_baskets')
          .insert({
            user_id: user.id,
            name: 'Minha Cesta',
            alert_threshold_pct: 5,
            alert_enabled: true,
          })
          .select()
          .single();
        currentBasket = newBasket;
      }

      if (currentBasket) {
        setBasket(currentBasket);
        setBasketName(currentBasket.name);
        setThresholdPct(Number(currentBasket.alert_threshold_pct));
        setAlertEnabled(currentBasket.alert_enabled);

        // Load items with product details
        const { data: itemsData } = await supabase
          .from('custom_basket_items')
          .select(
            'id, product_id, quantity, unit, products(id, name, brand, category, unit, avg_price, weekly_change)'
          )
          .eq('basket_id', currentBasket.id)
          .order('created_at', { ascending: true });

        const mapped: BasketItem[] = (itemsData ?? []).map((row: BasketItemRow) => ({
          id: row.id,
          product_id: row.product_id,
          quantity: Number(row.quantity),
          unit: row.unit,
          product: (row.products as Product | null) ?? {
            id: row.product_id,
            name: 'Produto descontinuado',
            brand: null,
            category: null,
            unit: row.unit,
            avg_price: null,
            weekly_change: null,
          },
          discontinued: !row.products,
        }));
        setItems(mapped);

        // Load alerts
        const { data: alertsData } = await supabase
          .from('custom_basket_alerts')
          .select('*')
          .eq('basket_id', currentBasket.id)
          .eq('dismissed', false)
          .order('triggered_at', { ascending: false })
          .limit(5);
        setAlerts(alertsData ?? []);

        // Load snapshots
        const { data: snapshotsData } = await supabase
          .from('custom_basket_snapshots')
          .select('snapshot_month, total_cost, item_count')
          .eq('basket_id', currentBasket.id)
          .order('snapshot_month', { ascending: false })
          .limit(6);
        setSnapshots(snapshotsData ?? []);
      }

      // Load all products for search
      // paginado: o PostgREST corta em 1000 linhas e o catálogo tem mais que isso
      const productsData = await fetchAllRows<Product>((from, to) =>
        supabase
          .from('products')
          .select('id, name, brand, category, unit, avg_price, weekly_change')
          .neq('product_status', 'archived')
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      );
      setProducts(productsData);
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveBasketSettings = async () => {
    if (!basket) return;
    setSaving(true);
    await supabase
      .from('custom_baskets')
      .update({ name: basketName, alert_threshold_pct: thresholdPct, alert_enabled: alertEnabled })
      .eq('id', basket.id);
    setBasket((prev) =>
      prev
        ? {
            ...prev,
            name: basketName,
            alert_threshold_pct: thresholdPct,
            alert_enabled: alertEnabled,
          }
        : prev
    );
    setEditingName(false);
    setSaving(false);
  };

  const addProduct = async (product: Product) => {
    if (!basket) return;
    setAddingProduct(product.id);
    const { data } = await supabase
      .from('custom_basket_items')
      .insert({
        basket_id: basket.id,
        product_id: product.id,
        quantity: 1,
        unit: product.unit ?? 'un',
      })
      .select('id, product_id, quantity, unit')
      .single();
    if (data) {
      setItems((prev) => [...prev, { ...data, quantity: Number(data.quantity), product }]);
    }
    setAddingProduct(null);
    setSearchQuery('');
    setShowProductSearch(false);
  };

  const removeItem = async (itemId: string) => {
    setRemovingItem(itemId);
    await supabase.from('custom_basket_items').delete().eq('id', itemId);
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    setRemovingItem(null);
  };

  const updateQuantity = async (itemId: string, newQty: number) => {
    if (newQty <= 0) return;
    await supabase.from('custom_basket_items').update({ quantity: newQty }).eq('id', itemId);
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity: newQty } : i)));
  };

  const saveSnapshot = async () => {
    if (!basket || items.length === 0) return;
    setSavingSnapshot(true);
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Check if threshold exceeded vs last snapshot
    const lastSnapshot = snapshots[0];
    if (lastSnapshot && alertEnabled) {
      const prevCost = Number(lastSnapshot.total_cost);
      const changePct = prevCost > 0 ? ((totalCost - prevCost) / prevCost) * 100 : 0;
      if (changePct >= thresholdPct) {
        await supabase.from('custom_basket_alerts').insert({
          basket_id: basket.id,
          user_id: user!.id,
          previous_cost: prevCost,
          current_cost: totalCost,
          change_pct: Math.round(changePct * 100) / 100,
          threshold_pct: thresholdPct,
        });
        await loadData();
      }
    }

    await supabase.from('custom_basket_snapshots').upsert(
      {
        basket_id: basket.id,
        snapshot_month: month,
        total_cost: totalCost,
        item_count: items.length,
      },
      { onConflict: 'basket_id,snapshot_month' }
    );

    setSnapshotSuccess(true);
    setTimeout(() => setSnapshotSuccess(false), 3000);
    await loadData();
    setSavingSnapshot(false);
  };

  const dismissAlert = async (alertId: string) => {
    await supabase
      .from('custom_basket_alerts')
      .update({ dismissed: true, dismissed_at: new Date().toISOString() })
      .eq('id', alertId);
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
  };

  const formatCurrency = (val: number) =>
    val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const getChangeColor = (pct: number | null) => {
    if (pct === null) return 'text-gray-400';
    if (pct > 0) return 'text-red-400';
    if (pct < 0) return 'text-green-400';
    return 'text-gray-400';
  };

  const getChangeIcon = (pct: number | null) => {
    if (pct === null) return <Minus size={12} />;
    if (pct > 0) return <TrendingUp size={12} />;
    if (pct < 0) return <TrendingDown size={12} />;
    return <Minus size={12} />;
  };

  if (!user) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <ShoppingBasket size={40} className="mx-auto mb-3 text-gray-500" />
            <p className="text-gray-400">Faça login para acessar sua cesta personalizada.</p>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-gray-950 text-gray-100 p-4 md:p-6 space-y-6">
        {/* Active Alerts */}
        {alerts.length > 0 && (
          <div className="space-y-2">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="flex items-start gap-3 bg-red-950/40 border border-red-500/30 rounded-xl p-4"
              >
                <AlertTriangle size={18} className="text-red-400 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-red-300">
                    Alerta de custo disparado — cesta subiu{' '}
                    <span className="font-bold">+{alert.change_pct.toFixed(1)}%</span>
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {formatCurrency(alert.previous_cost)} → {formatCurrency(alert.current_cost)} ·
                    limite configurado: {alert.threshold_pct}%
                  </p>
                </div>
                <button
                  onClick={() => dismissAlert(alert.id)}
                  className="text-gray-500 hover:text-gray-300 transition-colors shrink-0"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
              <ShoppingBasket size={20} className="text-primary" />
            </div>
            <div>
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Nome da cesta"
                    value={basketName}
                    onChange={(e) => setBasketName(e.target.value)}
                    className="bg-gray-800 border border-gray-600 rounded-lg px-3 py-1 text-lg font-semibold text-white focus:outline-none focus:border-primary"
                    // eslint-disable-next-line jsx-a11y/no-autofocus -- foco vai para o campo aberto por ação do usuário
                    autoFocus
                  />
                  <button
                    onClick={saveBasketSettings}
                    disabled={saving}
                    className="text-primary hover:text-primary/80 transition-colors"
                  >
                    <Save size={16} />
                  </button>
                  <button
                    onClick={() => {
                      setEditingName(false);
                      setBasketName(basket?.name ?? 'Minha Cesta');
                    }}
                    className="text-gray-500 hover:text-gray-300 transition-colors"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <button onClick={() => setEditingName(true)} className="text-left group">
                  <h1 className="text-xl font-semibold text-white group-hover:text-primary transition-colors">
                    {basket?.name ?? 'Minha Cesta'}
                  </h1>
                </button>
              )}
              <p className="text-sm text-gray-400">
                {items.length} produto{items.length !== 1 ? 's' : ''} · v1.1 Cesta Personalizada
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              aria-expanded={showHistory}
              onClick={() => setShowHistory(!showHistory)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-sm text-gray-300 transition-colors"
            >
              <TrendingUp size={15} />
              Histórico
              {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            <button
              onClick={saveSnapshot}
              disabled={savingSnapshot || items.length === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-sm font-medium text-white transition-colors"
            >
              {savingSnapshot ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : snapshotSuccess ? (
                <CheckCircle2 size={15} />
              ) : (
                <Save size={15} />
              )}
              {snapshotSuccess ? 'Salvo!' : 'Registrar mês'}
            </button>
          </div>
        </div>

        {/* History Panel */}
        {showHistory && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-gray-300 mb-3">Histórico de Custo Mensal</h3>
            {snapshots.length === 0 ? (
              <p className="text-sm text-gray-500">
                Nenhum registro ainda. Clique em &quot;Registrar mês&quot; para salvar o custo
                atual.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {snapshots.map((snap, idx) => {
                  const prev = snapshots[idx + 1];
                  const changePct = prev
                    ? ((snap.total_cost - prev.total_cost) / prev.total_cost) * 100
                    : null;
                  return (
                    <div
                      key={snap.snapshot_month}
                      className="bg-gray-800 rounded-lg p-3 text-center"
                    >
                      <p className="text-xs text-gray-400 mb-1">{snap.snapshot_month}</p>
                      <p className="text-sm font-semibold text-white">
                        {formatCurrency(snap.total_cost)}
                      </p>
                      {changePct !== null && (
                        <p
                          className={`text-xs mt-1 flex items-center justify-center gap-1 ${changePct > 0 ? 'text-red-400' : changePct < 0 ? 'text-green-400' : 'text-gray-400'}`}
                        >
                          {changePct > 0 ? (
                            <TrendingUp size={10} />
                          ) : changePct < 0 ? (
                            <TrendingDown size={10} />
                          ) : (
                            <Minus size={10} />
                          )}
                          {changePct > 0 ? '+' : ''}
                          {changePct.toFixed(1)}%
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Basket Items */}
          <div className="lg:col-span-2 space-y-4">
            {/* Add Product */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-gray-300">Produtos na Cesta</h2>
                <button
                  aria-expanded={showProductSearch}
                  onClick={() => setShowProductSearch(!showProductSearch)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-sm transition-colors"
                >
                  <Plus size={14} />
                  Adicionar
                </button>
              </div>

              {showProductSearch && (
                <div className="mb-4 space-y-2">
                  <div className="relative">
                    <Search
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"
                    />
                    <input
                      aria-label="Buscar produto para a cesta"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar produto por nome, marca ou categoria..."
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                      // eslint-disable-next-line jsx-a11y/no-autofocus -- foco vai para o campo aberto por ação do usuário
                      autoFocus
                    />
                  </div>
                  {searchQuery.length > 0 && (
                    <div className="max-h-56 overflow-y-auto bg-gray-800 border border-gray-700 rounded-lg divide-y divide-gray-700">
                      {filteredProducts.length === 0 ? (
                        <p className="text-sm text-gray-500 p-3">Nenhum produto encontrado.</p>
                      ) : (
                        filteredProducts.slice(0, 20).map((p) => (
                          <button
                            key={p.id}
                            onClick={() => addProduct(p)}
                            disabled={addingProduct === p.id}
                            className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-gray-700 transition-colors text-left"
                          >
                            <div className="min-w-0">
                              <p className="text-sm text-white truncate">{p.name}</p>
                              <p className="text-xs text-gray-400">
                                {p.brand ?? '—'} · {p.category ?? '—'}
                              </p>
                            </div>
                            <div className="text-right shrink-0 ml-3">
                              <p className="text-sm font-medium text-primary">
                                {p.avg_price != null ? formatCurrency(p.avg_price) : '—'}
                              </p>
                              {addingProduct === p.id ? (
                                <RefreshCw
                                  size={12}
                                  className="animate-spin text-gray-400 ml-auto"
                                />
                              ) : (
                                <Plus size={12} className="text-gray-400 ml-auto" />
                              )}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {loading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-14 bg-gray-800 rounded-lg animate-pulse" />
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="text-center py-10">
                  <ShoppingCart size={32} className="mx-auto mb-2 text-gray-600" />
                  <p className="text-sm text-gray-500">Sua cesta está vazia.</p>
                  <p className="text-xs text-gray-600 mt-1">
                    Clique em &quot;Adicionar&quot; para incluir produtos.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 bg-gray-800 rounded-lg px-3 py-2.5 group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-gray-700 flex items-center justify-center shrink-0">
                        <Package size={14} className="text-gray-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {item.product.name}
                        </p>
                        <p className="text-xs text-gray-400">
                          {item.discontinued
                            ? 'Saiu do catálogo, fora do cálculo do custo da cesta'
                            : `${item.product.brand ?? '—'} · ${item.product.category ?? '—'}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-40 flex items-center justify-center transition-colors"
                        >
                          <Minus size={10} />
                        </button>
                        <span className="w-8 text-center text-sm text-white">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 flex items-center justify-center transition-colors"
                        >
                          <Plus size={10} />
                        </button>
                      </div>
                      <div className="text-right shrink-0 w-24">
                        <p className="text-sm font-semibold text-white">
                          {item.product.avg_price != null
                            ? formatCurrency(item.product.avg_price * item.quantity)
                            : '—'}
                        </p>
                        <p
                          className={`text-xs flex items-center justify-end gap-0.5 ${getChangeColor(item.product.weekly_change)}`}
                        >
                          {getChangeIcon(item.product.weekly_change)}
                          {item.product.weekly_change != null
                            ? `${item.product.weekly_change > 0 ? '+' : ''}${item.product.weekly_change.toFixed(1)}%`
                            : '—'}
                        </p>
                      </div>
                      <button
                        onClick={() => removeItem(item.id)}
                        disabled={removingItem === item.id}
                        className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 transition-all shrink-0"
                      >
                        {removingItem === item.id ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Summary + Alert Config */}
          <div className="space-y-4">
            {/* Cost Summary */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-gray-300">Resumo da Cesta</h2>
              <div className="text-center py-3">
                <p className="text-3xl font-bold text-white">{formatCurrency(totalCost)}</p>
                <p className="text-xs text-gray-400 mt-1">custo total estimado</p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-gray-800 rounded-lg p-2">
                  <p className="text-lg font-semibold text-white">{items.length}</p>
                  <p className="text-xs text-gray-400">produtos</p>
                </div>
                <div className="bg-gray-800 rounded-lg p-2">
                  <p className="text-lg font-semibold text-white">
                    {items.length > 0 ? formatCurrency(totalCost / items.length) : 'R$ 0,00'}
                  </p>
                  <p className="text-xs text-gray-400">média/item</p>
                </div>
              </div>
              {snapshots.length > 0 &&
                (() => {
                  const last = snapshots[0];
                  const changePct = last
                    ? ((totalCost - last.total_cost) / last.total_cost) * 100
                    : null;
                  return changePct !== null ? (
                    <div
                      className={`flex items-center gap-2 rounded-lg p-2.5 ${changePct > thresholdPct ? 'bg-red-950/40 border border-red-500/20' : 'bg-gray-800'}`}
                    >
                      {changePct > thresholdPct ? (
                        <AlertTriangle size={14} className="text-red-400 shrink-0" />
                      ) : (
                        <Info size={14} className="text-gray-400 shrink-0" />
                      )}
                      <p className="text-xs text-gray-300">
                        vs. {last.snapshot_month}:{' '}
                        <span
                          className={`font-semibold ${changePct > 0 ? 'text-red-400' : 'text-green-400'}`}
                        >
                          {changePct > 0 ? '+' : ''}
                          {changePct.toFixed(1)}%
                        </span>
                        {changePct > thresholdPct && (
                          <span className="text-red-400"> · acima do limite!</span>
                        )}
                      </p>
                    </div>
                  ) : null;
                })()}
            </div>

            {/* Alert Configuration */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={15} className="text-gray-400" />
                  <h2 className="text-sm font-semibold text-gray-300">Alerta de Custo</h2>
                </div>
                <button
                  onClick={() => {
                    setAlertEnabled(!alertEnabled);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${alertEnabled ? 'bg-primary/10 text-primary' : 'bg-gray-800 text-gray-500'}`}
                >
                  {alertEnabled ? <Bell size={12} /> : <BellOff size={12} />}
                  {alertEnabled ? 'Ativo' : 'Inativo'}
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="minha-cesta-disparar-alerta-quando-o-cus"
                  className="text-xs text-gray-400"
                >
                  Disparar alerta quando o custo subir acima de:
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="minha-cesta-disparar-alerta-quando-o-cus"
                    type="range"
                    min={1}
                    max={30}
                    step={0.5}
                    value={thresholdPct}
                    onChange={(e) => setThresholdPct(Number(e.target.value))}
                    disabled={!alertEnabled}
                    className="flex-1 accent-primary disabled:opacity-40"
                  />
                  <span className="text-lg font-bold text-primary w-14 text-right">
                    {thresholdPct}%
                  </span>
                </div>
                <div className="flex justify-between text-xs text-gray-600">
                  <span>1%</span>
                  <span>15%</span>
                  <span>30%</span>
                </div>
              </div>

              <div className="bg-gray-800 rounded-lg p-3 space-y-1">
                <p className="text-xs text-gray-400">
                  {alertEnabled
                    ? `Um alerta será registrado quando o custo total da cesta subir mais de ${thresholdPct}% em relação ao mês anterior.`
                    : 'Alertas desativados. Ative para monitorar variações de custo.'}
                </p>
              </div>

              <button
                onClick={saveBasketSettings}
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-sm font-medium text-white transition-colors"
              >
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Salvar configurações
              </button>
            </div>

            {/* Top movers in basket */}
            {items.length > 0 && (
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
                <h2 className="text-sm font-semibold text-gray-300 mb-3">
                  Maiores variações na cesta
                </h2>
                <div className="space-y-2">
                  {[...items]
                    .filter((i) => i.product.weekly_change != null)
                    .sort(
                      (a, b) =>
                        Math.abs(b.product.weekly_change!) - Math.abs(a.product.weekly_change!)
                    )
                    .slice(0, 4)
                    .map((item) => (
                      <div key={item.id} className="flex items-center justify-between">
                        <p className="text-xs text-gray-300 truncate flex-1 mr-2">
                          {item.product.name}
                        </p>
                        <span
                          className={`text-xs font-semibold flex items-center gap-0.5 shrink-0 ${getChangeColor(item.product.weekly_change)}`}
                        >
                          {getChangeIcon(item.product.weekly_change)}
                          {item.product.weekly_change! > 0 ? '+' : ''}
                          {item.product.weekly_change!.toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  {items.filter((i) => i.product.weekly_change != null).length === 0 && (
                    <p className="text-xs text-gray-500">Sem dados de variação disponíveis.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
