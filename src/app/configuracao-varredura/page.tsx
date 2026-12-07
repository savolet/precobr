'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { useAuth } from '@/contexts/AuthContext';
import {
  Timer,
  Save,
  CheckCircle2,
  AlertTriangle,
  TrendingDown,
  Bell,
  Mail,
  RotateCcw,
  Search,
  Gauge,
} from 'lucide-react';
import {
  fetchChains,
  fetchScanGlobalSettings,
  saveScanGlobalSettings,
  fetchChainScanPreferences,
  saveChainScanPreferences,
  ScanGlobalSettings,
  ChainScanPreference,
} from '@/lib/services/dbService';

interface ChainRow {
  id: string;
  name: string;
  short_name: string;
  color: string;
  enabled: boolean;
  coverage_rate: number;
  state: string | null;
}

const INTERVAL_PRESETS: { label: string; hours: number }[] = [
  { label: '6h', hours: 6 },
  { label: '12h', hours: 12 },
  { label: 'Diário', hours: 24 },
  { label: '2 dias', hours: 48 },
  { label: 'Semanal', hours: 168 },
  { label: 'Quinzenal', hours: 336 },
];

const DEFAULT_SETTINGS: ScanGlobalSettings = {
  global_interval_hours: 24,
  coverage_warning_pct: 85,
  coverage_critical_pct: 70,
  coverage_drop_pct: 5,
  coverage_window_days: 7,
  alert_email_enabled: true,
  alert_in_app_enabled: true,
  alert_cooldown_hours: 12,
};

function formatInterval(hours: number): string {
  if (hours < 24) return `${hours}h`;
  if (hours % 168 === 0) return hours === 168 ? '1 semana' : `${hours / 168} semanas`;
  if (hours % 24 === 0) return hours === 24 ? '1 dia' : `${hours / 24} dias`;
  return `${hours}h`;
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function defaultPref(chainId: string, globalHours: number): ChainScanPreference {
  return {
    chain_id: chainId,
    use_global_interval: true,
    interval_hours: globalHours,
    priority: 'normal',
    alert_drop_pct: null,
    alert_min_coverage_pct: null,
    alerts_enabled: true,
  };
}

export default function ConfiguracaoVarreduraPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <ConfiguracaoVarreduraContent />
      </RoleGuard>
    </AppLayout>
  );
}

function ConfiguracaoVarreduraContent() {
  const { role } = useAuth();
  const canEdit = role === 'admin' || role === 'master_admin';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [chains, setChains] = useState<ChainRow[]>([]);
  const [settings, setSettings] = useState<ScanGlobalSettings>(DEFAULT_SETTINGS);
  const [prefs, setPrefs] = useState<Record<string, ChainScanPreference>>({});
  const [search, setSearch] = useState('');
  const [onlyOverrides, setOnlyOverrides] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setLoadError(null);
      const [chainsData, globalData, prefsData] = await Promise.all([
        fetchChains(),
        fetchScanGlobalSettings(),
        fetchChainScanPreferences(),
      ]);
      if (!chainsData) {
        setLoadError('Não foi possível carregar as redes.');
        setLoading(false);
        return;
      }
      const rows: ChainRow[] = (chainsData as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        name: String(c.name ?? ''),
        short_name: String(c.short_name ?? c.name ?? ''),
        color: String(c.color ?? '#6B7280'),
        enabled: !!c.enabled,
        coverage_rate: Number(c.coverage_rate ?? 0),
        state: (c.state as string | null) ?? null,
      }));
      const g = globalData ?? DEFAULT_SETTINGS;
      const map: Record<string, ChainScanPreference> = {};
      rows.forEach((r) => {
        map[r.id] = defaultPref(r.id, g.global_interval_hours);
      });
      (prefsData ?? []).forEach((p) => {
        map[p.chain_id] = p;
      });
      setChains(rows);
      setSettings(g);
      setPrefs(map);
      setLoading(false);
    }
    load();
  }, []);

  function updateSettings<K extends keyof ScanGlobalSettings>(
    key: K,
    value: ScanGlobalSettings[K]
  ) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  function updatePref(chainId: string, patch: Partial<ChainScanPreference>) {
    setPrefs((prev) => ({
      ...prev,
      [chainId]: {
        ...(prev[chainId] ?? defaultPref(chainId, settings.global_interval_hours)),
        ...patch,
      },
    }));
    setSaved(false);
  }

  function resetChain(chainId: string) {
    setPrefs((prev) => ({
      ...prev,
      [chainId]: defaultPref(chainId, settings.global_interval_hours),
    }));
    setSaved(false);
  }

  const thresholdsInvalid = settings.coverage_critical_pct >= settings.coverage_warning_pct;

  const effectiveInterval = (chainId: string): number => {
    const p = prefs[chainId];
    if (!p || p.use_global_interval) return settings.global_interval_hours;
    return p.interval_hours;
  };

  const overrideCount = useMemo(
    () =>
      Object.values(prefs).filter(
        (p) =>
          !p.use_global_interval ||
          p.priority !== 'normal' ||
          p.alert_drop_pct !== null ||
          p.alert_min_coverage_pct !== null ||
          !p.alerts_enabled
      ).length,
    [prefs]
  );

  const filteredChains = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chains.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !(c.state ?? '').toLowerCase().includes(q))
        return false;
      if (onlyOverrides) {
        const p = prefs[c.id];
        if (!p) return false;
        const hasOverride =
          !p.use_global_interval ||
          p.priority !== 'normal' ||
          p.alert_drop_pct !== null ||
          p.alert_min_coverage_pct !== null ||
          !p.alerts_enabled;
        if (!hasOverride) return false;
      }
      return true;
    });
  }, [chains, prefs, search, onlyOverrides]);

  const atRiskCount = useMemo(
    () =>
      chains.filter((c) => {
        const p = prefs[c.id];
        const min = p?.alert_min_coverage_pct ?? settings.coverage_warning_pct;
        return c.enabled && c.coverage_rate < min;
      }).length,
    [chains, prefs, settings.coverage_warning_pct]
  );

  const scansPerDay = useMemo(() => {
    return chains
      .filter((c) => c.enabled)
      .reduce((acc, c) => acc + 24 / Math.max(1, effectiveInterval(c.id)), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chains, prefs, settings.global_interval_hours]);

  async function handleSave() {
    if (!canEdit || thresholdsInvalid) return;
    setSaving(true);
    setSaveError(null);
    const normalized: ScanGlobalSettings = {
      ...settings,
      global_interval_hours: clamp(Math.round(settings.global_interval_hours), 1, 720),
      coverage_warning_pct: clamp(settings.coverage_warning_pct, 0, 100),
      coverage_critical_pct: clamp(settings.coverage_critical_pct, 0, 100),
      coverage_drop_pct: clamp(settings.coverage_drop_pct, 1, 100),
      coverage_window_days: clamp(Math.round(settings.coverage_window_days), 1, 90),
      alert_cooldown_hours: clamp(Math.round(settings.alert_cooldown_hours), 0, 168),
    };
    const prefList = Object.values(prefs).map((p) => ({
      ...p,
      interval_hours: clamp(Math.round(p.interval_hours), 1, 720),
      alert_drop_pct: p.alert_drop_pct === null ? null : clamp(p.alert_drop_pct, 1, 100),
      alert_min_coverage_pct:
        p.alert_min_coverage_pct === null ? null : clamp(p.alert_min_coverage_pct, 0, 100),
    }));
    const [g, c] = await Promise.all([
      saveScanGlobalSettings(normalized),
      saveChainScanPreferences(prefList),
    ]);
    setSaving(false);
    if (g.ok && c.ok) {
      setSettings(normalized);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      setSaveError(g.error || c.error || 'Erro ao salvar configurações.');
    }
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-6xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando configurações de varredura...</span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="p-6 max-w-6xl mx-auto">
        <div className="card p-6 flex items-center gap-3 text-danger">
          <AlertTriangle size={18} />
          <span className="text-sm">{loadError}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Timer size={22} className="text-primary" />
            <h1 className="page-title">Intervalos e Alertas de Cobertura</h1>
          </div>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Defina o intervalo global entre varreduras, ajuste a frequência por rede e configure
            quando o sistema deve alertar sobre queda na taxa de cobertura.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!canEdit && (
            <span className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
              Somente leitura
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={!canEdit || saving || thresholdsInvalid}
            className={`btn-primary ${saved ? 'bg-success hover:opacity-100' : ''}`}
          >
            {saved ? <CheckCircle2 size={16} /> : <Save size={16} />}
            {saving ? 'Salvando...' : saved ? 'Salvo!' : 'Salvar Alterações'}
          </button>
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex items-center gap-2 text-sm text-danger bg-danger/10 border border-danger/20 rounded-lg px-4 py-3"
        >
          <AlertTriangle size={16} />
          <span>{saveError}</span>
        </div>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-4">
          <p className="metric-label">Intervalo global</p>
          <p className="text-2xl font-semibold text-foreground mt-1">
            {formatInterval(settings.global_interval_hours)}
          </p>
        </div>
        <div className="card p-4">
          <p className="metric-label">Redes com exceção</p>
          <p className="text-2xl font-semibold text-foreground mt-1">
            {overrideCount}
            <span className="text-sm text-muted-foreground font-normal"> / {chains.length}</span>
          </p>
        </div>
        <div className="card p-4">
          <p className="metric-label">Varreduras / dia (est.)</p>
          <p className="text-2xl font-semibold text-foreground mt-1">{scansPerDay.toFixed(1)}</p>
        </div>
        <div className="card p-4">
          <p className="metric-label">Redes abaixo do limite</p>
          <p
            className={`text-2xl font-semibold mt-1 ${atRiskCount > 0 ? 'text-warning' : 'text-success'}`}
          >
            {atRiskCount}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Global interval */}
        <div className="card p-5 space-y-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Gauge size={16} className="text-primary" />
            <h2 className="section-header text-base">Intervalo Global</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Aplicado a todas as redes que não possuem frequência própria.
          </p>

          <div className="flex flex-wrap gap-2">
            {INTERVAL_PRESETS.map((p) => (
              <button
                key={p.hours}
                disabled={!canEdit}
                onClick={() => updateSettings('global_interval_hours', p.hours)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                  settings.global_interval_hours === p.hours
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-foreground border-border hover:bg-muted'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="metric-label" htmlFor="global-interval">
              Intervalo personalizado (horas)
            </label>
            <input
              id="global-interval"
              type="number"
              min={1}
              max={720}
              disabled={!canEdit}
              value={settings.global_interval_hours}
              onChange={(e) => updateSettings('global_interval_hours', Number(e.target.value))}
              className="input-base"
            />
            <p className="text-xs text-muted-foreground">Entre 1h e 720h (30 dias).</p>
          </div>
        </div>

        {/* Coverage alert thresholds */}
        <div className="card p-5 space-y-5 lg:col-span-3">
          <div className="flex items-center gap-2">
            <TrendingDown size={16} className="text-primary" />
            <h2 className="section-header text-base">Alertas de Queda de Cobertura</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="cov-warning">
                Limite de atenção (%)
              </label>
              <input
                id="cov-warning"
                type="number"
                min={0}
                max={100}
                disabled={!canEdit}
                value={settings.coverage_warning_pct}
                onChange={(e) => updateSettings('coverage_warning_pct', Number(e.target.value))}
                className="input-base"
              />
              <p className="text-xs text-muted-foreground">
                Cobertura abaixo disso gera alerta amarelo.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="cov-critical">
                Limite crítico (%)
              </label>
              <input
                id="cov-critical"
                type="number"
                min={0}
                max={100}
                disabled={!canEdit}
                value={settings.coverage_critical_pct}
                onChange={(e) => updateSettings('coverage_critical_pct', Number(e.target.value))}
                className={`input-base ${thresholdsInvalid ? 'border-danger' : ''}`}
              />
              <p className="text-xs text-muted-foreground">
                Cobertura abaixo disso gera alerta vermelho.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="cov-drop">
                Queda relevante (p.p.)
              </label>
              <input
                id="cov-drop"
                type="number"
                min={1}
                max={100}
                step="0.5"
                disabled={!canEdit}
                value={settings.coverage_drop_pct}
                onChange={(e) => updateSettings('coverage_drop_pct', Number(e.target.value))}
                className="input-base"
              />
              <p className="text-xs text-muted-foreground">
                Queda em pontos percentuais dentro da janela.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="cov-window">
                Janela de comparação (dias)
              </label>
              <input
                id="cov-window"
                type="number"
                min={1}
                max={90}
                disabled={!canEdit}
                value={settings.coverage_window_days}
                onChange={(e) => updateSettings('coverage_window_days', Number(e.target.value))}
                className="input-base"
              />
              <p className="text-xs text-muted-foreground">
                Compara a cobertura atual com a média do período.
              </p>
            </div>
          </div>

          {thresholdsInvalid && (
            <div className="flex items-center gap-2 text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg px-3 py-2">
              <AlertTriangle size={14} />O limite crítico deve ser menor que o limite de atenção.
            </div>
          )}

          <div className="border-t border-border pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={settings.alert_in_app_enabled}
                onChange={(e) => updateSettings('alert_in_app_enabled', e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <Bell size={14} className="text-muted-foreground" />
              Alerta no app
            </label>
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={settings.alert_email_enabled}
                onChange={(e) => updateSettings('alert_email_enabled', e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <Mail size={14} className="text-muted-foreground" />
              Alerta por e-mail
            </label>
            <div className="space-y-1">
              <label className="metric-label" htmlFor="cooldown">
                Intervalo entre alertas (h)
              </label>
              <input
                id="cooldown"
                type="number"
                min={0}
                max={168}
                disabled={!canEdit}
                value={settings.alert_cooldown_hours}
                onChange={(e) => updateSettings('alert_cooldown_hours', Number(e.target.value))}
                className="input-base"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Per-chain table */}
      <div className="card overflow-hidden">
        <div className="p-5 flex items-center justify-between gap-3 flex-wrap border-b border-border">
          <div>
            <h2 className="section-header text-base">Frequência por Rede</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Substitua o intervalo global e os limites de alerta para redes específicas.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOverrides}
                onChange={(e) => setOnlyOverrides(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              Somente com exceção
            </label>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                aria-label="Buscar rede"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar rede ou UF"
                className="input-base pl-8 w-56"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 text-left">
                <th scope="col" className="px-4 py-3 metric-label">
                  Rede
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Cobertura
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Frequência
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Prioridade
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Queda (p.p.)
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Mín. (%)
                </th>
                <th scope="col" className="px-4 py-3 metric-label text-center">
                  Alertas
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredChains.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Nenhuma rede encontrada.
                  </td>
                </tr>
              )}
              {filteredChains.map((c) => {
                const p = prefs[c.id] ?? defaultPref(c.id, settings.global_interval_hours);
                const minCov = p.alert_min_coverage_pct ?? settings.coverage_warning_pct;
                const covClass =
                  c.coverage_rate < settings.coverage_critical_pct
                    ? 'text-danger'
                    : c.coverage_rate < minCov
                      ? 'text-warning'
                      : 'text-success';
                return (
                  <tr
                    key={c.id}
                    className="border-t border-border hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate">{c.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {c.state ?? '—'}
                            {!c.enabled && ' · desativada'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={`px-4 py-3 font-semibold ${covClass}`}>
                      {c.coverage_rate.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={p.use_global_interval}
                            onChange={(e) =>
                              updatePref(c.id, {
                                use_global_interval: e.target.checked,
                                interval_hours: e.target.checked
                                  ? settings.global_interval_hours
                                  : p.interval_hours,
                              })
                            }
                            className="w-3.5 h-3.5 accent-primary"
                          />
                          Global
                        </label>
                        {p.use_global_interval ? (
                          <span className="text-xs text-muted-foreground">
                            {formatInterval(settings.global_interval_hours)}
                          </span>
                        ) : (
                          <input
                            type="number"
                            min={1}
                            max={720}
                            disabled={!canEdit}
                            value={p.interval_hours}
                            onChange={(e) =>
                              updatePref(c.id, { interval_hours: Number(e.target.value) })
                            }
                            className="input-base w-20 py-1"
                            aria-label={`Intervalo em horas para ${c.name}`}
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={!canEdit}
                        value={p.priority}
                        onChange={(e) =>
                          updatePref(c.id, {
                            priority: e.target.value as ChainScanPreference['priority'],
                          })
                        }
                        className="input-base py-1 w-28"
                        aria-label={`Prioridade de ${c.name}`}
                      >
                        <option value="low">Baixa</option>
                        <option value="normal">Normal</option>
                        <option value="high">Alta</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step="0.5"
                        disabled={!canEdit || !p.alerts_enabled}
                        value={p.alert_drop_pct ?? ''}
                        placeholder={String(settings.coverage_drop_pct)}
                        onChange={(e) =>
                          updatePref(c.id, {
                            alert_drop_pct: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="input-base w-20 py-1"
                        aria-label={`Queda de cobertura para ${c.name}`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canEdit || !p.alerts_enabled}
                        value={p.alert_min_coverage_pct ?? ''}
                        placeholder={String(settings.coverage_warning_pct)}
                        onChange={(e) =>
                          updatePref(c.id, {
                            alert_min_coverage_pct:
                              e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="input-base w-20 py-1"
                        aria-label={`Cobertura mínima para ${c.name}`}
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={p.alerts_enabled}
                        onChange={(e) => updatePref(c.id, { alerts_enabled: e.target.checked })}
                        className="w-4 h-4 accent-primary"
                        aria-label={`Alertas ativos para ${c.name}`}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => resetChain(c.id)}
                        title="Restaurar padrão"
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40"
                      >
                        <RotateCcw size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
