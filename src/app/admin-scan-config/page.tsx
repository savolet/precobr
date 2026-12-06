'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { useAuth } from '@/contexts/AuthContext';
import {
  Settings2,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Calendar,
  Zap,
  ToggleLeft,
  ToggleRight,
  Save,
  Play,
  Info,
  Bell,
  Phone,
  Trash2,
  Plus,
  Database,
} from 'lucide-react';
import {
  fetchChains,
  fetchScanConfig,
  saveScanConfig,
  fetchPriceAlerts,
  createPriceAlert,
  deletePriceAlert,
  updateChainEnabled,
} from '@/lib/services/dbService';

interface ChainConfig {
  id: string;
  name: string;
  short_name: string;
  color: string;
  enabled: boolean;
  stores: number;
  last_scan: string | null;
  scan_status: 'success' | 'warning' | 'error';
  coverage_rate: number;
  estimated_duration: string | null;
}

interface PriceAlert {
  id: string;
  product_name: string;
  chain_name: string | null;
  threshold_pct: number;
  phone_number: string | null;
  alert_status: string;
}

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const HOURS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);

function getNextRunDate(dayOfWeek: number, hour: number): { date: string; relative: string } {
  const now = new Date(2026, 8, 5, 4, 21, 56);
  const currentDay = now.getDay();
  let daysUntil = dayOfWeek - currentDay;
  if (daysUntil < 0 || (daysUntil === 0 && now.getHours() >= hour)) daysUntil += 7;
  const next = new Date(now);
  next.setDate(now.getDate() + daysUntil);
  next.setHours(hour, 0, 0, 0);
  const diffMs = next.getTime() - now.getTime();
  const diffH = Math.floor(diffMs / (1000 * 60 * 60));
  const diffD = Math.floor(diffH / 24);
  const remH = diffH % 24;
  let relative = '';
  if (diffD === 0) relative = `em ${diffH}h`;
  else if (diffD === 1) relative = `amanhã às ${String(hour).padStart(2, '0')}:00`;
  else relative = `em ${diffD}d ${remH}h`;
  const dateStr = next.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  return { date: dateStr, relative };
}

function StatusDot({ status }: { status: 'success' | 'warning' | 'error' }) {
  const cls =
    status === 'success' ? 'bg-success' : status === 'warning' ? 'bg-warning' : 'bg-danger';
  return <span className={`inline-block w-2 h-2 rounded-full ${cls} flex-shrink-0`} />;
}

export default function AdminScanConfigPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <AdminScanConfigContent />
      </RoleGuard>
    </AppLayout>
  );
}

function AdminScanConfigContent() {
  const [chains, setChains] = useState<ChainConfig[]>([]);
  const [scanDay, setScanDay] = useState(3);
  const [scanHour, setScanHour] = useState(2);
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [retryOnError, setRetryOnError] = useState(true);
  const [notifyOnComplete, setNotifyOnComplete] = useState(true);
  const [smsAlertsEnabled, setSmsAlertsEnabled] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const { canTriggerScan } = useAuth();
  const [running, setRunning] = useState(false);
  const [showDayDropdown, setShowDayDropdown] = useState(false);
  const [showHourDropdown, setShowHourDropdown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);

  // Price alerts state
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [newAlertProduct, setNewAlertProduct] = useState('');
  const [newAlertPhone, setNewAlertPhone] = useState('');
  const [newAlertThreshold, setNewAlertThreshold] = useState(5);
  const [addingAlert, setAddingAlert] = useState(false);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      const [chainsData, configData, alertsData] = await Promise.all([
        fetchChains(),
        fetchScanConfig(),
        fetchPriceAlerts(),
      ]);

      if (chainsData) {
        setChains(chainsData as ChainConfig[]);
        setDbConnected(true);
      }
      if (configData) {
        setScanDay(configData.scan_day ?? 3);
        setScanHour(configData.scan_hour ?? 2);
        setMaxConcurrent(configData.max_concurrent ?? 3);
        setRetryOnError(configData.retry_on_error ?? true);
        setNotifyOnComplete(configData.notify_on_complete ?? true);
        setSmsAlertsEnabled(configData.sms_alerts_enabled ?? false);
      }
      if (alertsData) setAlerts(alertsData as PriceAlert[]);
      setLoading(false);
    }
    loadData();
  }, []);

  const enabledChains = chains.filter((c) => c.enabled);
  const nextRun = getNextRunDate(scanDay, scanHour);
  const totalEstimatedMinutes = enabledChains.reduce((acc, c) => {
    const mins = parseInt((c.estimated_duration || '0').replace(/\D/g, ''), 10) || 0;
    return acc + Math.ceil(mins / maxConcurrent);
  }, 0);

  async function toggleChain(id: string) {
    const chain = chains.find((c) => c.id === id);
    if (!chain) return;
    const newEnabled = !chain.enabled;
    setChains((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: newEnabled } : c)));
    setSaved(false);
    await updateChainEnabled(id, newEnabled);
  }

  function toggleAll(val: boolean) {
    setChains((prev) => prev.map((c) => ({ ...c, enabled: val })));
    setSaved(false);
  }

  async function handleSave() {
    setSaving(true);
    const ok = await saveScanConfig({
      scan_day: scanDay,
      scan_hour: scanHour,
      max_concurrent: maxConcurrent,
      retry_on_error: retryOnError,
      notify_on_complete: notifyOnComplete,
      sms_alerts_enabled: smsAlertsEnabled,
    });
    setSaving(false);
    if (ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  }

  async function handleRunNow() {
    setRunning(true);
    try {
      // Runs with the logged-in admin's session (no service-role key)
      const res = await fetch('/api/trigger-scan', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error('Edge Function error:', err);
      }
    } catch (e) {
      console.error('handleRunNow error:', e);
    }
    setTimeout(() => setRunning(false), 2000);
  }

  async function handleAddAlert() {
    if (!newAlertProduct.trim() || !newAlertPhone.trim()) return;
    setAddingAlert(true);
    const result = await createPriceAlert({
      product_name: newAlertProduct.trim(),
      threshold_pct: newAlertThreshold,
      phone_number: newAlertPhone.trim(),
    });
    if (result) {
      setAlerts((prev) => [result as PriceAlert, ...prev]);
      setNewAlertProduct('');
      setNewAlertPhone('');
      setNewAlertThreshold(5);
    }
    setAddingAlert(false);
  }

  async function handleDeleteAlert(id: string) {
    await deletePriceAlert(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-64">
          <div className="flex items-center gap-3 text-muted-foreground">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-sm">Carregando configurações...</span>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-6 max-w-5xl mx-auto space-y-6 fade-in">
        {/* Page Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Settings2 size={22} className="text-primary" />
              <h1 className="page-title">Configuração de Varreduras</h1>
              {dbConnected && (
                <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                  <Database size={11} />
                  Supabase
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Defina a frequência semanal, selecione as redes-alvo e visualize o próximo
              agendamento.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className={`btn-primary transition-all ${saved ? 'bg-success hover:opacity-100' : ''}`}
            >
              {saved ? <CheckCircle2 size={16} /> : <Save size={16} />}
              {saving ? 'Salvando...' : saved ? 'Salvo!' : 'Salvar Configurações'}
            </button>
            <button
              onClick={handleRunNow}
              disabled={running || !canTriggerScan}
              title={
                canTriggerScan ? undefined : 'Apenas o Master Admin pode iniciar varreduras manuais'
              }
              className="btn-secondary"
            >
              <Play size={16} />
              {running ? 'Iniciando...' : 'Executar Agora'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column: Schedule + Options */}
          <div className="lg:col-span-1 space-y-4">
            {/* Schedule Card */}
            <div className="card p-5 space-y-5">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-primary" />
                <h2 className="section-header text-base">Frequência Semanal</h2>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-scan-config-dia-da-semana" className="metric-label">
                  Dia da semana
                </label>
                <div className="relative">
                  <button
                    id="admin-scan-config-dia-da-semana"
                    onClick={() => {
                      setShowDayDropdown((v) => !v);
                      setShowHourDropdown(false);
                    }}
                    className="input-base flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-foreground">{WEEKDAYS[scanDay]}</span>
                    <ChevronDown size={14} className="text-muted-foreground" />
                  </button>
                  {showDayDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-20 overflow-hidden">
                      {WEEKDAYS.map((day, idx) => (
                        <button
                          key={day}
                          onClick={() => {
                            setScanDay(idx);
                            setShowDayDropdown(false);
                            setSaved(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-sm transition-colors ${idx === scanDay ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted'}`}
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-scan-config-horario-de-inicio" className="metric-label">
                  Horário de início
                </label>
                <div className="relative">
                  <button
                    id="admin-scan-config-horario-de-inicio"
                    onClick={() => {
                      setShowHourDropdown((v) => !v);
                      setShowDayDropdown(false);
                    }}
                    className="input-base flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-foreground">{HOURS[scanHour]}</span>
                    <ChevronDown size={14} className="text-muted-foreground" />
                  </button>
                  {showHourDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-20 overflow-hidden max-h-48 overflow-y-auto scrollbar-thin">
                      {HOURS.map((h, idx) => (
                        <button
                          key={h}
                          onClick={() => {
                            setScanHour(idx);
                            setShowHourDropdown(false);
                            setSaved(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-sm transition-colors ${idx === scanHour ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted'}`}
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
                  <label
                    htmlFor="admin-scan-config-varreduras-simultaneas"
                    className="metric-label"
                  >
                    Varreduras simultâneas
                  </label>
                  <span className="text-sm font-bold text-primary tabular-nums">
                    {maxConcurrent}
                  </span>
                </div>
                <input
                  id="admin-scan-config-varreduras-simultaneas"
                  type="range"
                  min={1}
                  max={5}
                  value={maxConcurrent}
                  onChange={(e) => {
                    setMaxConcurrent(Number(e.target.value));
                    setSaved(false);
                  }}
                  className="w-full accent-primary cursor-pointer"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>1 (lento)</span>
                  <span>5 (rápido)</span>
                </div>
              </div>
            </div>

            {/* Options Card */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Zap size={16} className="text-primary" />
                <h2 className="section-header text-base">Opções</h2>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">Retentar em erro</p>
                    <p className="text-xs text-muted-foreground">Até 3 tentativas por rede</p>
                  </div>
                  <button
                    onClick={() => {
                      setRetryOnError((v) => !v);
                      setSaved(false);
                    }}
                    className="text-primary transition-colors"
                    aria-label="Toggle retry on error"
                  >
                    {retryOnError ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-muted-foreground" />
                    )}
                  </button>
                </div>

                <div className="border-t border-border" />

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">Notificar ao concluir</p>
                    <p className="text-xs text-muted-foreground">Alerta no painel ao finalizar</p>
                  </div>
                  <button
                    onClick={() => {
                      setNotifyOnComplete((v) => !v);
                      setSaved(false);
                    }}
                    className="text-primary transition-colors"
                    aria-label="Toggle notify on complete"
                  >
                    {notifyOnComplete ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-muted-foreground" />
                    )}
                  </button>
                </div>

                <div className="border-t border-border" />

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">Alertas por SMS</p>
                    <p className="text-xs text-muted-foreground">Notificar variações de preço</p>
                  </div>
                  <button
                    onClick={() => {
                      setSmsAlertsEnabled((v) => !v);
                      setSaved(false);
                    }}
                    className="text-primary transition-colors"
                    aria-label="Toggle SMS alerts"
                  >
                    {smsAlertsEnabled ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-muted-foreground" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* SMS Price Alerts Card */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Bell size={16} className="text-primary" />
                <h2 className="section-header text-base">Alertas de Preço (SMS)</h2>
              </div>

              <div className="p-3 rounded-lg bg-info/5 border border-info/20 text-xs text-info">
                Alertas gratuitos via SMS quando o preço de um produto subir acima do limite
                configurado.
              </div>

              <div className="space-y-2">
                <input
                  aria-label="Nome do produto (ex: Arroz 5kg)"
                  type="text"
                  placeholder="Nome do produto (ex: Arroz 5kg)"
                  value={newAlertProduct}
                  onChange={(e) => setNewAlertProduct(e.target.value)}
                  className="input-base text-sm w-full"
                />
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Phone
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      aria-label="+55 11 99999-9999"
                      type="tel"
                      placeholder="+55 11 99999-9999"
                      value={newAlertPhone}
                      onChange={(e) => setNewAlertPhone(e.target.value)}
                      className="input-base text-sm w-full pl-8"
                    />
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span className="text-xs text-muted-foreground">+</span>
                    <input
                      aria-label="Limite do novo alerta"
                      type="number"
                      min={1}
                      max={50}
                      value={newAlertThreshold}
                      onChange={(e) => setNewAlertThreshold(Number(e.target.value))}
                      className="input-base text-sm w-14 text-center"
                    />
                    <span className="text-xs text-muted-foreground">%</span>
                  </div>
                </div>
                <button
                  onClick={handleAddAlert}
                  disabled={addingAlert || !newAlertProduct.trim() || !newAlertPhone.trim()}
                  className="btn-primary w-full text-sm py-2 disabled:opacity-50"
                >
                  <Plus size={14} />
                  {addingAlert ? 'Adicionando...' : 'Adicionar Alerta'}
                </button>
              </div>

              {alerts.length > 0 && (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-muted/50 border border-border"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          {alert.product_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {alert.phone_number} · +{alert.threshold_pct}%
                        </p>
                      </div>
                      <button
                        onClick={() => handleDeleteAlert(alert.id)}
                        className="text-muted-foreground hover:text-danger transition-colors flex-shrink-0"
                        aria-label="Remover alerta"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {alerts.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-2">
                  Nenhum alerta configurado
                </p>
              )}
            </div>
          </div>

          {/* Right column: Chain selection + Next run preview */}
          <div className="lg:col-span-2 space-y-4">
            {/* Next Run Preview */}
            <div className="card p-5 bg-primary/5 border-primary/20">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Calendar size={20} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="section-header text-base">Próxima Varredura Agendada</h2>
                    <span className="badge-info bg-info/10 px-2 py-0.5 rounded-full text-xs font-semibold text-info">
                      {nextRun.relative}
                    </span>
                  </div>
                  <p className="text-sm text-foreground font-medium mt-1 capitalize">
                    {nextRun.date}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-3">
                    <div className="bg-card rounded-lg p-3 border border-border">
                      <p className="metric-label mb-1">Redes ativas</p>
                      <p className="text-xl font-bold text-foreground tabular-nums">
                        {enabledChains.length}
                        <span className="text-sm font-normal text-muted-foreground">
                          /{chains.length}
                        </span>
                      </p>
                    </div>
                    <div className="bg-card rounded-lg p-3 border border-border">
                      <p className="metric-label mb-1">Duração est.</p>
                      <p className="text-xl font-bold text-foreground tabular-nums">
                        ~{totalEstimatedMinutes}
                        <span className="text-sm font-normal text-muted-foreground"> min</span>
                      </p>
                    </div>
                    <div className="bg-card rounded-lg p-3 border border-border">
                      <p className="metric-label mb-1">Paralelas</p>
                      <p className="text-xl font-bold text-foreground tabular-nums">
                        {maxConcurrent}
                        <span className="text-sm font-normal text-muted-foreground">
                          {' '}
                          simultâneas
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Chain Selection */}
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <RefreshCw size={16} className="text-primary" />
                  <h2 className="section-header text-base">Redes-Alvo</h2>
                  <span className="badge-neutral">
                    {enabledChains.length} de {chains.length} ativas
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => toggleAll(true)} className="btn-ghost text-xs py-1 px-2">
                    Todas
                  </button>
                  <button onClick={() => toggleAll(false)} className="btn-ghost text-xs py-1 px-2">
                    Nenhuma
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {chains.map((chain) => (
                  <div
                    key={chain.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border transition-all duration-150 ${
                      chain.enabled
                        ? 'border-border bg-card'
                        : 'border-border/50 bg-muted/40 opacity-60'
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
                        {chain.scan_status === 'warning' && (
                          <span className="badge-warning bg-warning/10 text-xs px-1.5 py-0.5 rounded-full">
                            Cobertura baixa
                          </span>
                        )}
                        {chain.scan_status === 'error' && (
                          <span className="badge-danger bg-danger/10 text-xs px-1.5 py-0.5 rounded-full">
                            Erro recente
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="text-xs text-muted-foreground">{chain.stores} lojas</span>
                        <span className="text-xs text-muted-foreground">
                          Cobertura: {chain.coverage_rate}%
                        </span>
                        {chain.estimated_duration && (
                          <span className="text-xs text-muted-foreground">
                            {chain.estimated_duration}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="hidden sm:flex flex-col items-end gap-1 w-20 flex-shrink-0">
                      <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${chain.coverage_rate}%`,
                            backgroundColor:
                              chain.coverage_rate >= 90
                                ? 'var(--success)'
                                : chain.coverage_rate >= 80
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
                      onClick={() => toggleChain(chain.id)}
                      className={`flex-shrink-0 transition-colors ${chain.enabled ? 'text-primary' : 'text-muted-foreground'}`}
                      aria-label={`${chain.enabled ? 'Desativar' : 'Ativar'} ${chain.short_name}`}
                    >
                      {chain.enabled ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
                    </button>
                  </div>
                ))}
              </div>

              {enabledChains.length === 0 && (
                <div className="flex items-center gap-2 mt-3 p-3 rounded-lg bg-warning/10 border border-warning/20">
                  <AlertCircle size={16} className="text-warning flex-shrink-0" />
                  <p className="text-sm text-warning font-medium">
                    Nenhuma rede selecionada. Ative ao menos uma rede para agendar a varredura.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2 px-1">
              <Info size={14} className="text-muted-foreground flex-shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">
                As varreduras são executadas automaticamente no horário configurado. Alterações
                salvas entram em vigor no próximo ciclo agendado. Use &quot;Executar Agora&quot;
                para iniciar uma varredura imediata fora do ciclo.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
