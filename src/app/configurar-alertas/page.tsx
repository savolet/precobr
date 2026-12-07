'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  SlidersHorizontal,
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Package,
  Tag,
  ToggleLeft,
  ToggleRight,
  Bell,
  BellRing,
  Database,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import {
  fetchPriceThresholds,
  createPriceThreshold,
  deletePriceThreshold,
  togglePriceThreshold,
  fetchProducts,
} from '@/lib/services/dbService';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';

interface PriceThreshold {
  id: string;
  label: string;
  target_type: 'product' | 'category' | 'inflation';
  product_id: string | null;
  product_name: string | null;
  category: string | null;
  threshold_type: 'pct' | 'brl';
  threshold_value: number;
  active: boolean;
  created_at: string;
  updated_at?: string;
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

const SECTION_TYPES = [
  {
    key: 'product',
    label: 'Produto Específico',
    description: 'Monitora variação de preço em um produto individual',
    icon: <Package size={16} />,
    color: 'text-primary bg-primary/10',
  },
  {
    key: 'category',
    label: 'Categoria',
    description: 'Monitora variação média de preço em toda uma categoria',
    icon: <Tag size={16} />,
    color: 'text-accent bg-accent/10',
  },
  {
    key: 'inflation',
    label: 'Inflação Geral',
    description: 'Alerta quando a inflação semanal/mensal ultrapassa o limite',
    icon: <TrendingUp size={16} />,
    color: 'text-warning bg-warning/10',
  },
] as const;

async function updatePriceThreshold(
  id: string,
  updates: Partial<Omit<PriceThreshold, 'id' | 'created_at'>>
) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('price_thresholds')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) {
    console.info('updatePriceThreshold error:', error.message);
    return null;
  }
  return data;
}

export default function ConfigurarAlertasPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <ConfigurarAlertasContent />
      </RoleGuard>
    </AppLayout>
  );
}

function emptyForm() {
  return {
    label: '',
    target_type: 'product' as PriceThreshold['target_type'],
    product_id: '',
    category: '',
    threshold_type: 'pct' as 'pct' | 'brl',
    threshold_value: '5',
  };
}

function ConfigurarAlertasContent() {
  const [thresholds, setThresholds] = useState<PriceThreshold[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');

  // Expanded info
  const [expandedInfo, setExpandedInfo] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [thresholdsData, productsData] = await Promise.all([
      fetchPriceThresholds(),
      fetchProducts(),
    ]);
    if (thresholdsData) {
      setThresholds(thresholdsData as PriceThreshold[]);
      setDbConnected(true);
    }
    if (productsData) setProducts(productsData as Product[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreateForm(targetType?: PriceThreshold['target_type']) {
    setEditingId(null);
    setForm({ ...emptyForm(), target_type: targetType ?? 'product' });
    setFormError('');
    setShowForm(true);
  }

  function openEditForm(t: PriceThreshold) {
    setEditingId(t.id);
    setForm({
      label: t.label,
      target_type: t.target_type,
      product_id: t.product_id ?? '',
      category: t.category ?? '',
      threshold_type: t.threshold_type,
      threshold_value: String(t.threshold_value),
    });
    setFormError('');
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm());
    setFormError('');
  }

  function validateForm(): string {
    const value = parseFloat(form.threshold_value);
    if (!form.label.trim()) return 'Informe um nome para o alerta.';
    if (isNaN(value) || value <= 0) return 'Informe um valor de limite válido (maior que 0).';
    if (form.target_type === 'product' && !form.product_id) return 'Selecione um produto.';
    if (form.target_type === 'category' && !form.category) return 'Selecione uma categoria.';
    return '';
  }

  async function handleSave() {
    const err = validateForm();
    if (err) {
      setFormError(err);
      return;
    }
    setSaving(true);
    setFormError('');

    const value = parseFloat(form.threshold_value);
    const selectedProduct = products.find((p) => p.id === form.product_id);

    const payload = {
      label: form.label.trim(),
      target_type: form.target_type,
      product_id: form.target_type === 'product' ? form.product_id : null,
      product_name: form.target_type === 'product' ? (selectedProduct?.name ?? null) : null,
      category: form.target_type === 'category' ? form.category : null,
      threshold_type: form.threshold_type,
      threshold_value: value,
    };

    if (editingId) {
      const existing = thresholds.find((t) => t.id === editingId);
      const updated = await updatePriceThreshold(editingId, payload);
      if (updated) {
        setThresholds((prev) =>
          prev.map((t) => (t.id === editingId ? (updated as PriceThreshold) : t))
        );
        await logAuditEvent({
          action: 'threshold_updated',
          entity_type: 'price_threshold',
          entity_id: editingId,
          details: {
            label: payload.label,
            target_type: payload.target_type,
            threshold_value: payload.threshold_value,
            threshold_type: payload.threshold_type,
            previous_value: existing?.threshold_value,
          },
        });
        closeForm();
      } else {
        setFormError('Erro ao salvar. Tente novamente.');
      }
    } else {
      const result = await createPriceThreshold(payload);
      if (result) {
        setThresholds((prev) => [result as PriceThreshold, ...prev]);
        await logAuditEvent({
          action: 'threshold_created',
          entity_type: 'price_threshold',
          entity_id: (result as PriceThreshold).id,
          details: {
            label: payload.label,
            target_type: payload.target_type,
            threshold_value: payload.threshold_value,
            threshold_type: payload.threshold_type,
          },
        });
        closeForm();
      } else {
        setFormError('Erro ao criar alerta. Tente novamente.');
      }
    }
    setSaving(false);
  }

  async function handleDelete(id: string) {
    const target = thresholds.find((t) => t.id === id);
    await deletePriceThreshold(id);
    setThresholds((prev) => prev.filter((t) => t.id !== id));
    if (editingId === id) closeForm();
    await logAuditEvent({
      action: 'threshold_deleted',
      entity_type: 'price_threshold',
      entity_id: id,
      details: {
        label: target?.label,
        target_type: target?.target_type,
        threshold_value: target?.threshold_value,
      },
    });
  }

  async function handleToggle(id: string, current: boolean) {
    await togglePriceThreshold(id, !current);
    setThresholds((prev) => prev.map((t) => (t.id === id ? { ...t, active: !current } : t)));
    const target = thresholds.find((t) => t.id === id);
    await logAuditEvent({
      action: 'threshold_toggled',
      entity_type: 'price_threshold',
      entity_id: id,
      details: {
        label: target?.label,
        active: !current,
      },
    });
  }

  const byType = {
    product: thresholds.filter((t) => t.target_type === 'product'),
    category: thresholds.filter((t) => t.target_type === 'category'),
    inflation: thresholds.filter((t) => t.target_type === 'inflation'),
  };

  const activeCount = thresholds.filter((t) => t.active).length;

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando configurações...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <SlidersHorizontal size={22} className="text-primary" />
            <h1 className="page-title">Configurar Alertas</h1>
            {dbConnected && (
              <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                <Database size={11} />
                Supabase
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Defina limites de pico de preço, alertas de inflação e notificações por produto. Os
            alertas são disparados automaticamente durante as varreduras semanais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadData} className="btn-secondary" title="Atualizar">
            <RefreshCw size={15} />
            Atualizar
          </button>
          <button onClick={() => openCreateForm()} className="btn-primary">
            <Plus size={16} />
            Novo Alerta
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Bell size={16} className="text-primary" />
          </div>
          <div>
            <p className="metric-label">Ativos</p>
            <p className="text-xl font-bold text-foreground">{activeCount}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Package size={16} className="text-primary" />
          </div>
          <div>
            <p className="metric-label">Produtos</p>
            <p className="text-xl font-bold text-foreground">{byType.product.length}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
            <Tag size={16} className="text-accent" />
          </div>
          <div>
            <p className="metric-label">Categorias</p>
            <p className="text-xl font-bold text-foreground">{byType.category.length}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-warning/10 flex items-center justify-center flex-shrink-0">
            <TrendingUp size={16} className="text-warning" />
          </div>
          <div>
            <p className="metric-label">Inflação</p>
            <p className="text-xl font-bold text-foreground">{byType.inflation.length}</p>
          </div>
        </div>
      </div>

      {/* Info panel */}
      <div className="card p-4 border-border/60">
        <button
          aria-expanded={expandedInfo}
          onClick={() => setExpandedInfo((v) => !v)}
          className="w-full flex items-center justify-between text-sm font-medium text-foreground"
        >
          <span className="flex items-center gap-2">
            <Info size={15} className="text-primary" />
            Como funcionam os alertas?
          </span>
          {expandedInfo ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        {expandedInfo && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-border">
            {SECTION_TYPES.map((s) => (
              <div key={s.key} className="flex gap-3">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${s.color}`}
                >
                  {s.icon}
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">{s.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{s.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Form */}
      {showForm && (
        <div className="card p-5 border-primary/30 bg-primary/5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              {editingId ? (
                <Pencil size={15} className="text-primary" />
              ) : (
                <Plus size={15} className="text-primary" />
              )}
              {editingId ? 'Editar Alerta' : 'Novo Alerta de Preço'}
            </h2>
            <button
              onClick={closeForm}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Label */}
            <div className="md:col-span-2">
              <label
                htmlFor="configurar-alertas-nome-do-alerta"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Nome do Alerta <span className="text-danger">*</span>
              </label>
              <input
                id="configurar-alertas-nome-do-alerta"
                type="text"
                value={form.label}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                placeholder="Ex: Arroz acima de 10%, Inflação mensal crítica..."
                className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            {/* Target type */}
            <div className="md:col-span-2">
              <label
                htmlFor="configurar-alertas-tipo-de-monitoramento"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Tipo de Monitoramento <span className="text-danger">*</span>
              </label>
              <div className="flex gap-2 flex-wrap">
                {SECTION_TYPES.map((s) => (
                  <button
                    id="configurar-alertas-tipo-de-monitoramento"
                    key={s.key}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        target_type: s.key as PriceThreshold['target_type'],
                        product_id: '',
                        category: '',
                      }))
                    }
                    className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      form.target_type === s.key
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    {s.icon}
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Product selector */}
            {form.target_type === 'product' && (
              <div>
                <label
                  htmlFor="configurar-alertas-produto"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Produto <span className="text-danger">*</span>
                </label>
                <select
                  id="configurar-alertas-produto"
                  value={form.product_id}
                  onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="">Selecione um produto...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Category selector */}
            {form.target_type === 'category' && (
              <div>
                <label
                  htmlFor="configurar-alertas-categoria"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Categoria <span className="text-danger">*</span>
                </label>
                <select
                  id="configurar-alertas-categoria"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="">Selecione uma categoria...</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Inflation note */}
            {form.target_type === 'inflation' && (
              <div className="flex items-start gap-2 p-3 bg-warning/5 border border-warning/20 rounded-lg">
                <TrendingUp size={14} className="text-warning mt-0.5 flex-shrink-0" />
                <p className="text-xs text-muted-foreground">
                  O alerta de inflação geral monitora a variação média de preços de todos os
                  produtos rastreados. Configure o limite percentual abaixo.
                </p>
              </div>
            )}

            {/* Threshold type */}
            <div>
              <label
                htmlFor="configurar-alertas-tipo-de-limite"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Tipo de Limite
              </label>
              <div className="flex gap-2">
                <button
                  id="configurar-alertas-tipo-de-limite"
                  onClick={() => setForm((f) => ({ ...f, threshold_type: 'pct' }))}
                  className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    form.threshold_type === 'pct'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                  }`}
                >
                  % Percentual
                </button>
                {form.target_type !== 'inflation' && (
                  <button
                    onClick={() => setForm((f) => ({ ...f, threshold_type: 'brl' }))}
                    className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      form.threshold_type === 'brl'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    R$ Valor
                  </button>
                )}
              </div>
            </div>

            {/* Threshold value */}
            <div>
              <label
                htmlFor="configurar-alertas-valor-do-limite"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Valor do Limite <span className="text-danger">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">
                  {form.threshold_type === 'pct' ? '%' : 'R$'}
                </span>
                <input
                  id="configurar-alertas-valor-do-limite"
                  type="number"
                  min="0.01"
                  step={form.threshold_type === 'pct' ? '0.5' : '0.10'}
                  value={form.threshold_value}
                  onChange={(e) => setForm((f) => ({ ...f, threshold_value: e.target.value }))}
                  className="w-full pl-8 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {form.threshold_type === 'pct'
                  ? 'Alerta quando o preço subir mais que este % em relação ao scan anterior'
                  : 'Alerta quando o preço subir mais que este valor em R$'}
              </p>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-3 flex items-center gap-2 text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg px-3 py-2"
            >
              <AlertTriangle size={13} />
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 mt-4">
            <button onClick={closeForm} className="btn-secondary">
              Cancelar
            </button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? (
                <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
              ) : editingId ? (
                <Save size={15} />
              ) : (
                <CheckCircle2 size={15} />
              )}
              {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Alerta'}
            </button>
          </div>
        </div>
      )}

      {/* Sections */}
      {thresholds.length === 0 ? (
        <div className="card p-12 text-center">
          <BellRing size={36} className="text-muted-foreground mx-auto mb-3 opacity-30" />
          <p className="text-sm font-semibold text-foreground mb-1">Nenhum alerta configurado</p>
          <p className="text-xs text-muted-foreground mb-5 max-w-sm mx-auto">
            Configure limites de pico de preço, alertas de inflação e notificações por produto para
            receber alertas automáticos durante as varreduras semanais.
          </p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {SECTION_TYPES.map((s) => (
              <button
                key={s.key}
                onClick={() => openCreateForm(s.key as PriceThreshold['target_type'])}
                className="btn-secondary text-xs"
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {SECTION_TYPES.map((section) => {
            const items = byType[section.key as keyof typeof byType];
            return (
              <div key={section.key}>
                {/* Section header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${section.color}`}
                    >
                      {section.icon}
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">{section.label}</h2>
                      <p className="text-xs text-muted-foreground">{section.description}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => openCreateForm(section.key as PriceThreshold['target_type'])}
                    className="btn-secondary text-xs"
                  >
                    <Plus size={13} />
                    Adicionar
                  </button>
                </div>

                {items.length === 0 ? (
                  <div className="card p-5 text-center border-dashed">
                    <p className="text-xs text-muted-foreground">
                      Nenhum alerta de {section.label.toLowerCase()} configurado.{' '}
                      <button
                        onClick={() => openCreateForm(section.key as PriceThreshold['target_type'])}
                        className="text-primary hover:underline"
                      >
                        Criar agora
                      </button>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {items.map((t) => (
                      <ThresholdRow
                        key={t.id}
                        threshold={t}
                        isEditing={editingId === t.id}
                        onEdit={() => openEditForm(t)}
                        onDelete={() => handleDelete(t.id)}
                        onToggle={() => handleToggle(t.id, t.active)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ThresholdRowProps {
  threshold: PriceThreshold;
  isEditing: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
}

function ThresholdRow({ threshold: t, isEditing, onEdit, onDelete, onToggle }: ThresholdRowProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const typeConfig = SECTION_TYPES.find((s) => s.key === t.target_type);

  return (
    <div
      className={`card p-4 flex items-center gap-4 transition-all ${
        !t.active ? 'opacity-50' : ''
      } ${isEditing ? 'ring-2 ring-primary/40' : ''}`}
    >
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${typeConfig?.color ?? 'bg-muted text-muted-foreground'}`}
      >
        {typeConfig?.icon}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-foreground truncate">{t.label}</p>
          {!t.active && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
              Inativo
            </span>
          )}
          {isEditing && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              Editando
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t.target_type === 'product' && (t.product_name ?? 'Produto não encontrado')}
          {t.target_type === 'category' && `Categoria: ${t.category}`}
          {t.target_type === 'inflation' && 'Inflação geral de todos os produtos rastreados'}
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

      <div className="flex items-center gap-1 flex-shrink-0">
        {/* Toggle */}
        <button
          onClick={onToggle}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
          title={t.active ? 'Desativar' : 'Ativar'}
        >
          {t.active ? <ToggleRight size={20} className="text-primary" /> : <ToggleLeft size={20} />}
        </button>

        {/* Edit */}
        <button
          onClick={onEdit}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
          title="Editar"
        >
          <Pencil size={15} />
        </button>

        {/* Delete */}
        {confirmDelete ? (
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                onDelete();
                setConfirmDelete(false);
              }}
              className="px-2 py-1 text-xs font-medium bg-danger text-white rounded-lg hover:bg-danger/90 transition-colors"
            >
              Confirmar
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-2 py-1 text-xs font-medium bg-muted text-muted-foreground rounded-lg hover:bg-muted/80 transition-colors"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-danger hover:bg-danger/10 transition-colors"
            title="Excluir"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
