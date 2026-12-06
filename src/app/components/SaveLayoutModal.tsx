'use client';

import React, { useState } from 'react';
import { X, Save, LayoutDashboard, Tag, MapPin } from 'lucide-react';
import {
  DEFAULT_LAYOUT_CONFIG,
  type DashboardLayoutConfig,
} from '@/lib/services/dashboardLayoutService';

const KPI_OPTIONS = [
  { id: 'kpi-media', label: 'Média Nacional' },
  { id: 'kpi-semanal', label: 'Inflação Semanal' },
  { id: 'kpi-mensal', label: 'Inflação Mensal' },
  { id: 'kpi-anual', label: 'Inflação Anual' },
  { id: 'kpi-novos', label: 'Novos Produtos' },
  { id: 'kpi-cadeias', label: 'Cadeias Ativas' },
];

const CHART_OPTIONS = [
  { id: 'inflation-trend', label: 'Tendência de Inflação' },
  { id: 'chain-price-index', label: 'Índice de Preços por Rede' },
];

const WIDGET_OPTIONS = [
  { id: 'top-movers', label: 'Maiores Variações' },
  { id: 'chain-scan-status', label: 'Status de Varredura' },
];

const ROLE_OPTIONS = [
  { value: '', label: 'Todos os perfis' },
  { value: 'viewer', label: 'Visualizador' },
  { value: 'analyst', label: 'Analista' },
  { value: 'admin', label: 'Administrador' },
  { value: 'master_admin', label: 'Master Admin' },
];

const REGION_OPTIONS = [
  { value: '', label: 'Todas as regiões' },
  { value: 'Norte', label: 'Norte' },
  { value: 'Nordeste', label: 'Nordeste' },
  { value: 'Centro-Oeste', label: 'Centro-Oeste' },
  { value: 'Sudeste', label: 'Sudeste' },
  { value: 'Sul', label: 'Sul' },
  { value: 'Nacional', label: 'Nacional' },
];

interface SaveLayoutModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (
    name: string,
    config: DashboardLayoutConfig,
    role: string | null,
    region: string | null
  ) => Promise<unknown>;
  initialName?: string;
  initialConfig?: DashboardLayoutConfig;
  initialRole?: string | null;
  initialRegion?: string | null;
  editId?: string;
}

export default function SaveLayoutModal({
  open,
  onClose,
  onSave,
  initialName = '',
  initialConfig,
  initialRole = null,
  initialRegion = null,
  editId,
}: SaveLayoutModalProps) {
  const base = initialConfig ?? DEFAULT_LAYOUT_CONFIG;
  const [name, setName] = useState(initialName);
  const [visibleKpis, setVisibleKpis] = useState<string[]>(base.visibleKpis);
  const [visibleCharts, setVisibleCharts] = useState<string[]>(base.visibleCharts);
  const [visibleWidgets, setVisibleWidgets] = useState<string[]>(base.visibleWidgets);
  const [role, setRole] = useState<string>(initialRole ?? '');
  const [region, setRegion] = useState<string>(initialRegion ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  function toggle(list: string[], setList: (v: string[]) => void, id: string) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe um nome para o layout.');
      return;
    }
    setSaving(true);
    setError('');
    const config: DashboardLayoutConfig = { visibleKpis, visibleCharts, visibleWidgets };
    const result = await onSave(name.trim(), config, role || null, region || null);
    setSaving(false);
    if (result) onClose();
    else setError('Erro ao salvar layout. Tente novamente.');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <LayoutDashboard size={18} className="text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              {editId ? 'Editar Layout' : 'Salvar Layout'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Name */}
          <div>
            <label
              htmlFor="components-nome-do-layout"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Nome do Layout
            </label>
            <input
              id="components-nome-do-layout"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Visão Executiva"
              className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Role & Region row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="components-perfil-cargo"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-1.5"
              >
                <Tag size={11} />
                Perfil (Cargo)
              </label>
              <select
                id="components-perfil-cargo"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-background border border-border rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="components-regiao"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-1.5"
              >
                <MapPin size={11} />
                Região
              </label>
              <select
                id="components-regiao"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-background border border-border rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {REGION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* KPIs */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Métricas Visíveis</p>
            <div className="grid grid-cols-2 gap-2">
              {KPI_OPTIONS.map((kpi) => (
                <label key={kpi.id} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={visibleKpis.includes(kpi.id)}
                    onChange={() => toggle(visibleKpis, setVisibleKpis, kpi.id)}
                    className="w-3.5 h-3.5 rounded accent-primary"
                  />
                  <span className="text-xs text-foreground group-hover:text-primary transition-colors">
                    {kpi.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Charts */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Gráficos Visíveis</p>
            <div className="space-y-2">
              {CHART_OPTIONS.map((chart) => (
                <label key={chart.id} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={visibleCharts.includes(chart.id)}
                    onChange={() => toggle(visibleCharts, setVisibleCharts, chart.id)}
                    className="w-3.5 h-3.5 rounded accent-primary"
                  />
                  <span className="text-xs text-foreground group-hover:text-primary transition-colors">
                    {chart.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Widgets */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Widgets Visíveis</p>
            <div className="space-y-2">
              {WIDGET_OPTIONS.map((widget) => (
                <label key={widget.id} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={visibleWidgets.includes(widget.id)}
                    onChange={() => toggle(visibleWidgets, setVisibleWidgets, widget.id)}
                    className="w-3.5 h-3.5 rounded accent-primary"
                  />
                  <span className="text-xs text-foreground group-hover:text-primary transition-colors">
                    {widget.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 text-xs font-medium border border-border rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-60"
            >
              <Save size={13} />
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
