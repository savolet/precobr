'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Store,
  Save,
  CheckCircle2,
  AlertTriangle,
  Search,
  PlugZap,
  ExternalLink,
  Loader2,
  ChevronDown,
  ChevronUp,
  X,
  Power,
  PowerOff,
  Layers,
} from 'lucide-react';
import {
  fetchChains,
  fetchChainStoreConfigs,
  saveChainStoreConfigs,
  testChainStoreConfig,
  ChainStoreConfig,
  ChainScraperOptions,
  StoreTestDetails,
} from '@/lib/services/dbService';

interface ChainRow {
  id: string;
  name: string;
  short_name: string;
  color: string;
  enabled: boolean;
  last_scan: string | null;
  coverage_rate: number;
}

type ScraperType = ChainStoreConfig['scraper_type'];
type FilterKey = 'all' | 'configured' | 'missing' | 'failing';

const SCRAPER_LABELS: Record<ScraperType, string> = {
  vtex: 'VTEX (catálogo público)',
  magento: 'Magento (busca / GraphQL)',
  html_regex: 'HTML personalizado (regex)',
  carrefour: 'Carrefour (VTEX IO)',
  assai: 'Assaí (VTEX IO)',
  pao_de_acucar: 'Pão de Açúcar / GPA',
  custom: 'Personalizado (regex)',
  none: 'Sem scraper',
};

const OPTION_SCRAPERS: ScraperType[] = ['magento', 'html_regex', 'custom', 'pao_de_acucar'];
const REGEX_SCRAPERS: ScraperType[] = ['html_regex', 'custom'];

function emptyConfig(chainId: string): ChainStoreConfig {
  return {
    chain_id: chainId,
    store_url: null,
    scraper_type: 'none',
    scraper_options: null,
    is_active: true,
    request_delay_ms: 150,
    max_requests: 80,
    notes: null,
    last_test_status: null,
    last_test_at: null,
    last_test_message: null,
  };
}

function isConfigured(c: ChainStoreConfig | undefined): boolean {
  return !!c && c.scraper_type !== 'none' && !!c.store_url?.trim();
}

function sameConfig(a: ChainStoreConfig, b: ChainStoreConfig): boolean {
  return (
    (a.store_url ?? '') === (b.store_url ?? '') &&
    a.scraper_type === b.scraper_type &&
    JSON.stringify(a.scraper_options ?? {}) === JSON.stringify(b.scraper_options ?? {}) &&
    a.is_active === b.is_active &&
    a.request_delay_ms === b.request_delay_ms &&
    a.max_requests === b.max_requests &&
    (a.notes ?? '') === (b.notes ?? '')
  );
}

export default function LojasScrapersPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <LojasScrapersContent />
      </RoleGuard>
    </AppLayout>
  );
}

function LojasScrapersContent() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chains, setChains] = useState<ChainRow[]>([]);
  const [configs, setConfigs] = useState<Record<string, ChainStoreConfig>>({});
  const [original, setOriginal] = useState<Record<string, ChainStoreConfig>>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testingAll, setTestingAll] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDelay, setBulkDelay] = useState('');
  const [bulkLimit, setBulkLimit] = useState('');
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [testTerm, setTestTerm] = useState('arroz');
  const [details, setDetails] = useState<Record<string, StoreTestDetails>>({});
  const [detailsOpen, setDetailsOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    async function load() {
      setLoading(true);
      setLoadError(null);
      const [chainsData, cfgData] = await Promise.all([fetchChains(), fetchChainStoreConfigs()]);
      if (!chainsData) {
        setLoadError('Não foi possível carregar as redes.');
        setLoading(false);
        return;
      }
      if (!cfgData) {
        setLoadError(
          'Não foi possível carregar as configurações de lojas. Verifique se a migração chain_store_configs foi aplicada.'
        );
        setLoading(false);
        return;
      }
      const rows: ChainRow[] = (chainsData as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        name: String(c.name ?? ''),
        short_name: String(c.short_name ?? c.name ?? ''),
        color: String(c.color ?? '#6B7280'),
        enabled: !!c.enabled,
        last_scan: (c.last_scan as string | null) ?? null,
        coverage_rate: Number(c.coverage_rate ?? 0),
      }));
      const map: Record<string, ChainStoreConfig> = {};
      rows.forEach((r) => {
        map[r.id] = emptyConfig(r.id);
      });
      cfgData.forEach((c) => {
        map[c.chain_id] = c;
      });
      setChains(rows);
      setConfigs(map);
      setOriginal(JSON.parse(JSON.stringify(map)) as Record<string, ChainStoreConfig>);
      setLoading(false);
    }
    load();
  }, []);

  const dirtyIds = useMemo(
    () =>
      chains
        .filter(
          (c) => original[c.id] && configs[c.id] && !sameConfig(configs[c.id], original[c.id])
        )
        .map((c) => c.id),
    [chains, configs, original]
  );

  const stats = useMemo(() => {
    const total = chains.length;
    const configured = chains.filter((c) => isConfigured(configs[c.id])).length;
    const ok = chains.filter((c) => configs[c.id]?.last_test_status === 'ok').length;
    const failing = chains.filter((c) => {
      const s = configs[c.id]?.last_test_status;
      return s === 'blocked' || s === 'error';
    }).length;
    return { total, configured, missing: total - configured, ok, failing };
  }, [chains, configs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chains.filter((c) => {
      const cfg = configs[c.id];
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.short_name.toLowerCase().includes(q) &&
        !c.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (filter === 'configured') return isConfigured(cfg);
      if (filter === 'missing') return !isConfigured(cfg);
      if (filter === 'failing')
        return cfg?.last_test_status === 'blocked' || cfg?.last_test_status === 'error';
      return true;
    });
  }, [chains, configs, search, filter]);

  const selectedIds = useMemo(
    () => chains.filter((c) => selected.has(c.id)).map((c) => c.id),
    [chains, selected]
  );
  const selectedTestable = useMemo(
    () => selectedIds.filter((id) => isConfigured(configs[id])),
    [selectedIds, configs]
  );
  const allFilteredSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.id));
  const someFilteredSelected = filtered.some((c) => selected.has(c.id));

  const groups = useMemo(() => {
    const map = new Map<ScraperType, string[]>();
    filtered.forEach((c) => {
      const t = (configs[c.id]?.scraper_type ?? 'none') as ScraperType;
      map.set(t, [...(map.get(t) ?? []), c.id]);
    });
    return Array.from(map.entries());
  }, [filtered, configs]);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllFiltered() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) filtered.forEach((c) => next.delete(c.id));
      else filtered.forEach((c) => next.add(c.id));
      return next;
    });
  }

  function selectGroup(ids: string[]) {
    setSelected((prev) => {
      const next = new Set(prev);
      const allIn = ids.every((id) => next.has(id));
      ids.forEach((id) => (allIn ? next.delete(id) : next.add(id)));
      return next;
    });
  }

  function bulkUpdate(patch: Partial<ChainStoreConfig>) {
    if (selectedIds.length === 0) return;
    setSaved(false);
    setConfigs((prev) => {
      const next = { ...prev };
      selectedIds.forEach((id) => {
        next[id] = { ...next[id], ...patch };
      });
      return next;
    });
  }

  function applyBulkSettings() {
    const patch: Partial<ChainStoreConfig> = {};
    if (bulkDelay.trim() !== '') {
      patch.request_delay_ms = Math.min(10000, Math.max(0, Number(bulkDelay) || 0));
    }
    if (bulkLimit.trim() !== '') {
      patch.max_requests = Math.min(1000, Math.max(1, Number(bulkLimit) || 1));
    }
    if (Object.keys(patch).length === 0) return;
    bulkUpdate(patch);
    setBulkNotice(
      `Valores aplicados a ${selectedIds.length} rede(s). Clique em Salvar para confirmar.`
    );
    setBulkDelay('');
    setBulkLimit('');
    setTimeout(() => setBulkNotice(null), 4000);
  }

  function applyBulkActive(active: boolean) {
    bulkUpdate({ is_active: active });
    setBulkNotice(
      `${selectedIds.length} rede(s) ${active ? 'ativada(s)' : 'desativada(s)'}. Clique em Salvar para confirmar.`
    );
    setTimeout(() => setBulkNotice(null), 4000);
  }

  async function testSelected() {
    const ids = selectedTestable;
    if (ids.length === 0) return;
    setBulkProgress({ done: 0, total: ids.length });
    const PARALLEL = 4;
    let done = 0;
    for (let i = 0; i < ids.length; i += PARALLEL) {
      await Promise.all(
        ids.slice(i, i + PARALLEL).map(async (id) => {
          await runTest(id);
          done += 1;
          setBulkProgress({ done, total: ids.length });
        })
      );
    }
    setBulkProgress(null);
  }

  function update(chainId: string, patch: Partial<ChainStoreConfig>) {
    setSaved(false);
    setConfigs((prev) => {
      const next = { ...prev[chainId], ...patch };
      if (patch.store_url !== undefined && patch.scraper_type === undefined) {
        const hasUrl = !!(patch.store_url ?? '').trim();
        if (hasUrl && next.scraper_type === 'none') next.scraper_type = 'vtex';
        if (!hasUrl && next.scraper_type !== 'none') next.scraper_type = 'none';
      }
      return { ...prev, [chainId]: next };
    });
  }

  function updateOption(chainId: string, key: keyof ChainScraperOptions, value: string) {
    setSaved(false);
    setConfigs((prev) => {
      const current = prev[chainId];
      const opts: ChainScraperOptions = { ...(current.scraper_options ?? {}) };
      if (value.trim()) opts[key] = value;
      else delete opts[key];
      return {
        ...prev,
        [chainId]: { ...current, scraper_options: Object.keys(opts).length > 0 ? opts : null },
      };
    });
  }

  async function handleSave() {
    if (dirtyIds.length === 0) return;
    setSaving(true);
    setSaveError(null);
    const res = await saveChainStoreConfigs(dirtyIds.map((id) => configs[id]));
    setSaving(false);
    if (!res.ok) {
      setSaveError(res.error ?? 'Erro ao salvar');
      return;
    }
    setOriginal((prev) => {
      const next = { ...prev };
      dirtyIds.forEach((id) => {
        next[id] = JSON.parse(JSON.stringify(configs[id])) as ChainStoreConfig;
      });
      return next;
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  async function runTest(chainId: string): Promise<void> {
    const cfg = configs[chainId];
    if (!cfg?.store_url?.trim()) return;
    setTesting((p) => ({ ...p, [chainId]: true }));
    // make sure the row exists before the API persists the test result
    if (dirtyIds.includes(chainId)) {
      const res = await saveChainStoreConfigs([cfg]);
      if (res.ok)
        setOriginal((prev) => ({
          ...prev,
          [chainId]: JSON.parse(JSON.stringify(cfg)) as ChainStoreConfig,
        }));
    }
    const result = await testChainStoreConfig(
      chainId,
      cfg.store_url,
      cfg.scraper_type,
      cfg.scraper_options,
      testTerm.trim() || 'arroz'
    );
    if (result.details) {
      const d = result.details;
      setDetails((prev) => ({ ...prev, [chainId]: d }));
      if (result.status !== 'ok') setDetailsOpen((prev) => ({ ...prev, [chainId]: true }));
    }
    setConfigs((prev) => ({
      ...prev,
      [chainId]: {
        ...prev[chainId],
        last_test_status: result.status,
        last_test_at: new Date().toISOString(),
        last_test_message: result.message,
      },
    }));
    setOriginal((prev) => ({
      ...prev,
      [chainId]: {
        ...(prev[chainId] ?? emptyConfig(chainId)),
        last_test_status: result.status,
        last_test_at: new Date().toISOString(),
        last_test_message: result.message,
      },
    }));
    setTesting((p) => ({ ...p, [chainId]: false }));
  }

  async function testAllConfigured() {
    setTestingAll(true);
    const ids = chains
      .filter((c) => isConfigured(configs[c.id]) && configs[c.id].is_active)
      .map((c) => c.id);
    const PARALLEL = 4;
    for (let i = 0; i < ids.length; i += PARALLEL) {
      await Promise.all(ids.slice(i, i + PARALLEL).map((id) => runTest(id)));
    }
    setTestingAll(false);
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-7xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando lojas e scrapers...</span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="p-6 max-w-7xl mx-auto">
        <div className="card p-6 flex items-center gap-3 text-danger">
          <AlertTriangle size={18} />
          <span className="text-sm">{loadError}</span>
        </div>
      </div>
    );
  }

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: 'Todas', count: stats.total },
    { key: 'configured', label: 'Com URL', count: stats.configured },
    { key: 'missing', label: 'Sem URL', count: stats.missing },
    { key: 'failing', label: 'Com falha', count: stats.failing },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Store size={22} className="text-primary" />
            <h1 className="page-title">Lojas e Scrapers por Rede</h1>
          </div>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Defina o endereço da loja online e o tipo de scraper de cada rede. As varreduras diária
            e semanal usam estas configurações para buscar preços diretamente nas lojas.
          </p>
        </div>
        <div className="flex items-end gap-2 flex-wrap">
          <label className="block">
            <span className="metric-label block mb-1">Termo de validação</span>
            <input
              type="text"
              value={testTerm}
              onChange={(e) => setTestTerm(e.target.value)}
              maxLength={60}
              placeholder="arroz"
              className="input-base py-1.5 text-sm !w-36"
              aria-label="Termo usado na validação dos seletores"
            />
          </label>
          <button
            type="button"
            onClick={testAllConfigured}
            disabled={testingAll || stats.configured === 0}
            className="btn-secondary flex items-center gap-2 text-sm disabled:opacity-50"
          >
            {testingAll ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />}
            Validar todas
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || dirtyIds.length === 0}
            className="btn-primary flex items-center gap-2 text-sm disabled:opacity-50"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Salvar{dirtyIds.length > 0 ? ` (${dirtyIds.length})` : ''}
          </button>
        </div>
      </div>

      {saved && (
        <div className="card p-3 flex items-center gap-2 text-success text-sm">
          <CheckCircle2 size={16} /> Configurações salvas. A próxima varredura já usará os novos
          endereços.
        </div>
      )}
      {saveError && (
        <div role="alert" className="card p-3 flex items-center gap-2 text-danger text-sm">
          <AlertTriangle size={16} /> {saveError}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <div className="metric-label">Redes cadastradas</div>
          <div className="text-2xl font-semibold text-foreground mt-1">{stats.total}</div>
        </div>
        <div className="card p-4">
          <div className="metric-label">Com loja configurada</div>
          <div className="text-2xl font-semibold text-foreground mt-1">
            {stats.configured}
            <span className="text-sm text-muted-foreground font-normal"> / {stats.total}</span>
          </div>
        </div>
        <div className="card p-4">
          <div className="metric-label">Teste OK</div>
          <div className="text-2xl font-semibold text-success mt-1">{stats.ok}</div>
        </div>
        <div className="card p-4">
          <div className="metric-label">Bloqueadas / com erro</div>
          <div className="text-2xl font-semibold text-danger mt-1">{stats.failing}</div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div className="card p-4 border-primary/40 bg-primary/5 sticky top-2 z-20 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Layers size={16} className="text-primary" />
              {selectedIds.length} rede(s) selecionada(s)
              {bulkProgress && (
                <span className="text-xs text-muted-foreground font-normal">
                  Testando {bulkProgress.done}/{bulkProgress.total}...
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <X size={13} /> Limpar seleção
            </button>
          </div>
          <div className="flex items-end gap-3 flex-wrap">
            <button
              type="button"
              onClick={testSelected}
              disabled={!!bulkProgress || selectedTestable.length === 0}
              className="btn-secondary inline-flex items-center gap-2 text-sm disabled:opacity-50"
            >
              {bulkProgress ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <PlugZap size={14} />
              )}
              Validar selecionadas ({selectedTestable.length})
            </button>
            <div className="flex items-end gap-2">
              <label className="block">
                <span className="metric-label block mb-1">Atraso (ms)</span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={bulkDelay}
                  onChange={(e) => setBulkDelay(e.target.value)}
                  placeholder="manter"
                  className="input-base py-1.5 text-sm !w-24"
                />
              </label>
              <label className="block">
                <span className="metric-label block mb-1">Máx. req.</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={bulkLimit}
                  onChange={(e) => setBulkLimit(e.target.value)}
                  placeholder="manter"
                  className="input-base py-1.5 text-sm !w-24"
                />
              </label>
              <button
                type="button"
                onClick={applyBulkSettings}
                disabled={bulkDelay.trim() === '' && bulkLimit.trim() === ''}
                className="btn-primary text-sm disabled:opacity-50"
              >
                Aplicar
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyBulkActive(true)}
                className="btn-secondary inline-flex items-center gap-1.5 text-sm"
              >
                <Power size={14} /> Ativar
              </button>
              <button
                type="button"
                onClick={() => applyBulkActive(false)}
                className="btn-secondary inline-flex items-center gap-1.5 text-sm"
              >
                <PowerOff size={14} /> Desativar
              </button>
            </div>
          </div>
          {bulkNotice && <div className="text-xs text-success">{bulkNotice}</div>}
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="p-4 flex items-center justify-between gap-3 flex-wrap border-b border-border">
          <div className="flex items-center gap-1 flex-wrap">
            {filterTabs.map((t) => (
              <button
                aria-pressed={filter === t.key}
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  filter === t.key
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-foreground border-border hover:bg-muted'
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Buscar loja"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar rede..."
              className="input-base pl-9 py-1.5 text-sm !w-64"
            />
          </div>
        </div>

        {groups.length > 0 && (
          <div className="px-4 py-2 flex items-center gap-2 flex-wrap border-b border-border bg-muted/30">
            <span className="text-xs text-muted-foreground">Selecionar grupo:</span>
            {groups.map(([type, ids]) => {
              const allIn = ids.every((id) => selected.has(id));
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => selectGroup(ids)}
                  className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                    allIn
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {SCRAPER_LABELS[type]} ({ids.length})
                </button>
              );
            })}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 text-left">
                <th scope="col" className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allFilteredSelected && someFilteredSelected;
                    }}
                    onChange={toggleAllFiltered}
                    className="w-4 h-4 accent-primary"
                    aria-label="Selecionar todas as redes filtradas"
                  />
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Rede
                </th>
                <th scope="col" className="px-4 py-3 metric-label min-w-[240px]">
                  URL da loja
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Scraper
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Atraso (ms)
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Máx. req.
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Ativo
                </th>
                <th scope="col" className="px-4 py-3 metric-label">
                  Último teste
                </th>
                <th scope="col" className="px-4 py-3 metric-label text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhuma rede encontrada para este filtro.
                  </td>
                </tr>
              )}
              {filtered.map((chain) => {
                const cfg = configs[chain.id] ?? emptyConfig(chain.id);
                const dirty = dirtyIds.includes(chain.id);
                const isTesting = !!testing[chain.id];
                const hasUrl = !!cfg.store_url?.trim();
                const statusCls =
                  cfg.last_test_status === 'ok'
                    ? 'text-success'
                    : cfg.last_test_status === 'blocked'
                      ? 'text-warning'
                      : cfg.last_test_status === 'error'
                        ? 'text-danger'
                        : 'text-muted-foreground';
                const statusLabel =
                  cfg.last_test_status === 'ok'
                    ? 'OK'
                    : cfg.last_test_status === 'blocked'
                      ? 'Bloqueada'
                      : cfg.last_test_status === 'error'
                        ? 'Erro'
                        : 'Não testada';
                return (
                  <React.Fragment key={chain.id}>
                    <tr
                      className={`border-t border-border ${dirty ? 'bg-primary/5' : ''} ${
                        selected.has(chain.id) ? 'bg-primary/10' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selected.has(chain.id)}
                          onChange={() => toggleOne(chain.id)}
                          className="w-4 h-4 accent-primary"
                          aria-label={`Selecionar ${chain.short_name}`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: chain.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">
                              {chain.short_name}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {chain.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={cfg.store_url ?? ''}
                            onChange={(e) => update(chain.id, { store_url: e.target.value })}
                            placeholder="www.exemplo.com.br"
                            className="input-base py-1.5 text-sm"
                            aria-label={`URL da loja ${chain.short_name}`}
                          />
                          {hasUrl && (
                            <a
                              href={`https://${cfg.store_url!.trim().replace(/^https?:\/\//i, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-muted-foreground hover:text-primary"
                              aria-label="Abrir loja"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={cfg.scraper_type}
                          onChange={(e) =>
                            update(chain.id, { scraper_type: e.target.value as ScraperType })
                          }
                          className="input-base py-1.5 text-sm"
                          aria-label={`Scraper ${chain.short_name}`}
                        >
                          {(Object.keys(SCRAPER_LABELS) as ScraperType[]).map((k) => (
                            <option key={k} value={k}>
                              {SCRAPER_LABELS[k]}
                            </option>
                          ))}
                        </select>
                        {OPTION_SCRAPERS.includes(cfg.scraper_type) && (
                          <button
                            type="button"
                            onClick={() => setExpanded((p) => ({ ...p, [chain.id]: !p[chain.id] }))}
                            className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            {expanded[chain.id] ? (
                              <ChevronUp size={12} />
                            ) : (
                              <ChevronDown size={12} />
                            )}
                            Opções do parser
                          </button>
                        )}
                        {OPTION_SCRAPERS.includes(cfg.scraper_type) && expanded[chain.id] && (
                          <div className="mt-2 space-y-1.5 min-w-[260px]">
                            <input
                              type="text"
                              value={cfg.scraper_options?.search_path ?? ''}
                              onChange={(e) =>
                                updateOption(chain.id, 'search_path', e.target.value)
                              }
                              placeholder="Caminho de busca, ex.: /busca?q={q}"
                              className="input-base py-1 text-xs font-mono"
                              aria-label="Caminho de busca"
                            />
                            {REGEX_SCRAPERS.includes(cfg.scraper_type) && (
                              <>
                                <input
                                  type="text"
                                  value={cfg.scraper_options?.item_regex ?? ''}
                                  onChange={(e) =>
                                    updateOption(chain.id, 'item_regex', e.target.value)
                                  }
                                  placeholder="Regex do bloco do produto (opcional)"
                                  className="input-base py-1 text-xs font-mono"
                                  aria-label="Regex do bloco do produto"
                                />
                                <input
                                  type="text"
                                  value={cfg.scraper_options?.name_regex ?? ''}
                                  onChange={(e) =>
                                    updateOption(chain.id, 'name_regex', e.target.value)
                                  }
                                  placeholder='Regex do nome, ex.: class="name">([^<]+)<'
                                  className="input-base py-1 text-xs font-mono"
                                  aria-label="Regex do nome"
                                />
                                <input
                                  type="text"
                                  value={cfg.scraper_options?.price_regex ?? ''}
                                  onChange={(e) =>
                                    updateOption(chain.id, 'price_regex', e.target.value)
                                  }
                                  placeholder="Regex do preço, ex.: R\$\s*([\d.,]+)"
                                  className="input-base py-1 text-xs font-mono"
                                  aria-label="Regex do preço"
                                />
                                <input
                                  type="text"
                                  value={cfg.scraper_options?.link_regex ?? ''}
                                  onChange={(e) =>
                                    updateOption(chain.id, 'link_regex', e.target.value)
                                  }
                                  placeholder='Regex do link (opcional), ex.: href="([^"]+)"'
                                  className="input-base py-1 text-xs font-mono"
                                  aria-label="Regex do link"
                                />
                              </>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          step={50}
                          value={cfg.request_delay_ms}
                          onChange={(e) =>
                            update(chain.id, {
                              request_delay_ms: Math.min(
                                10000,
                                Math.max(0, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="input-base py-1.5 text-sm !w-24"
                          aria-label="Atraso entre requisições"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={cfg.max_requests}
                          onChange={(e) =>
                            update(chain.id, {
                              max_requests: Math.min(
                                1000,
                                Math.max(1, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="input-base py-1.5 text-sm !w-20"
                          aria-label="Máximo de requisições"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={cfg.is_active}
                          onChange={(e) => update(chain.id, { is_active: e.target.checked })}
                          className="w-4 h-4 accent-primary"
                          aria-label={`Ativar scraper ${chain.short_name}`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className={`text-xs font-medium ${statusCls}`}>{statusLabel}</div>
                        {cfg.last_test_message && (
                          <div
                            className="text-xs text-muted-foreground max-w-[220px] truncate"
                            title={cfg.last_test_message}
                          >
                            {cfg.last_test_message}
                          </div>
                        )}
                        {details[chain.id] && (
                          <button
                            type="button"
                            onClick={() =>
                              setDetailsOpen((p) => ({ ...p, [chain.id]: !p[chain.id] }))
                            }
                            className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            {detailsOpen[chain.id] ? (
                              <ChevronUp size={12} />
                            ) : (
                              <ChevronDown size={12} />
                            )}
                            Diagnóstico
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => runTest(chain.id)}
                          disabled={!hasUrl || isTesting || cfg.scraper_type === 'none'}
                          className="btn-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                        >
                          {isTesting ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <PlugZap size={13} />
                          )}
                          Validar
                        </button>
                      </td>
                    </tr>
                    {details[chain.id] && detailsOpen[chain.id] && (
                      <tr className="border-t border-border bg-muted/20">
                        <td colSpan={9} className="px-6 py-4">
                          <ValidationDetails data={details[chain.id]} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Redes sem URL ou com scraper &quot;Sem scraper&quot; aparecem como &quot;sem dados&quot; nas
        varreduras — nenhum preço simulado é gerado. A validação executa os seletores/regex reais do
        parser escolhido (VTEX, Magento, regex ou específico da rede) contra a URL da loja usando o
        termo de validação, e mostra qual regex ou seletor falhou, com amostra dos produtos
        extraídos. Lojas que bloqueiam acesso automatizado aparecem como &quot;Bloqueada&quot;.
      </p>
    </div>
  );
}

function ValidationDetails({ data }: { data: StoreTestDetails }) {
  const levelCls = (l: 'ok' | 'warn' | 'error') =>
    l === 'ok' ? 'text-success' : l === 'warn' ? 'text-warning' : 'text-danger';
  const levelIcon = (l: 'ok' | 'warn' | 'error') =>
    l === 'ok' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground">
        {data.term && (
          <span>
            Termo: <span className="font-mono text-foreground">{data.term}</span>
          </span>
        )}
        {typeof data.durationMs === 'number' && <span>Duração: {data.durationMs} ms</span>}
        {data.testedUrl && (
          <span className="font-mono break-all">
            URL: <span className="text-foreground">{data.testedUrl}</span>
          </span>
        )}
      </div>
      <ul className="space-y-1">
        {data.checks.map((c, i) => (
          <li
            key={`${c.label}-${i}`}
            className={`flex items-start gap-2 text-xs ${levelCls(c.level)}`}
          >
            <span className="mt-0.5 flex-shrink-0">{levelIcon(c.level)}</span>
            <span>
              <span className="font-medium">{c.label}:</span>{' '}
              <span className="text-foreground/80">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {data.samples.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1 pr-4 font-medium">
                  Produto extraído
                </th>
                <th scope="col" className="py-1 pr-4 font-medium">
                  Preço
                </th>
                <th scope="col" className="py-1 font-medium">
                  Link
                </th>
              </tr>
            </thead>
            <tbody>
              {data.samples.map((s, i) => (
                <tr key={`${s.name}-${i}`} className="border-t border-border">
                  <td className="py-1 pr-4 text-foreground">{s.name}</td>
                  <td className="py-1 pr-4 text-foreground whitespace-nowrap">
                    R$ {s.price.toFixed(2).replace('.', ',')}
                  </td>
                  <td
                    className="py-1 text-muted-foreground font-mono truncate max-w-[280px]"
                    title={s.url}
                  >
                    {s.url}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
