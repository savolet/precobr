'use client';

import React, { useState, useCallback, useEffect } from 'react';
import {
  Bell,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Save,
  X,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Package,
  Tag,
  MapPin,
  Radio,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';
import type { RegionalAlertFiredEvent } from '@/hooks/useRealtimeRegionalPrices';

interface RegionalAlertRulesProps {
  selectedStates: string[];
  refreshKey?: number;
  lastAlertFired?: RegionalAlertFiredEvent | null;
}

interface RegionalAlert {
  id: string;
  label: string;
  states: string[];
  target_type: 'product' | 'category' | 'spread';
  product_name: string | null;
  category: string | null;
  threshold_type: 'pct' | 'brl';
  threshold_value: number;
  active: boolean;
  created_at: string;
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

const TARGET_TYPES = [
  {
    key: 'product' as const,
    label: 'Produto',
    icon: <Package size={14} />,
    color: 'text-primary bg-primary/10',
  },
  {
    key: 'category' as const,
    label: 'Categoria',
    icon: <Tag size={14} />,
    color: 'text-accent bg-accent/10',
  },
  {
    key: 'spread' as const,
    label: 'Spread Regional',
    icon: <TrendingUp size={14} />,
    color: 'text-warning bg-warning/10',
  },
];

function emptyForm(states: string[]) {
  return {
    label: '',
    states,
    target_type: 'category' as RegionalAlert['target_type'],
    product_name: '',
    category: '',
    threshold_type: 'pct' as 'pct' | 'brl',
    threshold_value: '5',
  };
}

export default function RegionalAlertRules({
  selectedStates,
  refreshKey,
  lastAlertFired,
}: RegionalAlertRulesProps) {
  const [alerts, setAlerts] = useState<RegionalAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm(selectedStates));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('price_thresholds')
        .select('*')
        .order('created_at', { ascending: false });

      // Filter to those that have regional scope (label contains state codes or are category/spread type)
      const regional = (data ?? []).filter(
        (t: RegionalAlert) => t.label?.includes('[Regional]') || t.label?.startsWith('REG:')
      );
      setAlerts(regional as RegionalAlert[]);
    } catch {
      setAlerts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Re-load whenever a live price event bumps refreshKey (scan pushed new data)
  useEffect(() => {
    if (refreshKey !== undefined && refreshKey > 0) {
      load();
    }
  }, [refreshKey, load]);

  // Show a toast whenever a threshold alert fires in realtime
  useEffect(() => {
    if (lastAlertFired) {
      showToast(
        'error',
        `⚡ Alerta disparado em tempo real às ${lastAlertFired.at.toLocaleTimeString('pt-BR')}`
      );
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load is re-created every render; the effect must run only when a new realtime alert fires
  }, [lastAlertFired]);

  function validateForm(): string {
    const val = parseFloat(form.threshold_value);
    if (!form.label.trim()) return 'Informe um nome para o alerta.';
    if (isNaN(val) || val <= 0) return 'Informe um valor de limite válido (> 0).';
    if (form.target_type === 'product' && !form.product_name?.trim())
      return 'Informe o nome do produto.';
    if (form.target_type === 'category' && !form.category) return 'Selecione uma categoria.';
    if (form.states.length === 0) return 'Selecione ao menos um estado.';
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

    const statesCodes = form.states.join(',');
    const payload = {
      label: `REG: ${form.label.trim()} [${statesCodes}]`,
      target_type: form.target_type === 'spread' ? 'inflation' : form.target_type,
      product_id: null,
      product_name: form.target_type === 'product' ? form.product_name : null,
      category: form.target_type === 'category' ? form.category : null,
      threshold_type: form.threshold_type,
      threshold_value: parseFloat(form.threshold_value),
      active: true,
    };

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('price_thresholds')
        .insert(payload)
        .select()
        .single();

      if (error) throw new Error(error.message);

      setAlerts((prev) => [data as RegionalAlert, ...prev]);
      await logAuditEvent({
        action: 'regional_alert_created',
        entity_type: 'price_threshold',
        entity_id: data?.id ?? null,
        details: { label: payload.label, states: statesCodes, target_type: payload.target_type },
      });
      showToast('success', 'Alerta regional criado com sucesso.');
      setShowForm(false);
      setForm(emptyForm(selectedStates));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro ao salvar.';
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const supabase = createClient();
      // Without checking `error`, a row-level-security denial still removed the rule from the screen and said "removido".
      const { error, count } = await supabase
        .from('price_thresholds')
        .delete({ count: 'exact' })
        .eq('id', id);
      if (error || !count) {
        showToast(
          'error',
          error
            ? `Erro ao remover alerta: ${error.message}`
            : 'Sem permissão para remover este alerta.'
        );
        return;
      }
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      showToast('success', 'Alerta removido.');
    } catch {
      showToast('error', 'Erro ao remover alerta.');
    }
  }

  async function handleToggle(alert: RegionalAlert) {
    try {
      const supabase = createClient();
      const { error, count } = await supabase
        .from('price_thresholds')
        .update({ active: !alert.active }, { count: 'exact' })
        .eq('id', alert.id);
      if (error || !count) {
        showToast(
          'error',
          error
            ? `Erro ao atualizar alerta: ${error.message}`
            : 'Sem permissão para alterar este alerta.'
        );
        return;
      }
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, active: !a.active } : a)));
    } catch {
      showToast('error', 'Erro ao atualizar alerta.');
    }
  }

  function extractStates(label: string): string {
    const match = label.match(/\[([^\]]+)\]$/);
    return match ? match[1] : '—';
  }

  function cleanLabel(label: string): string {
    return label.replace(/^REG:\s*/, '').replace(/\s*\[[^\]]+\]$/, '');
  }

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-warning/10 text-warning">
            <Bell size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Regras de Alerta Regional</h3>
            <p className="text-xs text-muted-foreground">Alertas de preço com escopo por estado</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {lastAlertFired && (
            <span className="flex items-center gap-1 text-xs text-warning font-medium animate-pulse">
              <Radio size={11} />
              Ao vivo
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm(selectedStates));
              setFormError('');
              setShowForm(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
          >
            <Plus size={13} />
            Nova Regra
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium ${toast.type === 'success' ? 'bg-success/10 text-success border border-success/20' : 'bg-destructive/10 text-destructive border border-destructive/20'}`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
          {toast.msg}
        </div>
      )}

      {/* Create Form */}
      {showForm && (
        <div className="border border-border rounded-xl p-4 bg-muted/30 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">Nova Regra Regional</span>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>

          {/* Label */}
          <div>
            <label
              htmlFor="components-nome-do-alerta"
              className="text-xs text-muted-foreground mb-1 block"
            >
              Nome do Alerta
            </label>
            <input
              id="components-nome-do-alerta"
              type="text"
              value={form.label}
              onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
              placeholder="Ex: Variação de Arroz no Sul"
              className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* States */}
          <div>
            <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
              <MapPin size={11} /> Estados ({form.states.length} selecionados)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {selectedStates.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      states: f.states.includes(s)
                        ? f.states.filter((x) => x !== s)
                        : [...f.states, s],
                    }))
                  }
                  className={`px-2 py-0.5 rounded-md text-xs font-mono font-medium border transition-colors ${form.states.includes(s) ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary/50'}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Target Type */}
          <div>
            <label
              htmlFor="components-tipo-de-alerta"
              className="text-xs text-muted-foreground mb-1 block"
            >
              Tipo de Alerta
            </label>
            <div className="flex gap-2 flex-wrap">
              {TARGET_TYPES.map((t) => (
                <button
                  id="components-tipo-de-alerta"
                  key={t.key}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, target_type: t.key }))}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${form.target_type === t.key ? `${t.color} border-current/30` : 'bg-card text-muted-foreground border-border hover:border-primary/30'}`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Conditional fields */}
          {form.target_type === 'product' && (
            <div>
              <label
                htmlFor="components-nome-do-produto"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Nome do Produto
              </label>
              <input
                id="components-nome-do-produto"
                type="text"
                value={form.product_name ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, product_name: e.target.value }))}
                placeholder="Ex: Arroz Branco 5kg"
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          )}

          {form.target_type === 'category' && (
            <div>
              <label
                htmlFor="components-categoria"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Categoria
              </label>
              <select
                id="components-categoria"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="">Selecionar categoria…</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Threshold */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="components-tipo-de-limite"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Tipo de Limite
              </label>
              <select
                id="components-tipo-de-limite"
                value={form.threshold_type}
                onChange={(e) =>
                  setForm((f) => ({ ...f, threshold_type: e.target.value as 'pct' | 'brl' }))
                }
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="pct">Percentual (%)</option>
                <option value="brl">Valor (R$)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">
                Valor Limite {form.threshold_type === 'pct' ? '(%)' : '(R$)'}
              </label>
              <input
                aria-label="Valor limite da regra"
                type="number"
                min="0.1"
                step="0.1"
                value={form.threshold_value}
                onChange={(e) => setForm((f) => ({ ...f, threshold_value: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg border border-destructive/20"
            >
              <AlertTriangle size={12} /> {formError}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              <Save size={13} />
              {saving ? 'Salvando…' : 'Salvar Regra'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Alert List */}
      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="p-3 rounded-full bg-muted mb-3">
            <Bell size={20} className="text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">Nenhuma regra regional</p>
          <p className="text-xs text-muted-foreground mt-1">
            Crie regras de alerta com escopo por estado
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const statesStr = extractStates(alert.label);
            const cleanName = cleanLabel(alert.label);
            // The spread rule is stored as target_type 'inflation' (the table has no 'spread'): map it back for display.
            const storedType = String(alert.target_type);
            const targetInfo =
              TARGET_TYPES.find(
                (t) => t.key === (storedType === 'inflation' ? 'spread' : storedType)
              ) ?? TARGET_TYPES[1];
            return (
              <div
                key={alert.id}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors ${alert.active ? 'border-border bg-card' : 'border-border/50 bg-muted/30 opacity-60'}`}
              >
                <div className={`p-1.5 rounded-lg ${targetInfo.color} shrink-0`}>
                  {targetInfo.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{cleanName}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground font-mono">{statesStr}</span>
                    <span className="text-muted-foreground/40">·</span>
                    <span className="text-xs text-muted-foreground">
                      {alert.threshold_type === 'pct'
                        ? `${alert.threshold_value}%`
                        : `R$ ${alert.threshold_value.toFixed(2)}`}
                    </span>
                    {alert.category && (
                      <>
                        <span className="text-muted-foreground/40">·</span>
                        <span className="text-xs text-muted-foreground">{alert.category}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(alert)}
                    className={`p-1 rounded transition-colors ${alert.active ? 'text-success hover:text-success/80' : 'text-muted-foreground hover:text-foreground'}`}
                    title={alert.active ? 'Desativar' : 'Ativar'}
                  >
                    {alert.active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(alert.id)}
                    className="p-1 rounded text-muted-foreground hover:text-destructive transition-colors"
                    title="Remover"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
