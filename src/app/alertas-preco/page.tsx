'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { formatSignedPct } from '@/lib/formatPct';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Bell,
  BellRing,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Package,
  Tag,
  ToggleLeft,
  ToggleRight,
  X,
  Database,
  RefreshCw,
} from 'lucide-react';
import {
  fetchPriceThresholds,
  createPriceThreshold,
  deletePriceThreshold,
  togglePriceThreshold,
  fetchThresholdAlerts,
  dismissThresholdAlert,
  fetchProducts,
} from '@/lib/services/dbService';

interface PriceThreshold {
  id: string;
  label: string;
  target_type: 'product' | 'category';
  product_id: string | null;
  product_name: string | null;
  category: string | null;
  threshold_type: 'pct' | 'brl';
  threshold_value: number;
  active: boolean;
  created_at: string;
}

interface ThresholdAlert {
  id: string;
  threshold_id: string;
  product_name: string;
  chain_name: string | null;
  old_price: number | null;
  new_price: number;
  change_pct: number | null;
  change_brl: number | null;
  threshold_type: string;
  threshold_value: number;
  dismissed: boolean;
  triggered_at: string;
}

interface Product {
  id: string;
  name: string;
  category: string | null;
}

const CATEGORIES = [
  'Grãos e Cereais',
  'Óleos e Gorduras',
  'Laticínios',
  'Bebidas',
  'Farinhas e Misturas',
  'Açúcar e Adoçantes',
  'Massas',
  'Limpeza',
  'Proteínas',
  'Hortifruti',
  'Padaria',
  'Congelados',
];

export default function AlertasPrecoPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <AlertasPrecoContent />
      </RoleGuard>
    </AppLayout>
  );
}

function AlertasPrecoContent() {
  const [thresholds, setThresholds] = useState<PriceThreshold[]>([]);
  const [alerts, setAlerts] = useState<ThresholdAlert[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'thresholds' | 'history'>('thresholds');

  // Form state
  const [formLabel, setFormLabel] = useState('');
  const [formTargetType, setFormTargetType] = useState<'product' | 'category'>('product');
  const [formProductId, setFormProductId] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formThresholdType, setFormThresholdType] = useState<'pct' | 'brl'>('pct');
  const [formThresholdValue, setFormThresholdValue] = useState<string>('5');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [thresholdsData, alertsData, productsData] = await Promise.all([
      fetchPriceThresholds(),
      fetchThresholdAlerts(),
      fetchProducts(),
    ]);
    if (thresholdsData) {
      setThresholds(thresholdsData as PriceThreshold[]);
      setDbConnected(true);
    }
    if (alertsData) setAlerts(alertsData as ThresholdAlert[]);
    if (productsData) setProducts(productsData as Product[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate() {
    const value = parseFloat(formThresholdValue);
    if (!formLabel.trim() || isNaN(value) || value <= 0) return;
    if (formTargetType === 'product' && !formProductId) return;
    if (formTargetType === 'category' && !formCategory) return;

    setSaving(true);
    const selectedProduct = products.find((p) => p.id === formProductId);
    const result = await createPriceThreshold({
      label: formLabel.trim(),
      target_type: formTargetType,
      product_id: formTargetType === 'product' ? formProductId : null,
      product_name: formTargetType === 'product' ? (selectedProduct?.name ?? null) : null,
      category: formTargetType === 'category' ? formCategory : null,
      threshold_type: formThresholdType,
      threshold_value: value,
    });
    if (result) {
      setThresholds((prev) => [result as PriceThreshold, ...prev]);
      setFormLabel('');
      setFormProductId('');
      setFormCategory('');
      setFormThresholdValue('5');
      setShowForm(false);
    }
    setSaving(false);
  }

  async function handleDelete(id: string) {
    await deletePriceThreshold(id);
    setThresholds((prev) => prev.filter((t) => t.id !== id));
  }

  async function handleToggle(id: string, current: boolean) {
    await togglePriceThreshold(id, !current);
    setThresholds((prev) => prev.map((t) => (t.id === id ? { ...t, active: !current } : t)));
  }

  async function handleDismiss(id: string) {
    await dismissThresholdAlert(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }

  const undismissedAlerts = alerts.filter((a) => !a.dismissed);
  const activeThresholds = thresholds.filter((t) => t.active);

  if (loading) {
    return (
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-64">
          <div className="flex items-center gap-3 text-muted-foreground">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-sm">Carregando alertas...</span>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-6 max-w-5xl mx-auto space-y-6 fade-in">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <BellRing size={22} className="text-primary" />
              <h1 className="page-title">Alertas de Preço</h1>
              {dbConnected && (
                <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                  <Database size={11} />
                  Supabase
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Configure limites de variação (% ou R$) por produto ou categoria. Notificações são
              geradas automaticamente durante as varreduras semanais.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadData} className="btn-secondary" title="Atualizar">
              <RefreshCw size={15} />
              Atualizar
            </button>
            <button
              aria-expanded={showForm}
              onClick={() => setShowForm((v) => !v)}
              className="btn-primary"
            >
              <Plus size={16} />
              Novo Limite
            </button>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-3 gap-4">
          <div className="card p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Bell size={18} className="text-primary" />
            </div>
            <div>
              <p className="metric-label">Limites Ativos</p>
              <p className="text-2xl font-bold text-foreground">{activeThresholds.length}</p>
            </div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0">
              <AlertTriangle size={18} className="text-danger" />
            </div>
            <div>
              <p className="metric-label">Alertas Pendentes</p>
              <p className="text-2xl font-bold text-danger">{undismissedAlerts.length}</p>
            </div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
              <TrendingUp size={18} className="text-muted-foreground" />
            </div>
            <div>
              <p className="metric-label">Total Configurados</p>
              <p className="text-2xl font-bold text-foreground">{thresholds.length}</p>
            </div>
          </div>
        </div>

        {/* New threshold form */}
        {showForm && (
          <div className="card p-5 border-primary/30 bg-primary/5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Plus size={16} className="text-primary" />
                Novo Limite de Variação
              </h2>
              <button
                onClick={() => setShowForm(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Label */}
              <div className="md:col-span-2">
                <label
                  htmlFor="alertas-preco-nome-do-alerta"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Nome do Alerta
                </label>
                <input
                  id="alertas-preco-nome-do-alerta"
                  type="text"
                  value={formLabel}
                  onChange={(e) => setFormLabel(e.target.value)}
                  placeholder="Ex: Arroz acima de 10%"
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>

              {/* Target type */}
              <div>
                <label
                  htmlFor="alertas-preco-monitorar-por"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Monitorar por
                </label>
                <div className="flex gap-2">
                  <button
                    aria-pressed={formTargetType === 'product'}
                    id="alertas-preco-monitorar-por"
                    onClick={() => setFormTargetType('product')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      formTargetType === 'product'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    <Package size={13} />
                    Produto
                  </button>
                  <button
                    aria-pressed={formTargetType === 'category'}
                    onClick={() => setFormTargetType('category')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      formTargetType === 'category'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    <Tag size={13} />
                    Categoria
                  </button>
                </div>
              </div>

              {/* Product or category selector */}
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  {formTargetType === 'product' ? 'Produto' : 'Categoria'}
                </label>
                {formTargetType === 'product' ? (
                  <select
                    aria-label="Produto do alerta"
                    value={formProductId}
                    onChange={(e) => setFormProductId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  >
                    <option value="">Selecione um produto...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="Categoria do alerta"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  >
                    <option value="">Selecione uma categoria...</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Threshold type */}
              <div>
                <label
                  htmlFor="alertas-preco-tipo-de-limite"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Tipo de Limite
                </label>
                <div className="flex gap-2">
                  <button
                    aria-pressed={formThresholdType === 'pct'}
                    id="alertas-preco-tipo-de-limite"
                    onClick={() => setFormThresholdType('pct')}
                    className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      formThresholdType === 'pct'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    % Percentual
                  </button>
                  <button
                    aria-pressed={formThresholdType === 'brl'}
                    onClick={() => setFormThresholdType('brl')}
                    className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      formThresholdType === 'brl'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    R$ Valor
                  </button>
                </div>
              </div>

              {/* Threshold value */}
              <div>
                <label
                  htmlFor="alertas-preco-valor-do-limite"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Valor do Limite
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">
                    {formThresholdType === 'pct' ? '%' : 'R$'}
                  </span>
                  <input
                    id="alertas-preco-valor-do-limite"
                    type="number"
                    min="0.01"
                    step={formThresholdType === 'pct' ? '0.5' : '0.10'}
                    value={formThresholdValue}
                    onChange={(e) => setFormThresholdValue(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {formThresholdType === 'pct'
                    ? 'Alerta quando o preço subir mais que este % em relação ao scan anterior'
                    : 'Alerta quando o preço subir mais que este valor em R$'}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setShowForm(false)} className="btn-secondary">
                Cancelar
              </button>
              <button onClick={handleCreate} disabled={saving} className="btn-primary">
                {saving ? (
                  <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                {saving ? 'Salvando...' : 'Criar Limite'}
              </button>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border">
          <button
            aria-pressed={activeTab === 'thresholds'}
            onClick={() => setActiveTab('thresholds')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'thresholds'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Limites Configurados
            <span className="ml-2 text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">
              {thresholds.length}
            </span>
          </button>
          <button
            aria-pressed={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'history'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Histórico de Alertas
            {undismissedAlerts.length > 0 && (
              <span className="text-xs bg-danger/10 text-danger px-1.5 py-0.5 rounded-full font-semibold">
                {undismissedAlerts.length}
              </span>
            )}
          </button>
        </div>

        {/* Thresholds list */}
        {activeTab === 'thresholds' && (
          <div className="space-y-3">
            {thresholds.length === 0 ? (
              <div className="card p-10 text-center">
                <Bell size={32} className="text-muted-foreground mx-auto mb-3 opacity-40" />
                <p className="text-sm font-medium text-foreground mb-1">
                  Nenhum limite configurado
                </p>
                <p className="text-xs text-muted-foreground mb-4">
                  Crie limites de variação para receber alertas automáticos durante as varreduras
                  semanais.
                </p>
                <button onClick={() => setShowForm(true)} className="btn-primary mx-auto">
                  <Plus size={15} />
                  Criar Primeiro Limite
                </button>
              </div>
            ) : (
              thresholds.map((t) => (
                <div
                  key={t.id}
                  className={`card p-4 flex items-center gap-4 transition-opacity ${
                    !t.active ? 'opacity-50' : ''
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                      t.target_type === 'product' ? 'bg-primary/10' : 'bg-accent/10'
                    }`}
                  >
                    {t.target_type === 'product' ? (
                      <Package size={18} className="text-primary" />
                    ) : (
                      <Tag size={18} className="text-accent" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-foreground truncate">{t.label}</p>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          t.target_type === 'product'
                            ? 'bg-primary/10 text-primary'
                            : 'bg-accent/10 text-accent'
                        }`}
                      >
                        {t.target_type === 'product' ? 'Produto' : 'Categoria'}
                      </span>
                      {!t.active && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                          Inativo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.target_type === 'product'
                        ? (t.product_name ?? 'Produto não encontrado')
                        : `Categoria: ${t.category}`}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-foreground">
                      {t.threshold_type === 'pct'
                        ? `+${t.threshold_value}%`
                        : `+R$ ${Number(t.threshold_value).toFixed(2)}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t.threshold_type === 'pct' ? 'variação %' : 'variação R$'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => handleToggle(t.id, t.active)}
                      className="text-muted-foreground hover:text-primary transition-colors"
                      title={t.active ? 'Desativar' : 'Ativar'}
                    >
                      {t.active ? (
                        <ToggleRight size={22} className="text-primary" />
                      ) : (
                        <ToggleLeft size={22} />
                      )}
                    </button>
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="text-muted-foreground hover:text-danger transition-colors"
                      title="Excluir"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Alert history */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {alerts.length === 0 ? (
              <div className="card p-10 text-center">
                <CheckCircle2 size={32} className="text-success mx-auto mb-3 opacity-60" />
                <p className="text-sm font-medium text-foreground mb-1">Nenhum alerta disparado</p>
                <p className="text-xs text-muted-foreground">
                  Os alertas aparecerão aqui quando os limites forem ultrapassados durante as
                  varreduras semanais.
                </p>
              </div>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className={`card p-4 flex items-start gap-4 ${
                    a.dismissed ? 'opacity-50' : 'border-danger/20 bg-danger/5'
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <AlertTriangle size={18} className="text-danger" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <p className="text-sm font-semibold text-foreground">{a.product_name}</p>
                      {a.chain_name && (
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                          {a.chain_name}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      {a.old_price !== null && (
                        <span className="text-xs text-muted-foreground">
                          De{' '}
                          <span className="font-medium text-foreground">
                            R$ {Number(a.old_price).toFixed(2)}
                          </span>
                        </span>
                      )}
                      <span className="text-xs text-danger font-semibold">
                        → R$ {Number(a.new_price).toFixed(2)}
                      </span>
                      {a.change_pct !== null && (
                        <span className="text-xs bg-danger/10 text-danger px-2 py-0.5 rounded-full font-semibold">
                          {formatSignedPct(Number(a.change_pct))}
                        </span>
                      )}
                      {a.change_brl !== null && (
                        <span className="text-xs bg-danger/10 text-danger px-2 py-0.5 rounded-full font-semibold">
                          +R$ {Number(a.change_brl).toFixed(2)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Limite:{' '}
                      {a.threshold_type === 'pct'
                        ? `${a.threshold_value}%`
                        : `R$ ${Number(a.threshold_value).toFixed(2)}`}
                      {' · '}
                      {new Date(a.triggered_at).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  {!a.dismissed && (
                    <button
                      onClick={() => handleDismiss(a.id)}
                      className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
                      title="Dispensar alerta"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
