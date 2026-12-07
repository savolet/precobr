'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  ShoppingCart,
  ToggleLeft,
  ToggleRight,
  Plus,
  Play,
  Save,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronDown,
  Package,
  Loader2,
  Database,
  Settings2,
  RefreshCw,
  X,
  Check,
  Scan,
  Shield,
} from 'lucide-react';
import {
  fetchChains,
  updateChainEnabled,
  fetchScanConfig,
  saveScanConfig,
  insertManualProduct,
  fetchProducts,
  updateSubscriptionGateStatus,
} from '@/lib/services/dbService';
import { logAuditEvent } from '@/lib/auditLogger';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { runGlobalScan, type GlobalScanSummary } from '@/lib/services/globalScan';
import GlobalScanReportPanel from '@/components/GlobalScanReportPanel';

// ── Types ─────────────────────────────────────────────────────
interface ChainRow {
  id: string;
  name: string;
  short_name: string;
  color: string;
  enabled: boolean;
  stores: number;
  scan_status: 'success' | 'warning' | 'error';
  coverage_rate: number;
  last_scan: string | null;
}

interface ProductRow {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  ean: string | null;
  unit: string | null;
  avg_price: number | null;
}

interface NewProductForm {
  name: string;
  brand: string;
  category: string;
  ean: string;
  unit: string;
  avg_price: string;
}

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const HOURS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);

const CATEGORIES = [
  'Grãos e Cereais',
  'Carnes e Aves',
  'Laticínios',
  'Hortifruti',
  'Bebidas',
  'Limpeza',
  'Higiene',
  'Padaria',
  'Congelados',
  'Outros',
];

function StatusDot({ status }: { status: 'success' | 'warning' | 'error' }) {
  const cls =
    status === 'success' ? 'bg-success' : status === 'warning' ? 'bg-warning' : 'bg-danger';
  return <span className={`inline-block w-2 h-2 rounded-full ${cls} flex-shrink-0`} />;
}

// ── Page wrapper ──────────────────────────────────────────────
export default function AdminGerenciarPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <AdminGerenciarContent />
      </RoleGuard>
    </AppLayout>
  );
}

// ── Main content ──────────────────────────────────────────────
function AdminGerenciarContent() {
  const { isMasterAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<'chains' | 'products' | 'schedule' | 'access'>(
    'chains'
  );
  const [loading, setLoading] = useState(true);

  // Chains state
  const [chains, setChains] = useState<ChainRow[]>([]);
  const [togglingChain, setTogglingChain] = useState<string | null>(null);

  // Products state
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [addSuccess, setAddSuccess] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [newProduct, setNewProduct] = useState<NewProductForm>({
    name: '',
    brand: '',
    category: '',
    ean: '',
    unit: '',
    avg_price: '',
  });

  // Schedule state
  const [scanDay, setScanDay] = useState(3);
  const [scanHour, setScanHour] = useState(2);
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [retryOnError, setRetryOnError] = useState(true);
  const [notifyOnComplete, setNotifyOnComplete] = useState(true);
  const [showDayDropdown, setShowDayDropdown] = useState(false);
  const [showHourDropdown, setShowHourDropdown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<'success' | 'error' | null>(null);

  // Subscriber gate state
  const [acceptNewSubscribers, setAcceptNewSubscribers] = useState(false);
  const [togglingGate, setTogglingGate] = useState(false);
  const [gateSaved, setGateSaved] = useState(false);

  // Varredura completa state
  const [varreduraRunning, setVarreduraRunning] = useState(false);
  const [varreduraResult, setVarreduraResult] = useState<'success' | 'error' | null>(null);
  const [varreduraInfo, setVarreduraInfo] = useState<{ estimatedMinutes: number } | null>(null);
  const [lastScanSummary, setLastScanSummary] = useState<GlobalScanSummary | null>(null);

  // Scan progress state
  const [scanProgress, setScanProgress] = useState<{
    status: string;
    completed_chunks: number;
    total_chunks: number;
    started_at: string | null;
    completed_at: string | null;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [chainsData, configData, productsData] = await Promise.all([
      fetchChains(),
      fetchScanConfig(),
      fetchProducts(50),
    ]);
    if (chainsData) setChains(chainsData as ChainRow[]);
    if (configData) {
      setScanDay(configData.scan_day ?? 3);
      setScanHour(configData.scan_hour ?? 2);
      setMaxConcurrent(configData.max_concurrent ?? 3);
      setRetryOnError(configData.retry_on_error ?? true);
      setNotifyOnComplete(configData.notify_on_complete ?? true);
      setAcceptNewSubscribers(configData.accept_new_subscribers ?? false);
    }
    if (productsData) setProducts(productsData as ProductRow[]);
    setLoading(false);
  }, []);

  // Poll scan progress
  const fetchScanProgress = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('scan_progress')
        .select('status, completed_chunks, total_chunks, started_at, completed_at')
        .eq('scan_id', 'latest')
        .single();
      if (data) setScanProgress(data);
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    loadData();
    fetchScanProgress();
  }, [loadData, fetchScanProgress]);

  // Poll every 30s when scan is running
  useEffect(() => {
    if (scanProgress?.status !== 'running') return;
    const interval = setInterval(fetchScanProgress, 30000);
    return () => clearInterval(interval);
  }, [scanProgress?.status, fetchScanProgress]);

  // ── Chain handlers ────────────────────────────────────────
  async function handleToggleChain(id: string) {
    const chain = chains.find((c) => c.id === id);
    if (!chain) return;
    setTogglingChain(id);
    const newEnabled = !chain.enabled;
    setChains((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: newEnabled } : c)));
    await updateChainEnabled(id, newEnabled);
    await logAuditEvent({
      action: 'chain_toggled',
      entity_type: 'supermarket_chain',
      entity_id: id,
      details: { chain_name: chain.name, enabled: newEnabled },
    });
    setTogglingChain(null);
  }

  function toggleAllChains(val: boolean) {
    chains.forEach((c) => {
      if (c.enabled !== val) updateChainEnabled(c.id, val);
    });
    setChains((prev) => prev.map((c) => ({ ...c, enabled: val })));
  }

  // ── Product handlers ──────────────────────────────────────
  async function handleAddProduct() {
    if (!newProduct.name.trim()) return;
    setAddingProduct(true);
    const result = await insertManualProduct({
      name: newProduct.name.trim(),
      brand: newProduct.brand.trim() || null,
      category: newProduct.category || null,
      ean: newProduct.ean.trim() || null,
      unit: newProduct.unit.trim() || null,
      avg_price: newProduct.avg_price ? parseFloat(newProduct.avg_price) : null,
    });
    if (result) {
      setProducts((prev) => [result as ProductRow, ...prev]);
      await logAuditEvent({
        action: 'product_added',
        entity_type: 'product',
        entity_id: (result as ProductRow).id,
        details: {
          product_name: newProduct.name.trim(),
          ean: newProduct.ean.trim() || null,
          category: newProduct.category || null,
          brand: newProduct.brand.trim() || null,
        },
      });
      setNewProduct({ name: '', brand: '', category: '', ean: '', unit: '', avg_price: '' });
      setShowAddForm(false);
      setAddSuccess(true);
      setTimeout(() => setAddSuccess(false), 3000);
    }
    setAddingProduct(false);
  }

  // ── Schedule handlers ─────────────────────────────────────
  async function handleSaveSchedule() {
    setSaving(true);
    const ok = await saveScanConfig({
      scan_day: scanDay,
      scan_hour: scanHour,
      max_concurrent: maxConcurrent,
      retry_on_error: retryOnError,
      notify_on_complete: notifyOnComplete,
      sms_alerts_enabled: false,
    });
    setSaving(false);
    if (ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  }

  async function handleRunNow() {
    setRunning(true);
    setRunResult(null);
    await logAuditEvent({
      action: 'scan_triggered',
      entity_type: 'scan_run',
      details: { mode: 'manual' },
    });
    try {
      const res = await fetch('/api/trigger-scan', { method: 'POST' });
      const ok = res.ok;
      setRunResult(ok ? 'success' : 'error');
      await logAuditEvent({
        action: 'scan_completed',
        entity_type: 'scan_run',
        details: { status: ok ? 'success' : 'error', mode: 'manual' },
      });
    } catch {
      setRunResult('error');
      await logAuditEvent({
        action: 'scan_completed',
        entity_type: 'scan_run',
        details: { status: 'error', mode: 'manual' },
      });
    }
    setRunning(false);
    setTimeout(() => setRunResult(null), 5000);
  }

  async function handleToggleSubscriberGate() {
    setTogglingGate(true);
    const newValue = !acceptNewSubscribers;
    setAcceptNewSubscribers(newValue);
    const ok = await updateSubscriptionGateStatus(newValue);
    if (ok) {
      await logAuditEvent({
        action: 'subscriber_gate_toggled',
        entity_type: 'scan_config',
        entity_id: '1',
        details: { accept_new_subscribers: newValue },
      });
      setGateSaved(true);
      setTimeout(() => setGateSaved(false), 3000);
    } else {
      // revert on failure
      setAcceptNewSubscribers(!newValue);
    }
    setTogglingGate(false);
  }

  async function handleVarreduraCompleta() {
    setVarreduraRunning(true);
    setVarreduraResult(null);
    setVarreduraInfo(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setVarreduraResult('error');
        setVarreduraRunning(false);
        return;
      }

      const res = await fetch('/api/trigger-full-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        setVarreduraResult('success');
        setVarreduraInfo({ estimatedMinutes: 15 });
        setScanProgress({
          status: 'running',
          completed_chunks: 0,
          total_chunks: 10,
          started_at: new Date().toISOString(),
          completed_at: null,
        });
        await logAuditEvent({
          action: 'full_scan_triggered',
          entity_type: 'scan_run',
          details: { mode: 'full_varredura', total_chunks: 10 },
        });
        // Run every chunk from the browser, one after another, awaiting each real response
        const summary = await runGlobalScan({
          onProgress: (done, total) =>
            setScanProgress((prev) => ({
              status: 'running',
              completed_chunks: done,
              total_chunks: total,
              started_at: prev?.started_at ?? new Date().toISOString(),
              completed_at: null,
            })),
        });
        setScanProgress({
          status: summary.ok ? 'completed' : summary.cancelled ? 'cancelled' : 'error',
          completed_chunks: summary.completedChunks,
          total_chunks: summary.totalChunks,
          started_at: null,
          completed_at: new Date().toISOString(),
        });
        setVarreduraResult(summary.ok ? 'success' : 'error');
        setLastScanSummary(summary);
        setVarreduraInfo(null);
        await fetchScanProgress();
      } else {
        setVarreduraResult('error');
      }
    } catch {
      setVarreduraResult('error');
    }
    setVarreduraRunning(false);
    setTimeout(() => {
      setVarreduraResult(null);
      setVarreduraInfo(null);
    }, 30000);
  }

  const enabledCount = chains.filter((c) => c.enabled).length;
  const filteredProducts = products.filter(
    (p) =>
      !productSearch ||
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      (p.ean && p.ean.includes(productSearch)) ||
      (p.category && p.category.toLowerCase().includes(productSearch.toLowerCase()))
  );

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 size={18} className="animate-spin text-primary" />
          <span className="text-sm">Carregando painel administrativo...</span>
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
            <Settings2 size={22} className="text-primary" />
            <h1 className="page-title">Painel Administrativo</h1>
            <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
              <Database size={11} />
              Supabase
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Gerencie redes, adicione produtos manualmente e configure agendamentos de varredura.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-muted rounded-xl w-fit flex-wrap">
        {(
          [
            { key: 'chains', label: 'Redes', icon: <ShoppingCart size={15} /> },
            { key: 'products', label: 'Produtos', icon: <Package size={15} /> },
            { key: 'schedule', label: 'Agendamento', icon: <Clock size={15} /> },
            { key: 'access', label: 'Acesso', icon: <ToggleRight size={15} /> },
          ] as const
        ).map((tab) => (
          <button
            aria-pressed={activeTab === tab.key}
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab.key
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── TAB: Chains ─────────────────────────────────────── */}
      {activeTab === 'chains' && (
        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <ShoppingCart size={16} className="text-primary" />
                <h2 className="section-header text-base">Redes de Supermercado</h2>
                <span className="badge-neutral text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {enabledCount} de {chains.length} ativas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleAllChains(true)}
                  className="btn-ghost text-xs py-1.5 px-3"
                >
                  Ativar todas
                </button>
                <button
                  onClick={() => toggleAllChains(false)}
                  className="btn-ghost text-xs py-1.5 px-3"
                >
                  Desativar todas
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {chains.map((chain) => (
                <div
                  key={chain.id}
                  className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all duration-150 ${
                    chain.enabled
                      ? 'border-border bg-card'
                      : 'border-border/40 bg-muted/30 opacity-60'
                  }`}
                >
                  <div
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: chain.color }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-foreground truncate">
                        {chain.name}
                      </span>
                      <StatusDot status={chain.scan_status} />
                      {chain.scan_status === 'error' && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full bg-danger/10 text-danger">
                          Erro recente
                        </span>
                      )}
                      {chain.scan_status === 'warning' && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full bg-warning/10 text-warning">
                          Cobertura baixa
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-xs text-muted-foreground">{chain.stores} lojas</span>
                      <span className="text-xs text-muted-foreground">
                        Cobertura: {chain.coverage_rate}%
                      </span>
                      {chain.last_scan && (
                        <span className="text-xs text-muted-foreground">
                          Último scan: {new Date(chain.last_scan).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Coverage bar */}
                  <div className="hidden sm:flex flex-col items-end gap-1 w-20 flex-shrink-0">
                    <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${chain.coverage_rate}%`,
                          backgroundColor:
                            chain.coverage_rate >= 90
                              ? 'var(--success)'
                              : chain.coverage_rate >= 70
                                ? 'var(--warning)'
                                : 'var(--danger)',
                        }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {chain.coverage_rate}%
                    </span>
                  </div>

                  <button
                    onClick={() => handleToggleChain(chain.id)}
                    disabled={togglingChain === chain.id}
                    className={`flex-shrink-0 transition-colors ${
                      chain.enabled ? 'text-primary' : 'text-muted-foreground'
                    } disabled:opacity-50`}
                    aria-label={`${chain.enabled ? 'Desativar' : 'Ativar'} ${chain.name}`}
                  >
                    {togglingChain === chain.id ? (
                      <Loader2 size={24} className="animate-spin" />
                    ) : chain.enabled ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} />
                    )}
                  </button>
                </div>
              ))}
            </div>

            {chains.length === 0 && (
              <div className="flex items-center gap-2 p-4 rounded-xl bg-muted/50 text-muted-foreground text-sm">
                <AlertCircle size={16} />
                Nenhuma rede encontrada no banco de dados.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB: Products ────────────────────────────────────── */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          {/* Add product form */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Package size={16} className="text-primary" />
                <h2 className="section-header text-base">Adicionar Produto Manualmente</h2>
              </div>
              {addSuccess && (
                <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-1 rounded-full border border-success/20">
                  <Check size={12} />
                  Produto adicionado!
                </span>
              )}
              <button
                aria-expanded={showAddForm}
                onClick={() => setShowAddForm((v) => !v)}
                className={`btn-ghost text-sm py-1.5 px-3 flex items-center gap-1.5 ${showAddForm ? 'text-danger' : 'text-primary'}`}
              >
                {showAddForm ? <X size={15} /> : <Plus size={15} />}
                {showAddForm ? 'Cancelar' : 'Novo Produto'}
              </button>
            </div>

            {showAddForm && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-nome-do-produto" className="metric-label">
                      Nome do produto <span className="text-danger">*</span>
                    </label>
                    <input
                      id="gerenciar-nome-do-produto"
                      type="text"
                      placeholder="Ex: Arroz Branco 5kg"
                      value={newProduct.name}
                      onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
                      className="input-base text-sm w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-marca" className="metric-label">
                      Marca
                    </label>
                    <input
                      id="gerenciar-marca"
                      type="text"
                      placeholder="Ex: Camil"
                      value={newProduct.brand}
                      onChange={(e) => setNewProduct((p) => ({ ...p, brand: e.target.value }))}
                      className="input-base text-sm w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-categoria" className="metric-label">
                      Categoria
                    </label>
                    <select
                      id="gerenciar-categoria"
                      value={newProduct.category}
                      onChange={(e) => setNewProduct((p) => ({ ...p, category: e.target.value }))}
                      className="input-base text-sm w-full"
                    >
                      <option value="">Selecionar categoria</option>
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-ean-codigo-de-barras" className="metric-label">
                      EAN / Código de barras
                    </label>
                    <input
                      id="gerenciar-ean-codigo-de-barras"
                      type="text"
                      placeholder="Ex: 7891234567890"
                      value={newProduct.ean}
                      onChange={(e) => setNewProduct((p) => ({ ...p, ean: e.target.value }))}
                      className="input-base text-sm w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-unidade" className="metric-label">
                      Unidade
                    </label>
                    <input
                      id="gerenciar-unidade"
                      type="text"
                      placeholder="Ex: kg, L, un"
                      value={newProduct.unit}
                      onChange={(e) => setNewProduct((p) => ({ ...p, unit: e.target.value }))}
                      className="input-base text-sm w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gerenciar-preco-medio-r" className="metric-label">
                      Preço médio (R$)
                    </label>
                    <input
                      id="gerenciar-preco-medio-r"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Ex: 12.90"
                      value={newProduct.avg_price}
                      onChange={(e) => setNewProduct((p) => ({ ...p, avg_price: e.target.value }))}
                      className="input-base text-sm w-full"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    onClick={handleAddProduct}
                    disabled={addingProduct || !newProduct.name.trim()}
                    className="btn-primary disabled:opacity-50 flex items-center gap-2"
                  >
                    {addingProduct ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Plus size={15} />
                    )}
                    {addingProduct ? 'Adicionando...' : 'Adicionar Produto'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Product list */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Database size={16} className="text-primary" />
                <h2 className="section-header text-base">Catálogo de Produtos</h2>
                <span className="badge-neutral text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {products.length} produtos
                </span>
              </div>
              <input
                aria-label="Buscar por nome, EAN ou categoria"
                type="text"
                placeholder="Buscar por nome, EAN ou categoria..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="input-base text-sm w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="text-left py-2 px-3 metric-label font-semibold">
                      Produto
                    </th>
                    <th
                      scope="col"
                      className="text-left py-2 px-3 metric-label font-semibold hidden sm:table-cell"
                    >
                      Categoria
                    </th>
                    <th
                      scope="col"
                      className="text-left py-2 px-3 metric-label font-semibold hidden md:table-cell"
                    >
                      EAN
                    </th>
                    <th scope="col" className="text-right py-2 px-3 metric-label font-semibold">
                      Preço médio
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => (
                    <tr
                      key={product.id}
                      className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <div>
                          <p className="font-medium text-foreground truncate max-w-[200px]">
                            {product.name}
                          </p>
                          {product.brand && (
                            <p className="text-xs text-muted-foreground">{product.brand}</p>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground hidden sm:table-cell">
                        {product.category ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground font-mono text-xs hidden md:table-cell">
                        {product.ean ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-foreground tabular-nums">
                        {product.avg_price != null
                          ? `R$ ${Number(product.avg_price).toFixed(2)}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredProducts.length === 0 && (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  {productSearch
                    ? 'Nenhum produto encontrado para a busca.'
                    : 'Nenhum produto no catálogo.'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: Schedule ────────────────────────────────────── */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Schedule config */}
          <div className="space-y-4">
            <div className="card p-5 space-y-5">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-primary" />
                <h2 className="section-header text-base">Frequência Semanal</h2>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gerenciar-dia-da-semana" className="metric-label">
                  Dia da semana
                </label>
                <div className="relative">
                  <button
                    id="gerenciar-dia-da-semana"
                    onClick={() => {
                      setShowDayDropdown((v) => !v);
                      setShowHourDropdown(false);
                    }}
                    className="input-base flex items-center justify-between cursor-pointer w-full"
                  >
                    <span className="text-foreground">{WEEKDAYS[scanDay]}</span>
                    <ChevronDown size={14} className="text-muted-foreground" />
                  </button>
                  {showDayDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-xl shadow-lg z-20 overflow-hidden">
                      {WEEKDAYS.map((day, idx) => (
                        <button
                          key={day}
                          onClick={() => {
                            setScanDay(idx);
                            setShowDayDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                            idx === scanDay
                              ? 'bg-primary/10 text-primary font-semibold'
                              : 'text-foreground hover:bg-muted'
                          }`}
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gerenciar-horario-de-inicio" className="metric-label">
                  Horário de início
                </label>
                <div className="relative">
                  <button
                    id="gerenciar-horario-de-inicio"
                    onClick={() => {
                      setShowHourDropdown((v) => !v);
                      setShowDayDropdown(false);
                    }}
                    className="input-base flex items-center justify-between cursor-pointer w-full"
                  >
                    <span className="text-foreground">{HOURS[scanHour]}</span>
                    <ChevronDown size={14} className="text-muted-foreground" />
                  </button>
                  {showHourDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-xl shadow-lg z-20 overflow-hidden max-h-48 overflow-y-auto">
                      {HOURS.map((h, idx) => (
                        <button
                          key={h}
                          onClick={() => {
                            setScanHour(idx);
                            setShowHourDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                            idx === scanHour
                              ? 'bg-primary/10 text-primary font-semibold'
                              : 'text-foreground hover:bg-muted'
                          }`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="gerenciar-varreduras-simultaneas" className="metric-label">
                    Varreduras simultâneas
                  </label>
                  <span className="text-sm font-bold text-primary tabular-nums">
                    {maxConcurrent}
                  </span>
                </div>
                <input
                  id="gerenciar-varreduras-simultaneas"
                  type="range"
                  min={1}
                  max={5}
                  value={maxConcurrent}
                  onChange={(e) => setMaxConcurrent(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>1 (lento)</span>
                  <span>5 (rápido)</span>
                </div>
              </div>

              {/* Options */}
              <div className="border-t border-border pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">Retentar em erro</p>
                    <p className="text-xs text-muted-foreground">Até 3 tentativas por rede</p>
                  </div>
                  <button
                    aria-pressed={retryOnError}
                    onClick={() => setRetryOnError((v) => !v)}
                    className="text-primary transition-colors"
                  >
                    {retryOnError ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-muted-foreground" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">Notificar ao concluir</p>
                    <p className="text-xs text-muted-foreground">Alerta no painel ao finalizar</p>
                  </div>
                  <button
                    aria-pressed={notifyOnComplete}
                    onClick={() => setNotifyOnComplete((v) => !v)}
                    className="text-primary transition-colors"
                  >
                    {notifyOnComplete ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-muted-foreground" />
                    )}
                  </button>
                </div>
              </div>

              <button
                onClick={handleSaveSchedule}
                disabled={saving}
                className={`btn-primary w-full transition-all ${saved ? 'bg-success' : ''}`}
              >
                {saved ? <CheckCircle2 size={16} /> : <Save size={16} />}
                {saving ? 'Salvando...' : saved ? 'Configurações salvas!' : 'Salvar Configurações'}
              </button>
            </div>
          </div>

          {/* Run now panel */}
          <div className="space-y-4">
            <div className="card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <RefreshCw size={16} className="text-primary" />
                <h2 className="section-header text-base">Executar Varredura</h2>
              </div>

              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-card rounded-lg p-3 border border-border">
                    <p className="metric-label mb-1">Redes ativas</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums">
                      {enabledCount}
                      <span className="text-sm font-normal text-muted-foreground">
                        /{chains.length}
                      </span>
                    </p>
                  </div>
                  <div className="bg-card rounded-lg p-3 border border-border">
                    <p className="metric-label mb-1">Próxima varredura</p>
                    <p className="text-sm font-semibold text-foreground">
                      {WEEKDAYS[scanDay]} às {HOURS[scanHour]}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleRunNow}
                  disabled={running || enabledCount === 0 || !isMasterAdmin}
                  className="btn-primary w-full py-3 text-base font-semibold disabled:opacity-50 transition-all"
                >
                  {running ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Iniciando varredura...
                    </>
                  ) : (
                    <>
                      <Play size={18} />
                      Executar Varredura Agora
                    </>
                  )}
                </button>

                {runResult === 'success' && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-success/10 border border-success/20 text-success text-sm">
                    <CheckCircle2 size={16} />
                    Varredura iniciada com sucesso!
                  </div>
                )}
                {runResult === 'error' && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
                    <AlertCircle size={16} />
                    Erro ao iniciar varredura. Verifique os logs.
                  </div>
                )}
                {enabledCount === 0 && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/10 border border-warning/20 text-warning text-sm">
                    <AlertCircle size={16} />
                    Ative ao menos uma rede para executar a varredura.
                  </div>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                A varredura manual inicia imediatamente, independente do agendamento semanal. Os
                resultados aparecerão na Linha do Tempo de Varreduras.
              </p>
            </div>

            {/* Varredura Completa panel — master_admin only */}
            {isMasterAdmin && (
              <div className="card p-5 space-y-4 border-2 border-primary/30">
                <div className="flex items-center gap-2">
                  <Scan size={16} className="text-primary" />
                  <h2 className="section-header text-base">Varredura Completa</h2>
                  <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-medium">
                    <Shield size={10} />
                    Master Admin
                  </span>
                </div>

                <p className="text-sm text-muted-foreground">
                  Varre <strong>todos os produtos</strong> de <strong>todas as redes</strong> em 10
                  lotes de 10%, com intervalo de 5 minutos entre cada lote. Tempo estimado: ~45
                  minutos.
                </p>

                {/* Scan progress display */}
                {scanProgress && scanProgress.status !== 'idle' && (
                  <div
                    className={`p-4 rounded-xl border space-y-3 ${
                      scanProgress.status === 'running'
                        ? 'bg-primary/5 border-primary/20'
                        : scanProgress.status === 'completed'
                          ? 'bg-success/5 border-success/20'
                          : 'bg-danger/5 border-danger/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {scanProgress.status === 'running' && (
                          <Loader2 size={14} className="animate-spin text-primary" />
                        )}
                        {scanProgress.status === 'completed' && (
                          <CheckCircle2 size={14} className="text-success" />
                        )}
                        {scanProgress.status === 'error' && (
                          <AlertCircle size={14} className="text-danger" />
                        )}
                        <span
                          className={`text-sm font-semibold ${
                            scanProgress.status === 'running'
                              ? 'text-primary'
                              : scanProgress.status === 'completed'
                                ? 'text-success'
                                : 'text-danger'
                          }`}
                        >
                          {scanProgress.status === 'running'
                            ? 'Varredura em andamento'
                            : scanProgress.status === 'completed'
                              ? 'Varredura concluída'
                              : 'Erro na varredura'}
                        </span>
                      </div>
                      <span className="text-lg font-bold tabular-nums text-foreground">
                        {Math.round(
                          (scanProgress.completed_chunks / scanProgress.total_chunks) * 100
                        )}
                        %
                      </span>
                    </div>

                    {/* Progress bar */}
                    <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          scanProgress.status === 'completed'
                            ? 'bg-success'
                            : scanProgress.status === 'error'
                              ? 'bg-danger'
                              : 'bg-primary'
                        }`}
                        style={{
                          width: `${Math.round((scanProgress.completed_chunks / scanProgress.total_chunks) * 100)}%`,
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Lote {scanProgress.completed_chunks} de {scanProgress.total_chunks}
                      </span>
                      {scanProgress.started_at && (
                        <span>
                          Iniciado: {new Date(scanProgress.started_at).toLocaleTimeString('pt-BR')}
                        </span>
                      )}
                    </div>

                    {scanProgress.status === 'completed' && scanProgress.completed_at && (
                      <p className="text-xs text-success">
                        Concluído em: {new Date(scanProgress.completed_at).toLocaleString('pt-BR')}
                      </p>
                    )}
                  </div>
                )}

                {/* Info grid */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-muted rounded-lg p-2.5 text-center">
                    <p className="text-lg font-bold text-foreground">10</p>
                    <p className="text-xs text-muted-foreground">Lotes</p>
                  </div>
                  <div className="bg-muted rounded-lg p-2.5 text-center">
                    <p className="text-lg font-bold text-foreground">10%</p>
                    <p className="text-xs text-muted-foreground">por lote</p>
                  </div>
                  <div className="bg-muted rounded-lg p-2.5 text-center">
                    <p className="text-lg font-bold text-foreground">5 min</p>
                    <p className="text-xs text-muted-foreground">intervalo</p>
                  </div>
                </div>

                <button
                  onClick={handleVarreduraCompleta}
                  disabled={
                    !isMasterAdmin ||
                    varreduraRunning ||
                    enabledCount === 0 ||
                    scanProgress?.status === 'running'
                  }
                  className="w-full py-3 text-base font-semibold rounded-xl flex items-center justify-center gap-2 transition-all bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {varreduraRunning ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Iniciando varredura completa...
                    </>
                  ) : scanProgress?.status === 'running' ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Varredura em andamento...
                    </>
                  ) : (
                    <>
                      <Scan size={18} />
                      Iniciar Varredura Completa
                    </>
                  )}
                </button>

                {varreduraResult === 'success' && (
                  <div className="flex flex-col gap-1 p-3 rounded-lg bg-success/10 border border-success/20 text-success text-sm">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={16} />
                      <span className="font-semibold">Varredura completa iniciada!</span>
                    </div>
                    {varreduraInfo && (
                      <p className="text-xs text-success/80 pl-6">
                        Lote 0 disparado agora. Lotes 1–9 serão executados a cada 5 minutos.
                        Conclusão estimada em ~{varreduraInfo.estimatedMinutes} minutos.
                      </p>
                    )}
                  </div>
                )}
                {varreduraResult === 'error' && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
                    <AlertCircle size={16} />
                    {lastScanSummary?.errorMessage ??
                      'Erro ao iniciar varredura completa. Verifique os logs.'}
                  </div>
                )}
                <GlobalScanReportPanel summary={lastScanSummary} />
                {enabledCount === 0 && !varreduraRunning && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/10 border border-warning/20 text-warning text-sm">
                    <AlertCircle size={16} />
                    Ative ao menos uma rede para executar a varredura.
                  </div>
                )}
              </div>
            )}

            {/* Summary of enabled chains */}
            <div className="card p-5">
              <h3 className="section-header text-sm mb-3">Redes na próxima varredura</h3>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {chains
                  .filter((c) => c.enabled)
                  .map((chain) => (
                    <div key={chain.id} className="flex items-center gap-2 text-sm text-foreground">
                      <div
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: chain.color }}
                      />
                      <span className="truncate">{chain.name}</span>
                      <StatusDot status={chain.scan_status} />
                    </div>
                  ))}
                {enabledCount === 0 && (
                  <p className="text-xs text-muted-foreground">Nenhuma rede ativa.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: Access ──────────────────────────────────────── */}
      {activeTab === 'access' && (
        <div className="max-w-lg space-y-4">
          <div className="card p-5 space-y-5">
            <div className="flex items-center gap-2">
              <ToggleRight size={16} className="text-primary" />
              <h2 className="section-header text-base">Controle de Cadastro</h2>
            </div>

            <p className="text-sm text-muted-foreground">
              Controla se novos usuários podem se cadastrar na plataforma. Quando desativado, o
              formulário de cadastro fica indisponível para visitantes.
            </p>

            {/* Toggle card */}
            <div
              className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                acceptNewSubscribers ? 'bg-success/5 border-success/30' : 'bg-muted border-border'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {acceptNewSubscribers ? 'Cadastros abertos' : 'Cadastros fechados'}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {acceptNewSubscribers
                    ? 'Novos usuários podem criar conta'
                    : 'Somente usuários existentes podem acessar'}
                </p>
              </div>
              <button
                onClick={handleToggleSubscriberGate}
                disabled={togglingGate}
                className={`transition-colors ${togglingGate ? 'opacity-50 cursor-not-allowed' : ''} ${
                  acceptNewSubscribers ? 'text-success' : 'text-muted-foreground'
                }`}
                aria-label="Alternar aceitação de novos cadastros"
              >
                {togglingGate ? (
                  <Loader2 size={28} className="animate-spin" />
                ) : acceptNewSubscribers ? (
                  <ToggleRight size={32} />
                ) : (
                  <ToggleLeft size={32} />
                )}
              </button>
            </div>

            {gateSaved && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-success/10 border border-success/20 text-success text-sm">
                <CheckCircle2 size={15} />
                Configuração salva com sucesso!
              </div>
            )}

            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-1">
              <p className="font-semibold">Estado inicial: Fechado</p>
              <p>
                Por padrão, o sistema inicia com cadastros fechados. Ative manualmente quando quiser
                abrir o acesso a novos assinantes.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
