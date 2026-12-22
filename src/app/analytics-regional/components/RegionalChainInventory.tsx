'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Store,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  MapPin,
  Search,
  Loader2,
  Database,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { operatingStates, stateOrReachFilter } from '@/lib/chainStates';
import { logAuditEvent } from '@/lib/auditLogger';

interface RegionalChainInventoryProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface ChainEntry {
  id: string;
  name: string;
  state: string;
  coverage_region: string;
  headquarters_city: string;
  store_count: number;
  active: boolean;
  last_scan: string | null;
}

interface NewChainForm {
  name: string;
  state: string;
  coverage_region: string;
  headquarters_city: string;
  store_count: string;
}

const REGION_BY_STATE: Record<string, string> = {
  RS: 'Sul',
  SC: 'Sul',
  PR: 'Sul',
  SP: 'Sudeste',
  RJ: 'Sudeste',
  MG: 'Sudeste',
  ES: 'Sudeste',
  GO: 'Centro-Oeste',
  MT: 'Centro-Oeste',
  MS: 'Centro-Oeste',
  DF: 'Centro-Oeste',
  AM: 'Norte',
  PA: 'Norte',
  RO: 'Norte',
  AC: 'Norte',
  RR: 'Norte',
  AP: 'Norte',
  TO: 'Norte',
  BA: 'Nordeste',
  PE: 'Nordeste',
  CE: 'Nordeste',
  MA: 'Nordeste',
  PB: 'Nordeste',
  RN: 'Nordeste',
  AL: 'Nordeste',
  SE: 'Nordeste',
  PI: 'Nordeste',
};

function emptyForm(state: string): NewChainForm {
  return {
    name: '',
    state,
    coverage_region: REGION_BY_STATE[state] ?? '',
    headquarters_city: '',
    store_count: '1',
  };
}

export default function RegionalChainInventory({
  selectedStates,
  refreshKey,
}: RegionalChainInventoryProps) {
  const [chains, setChains] = useState<ChainEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<NewChainForm>(emptyForm(selectedStates[0] ?? 'RS'));
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [populatingAll, setPopulatingAll] = useState(false);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = createClient();
      let query = supabase
        .from('supermarket_chains')
        .select(
          'id, name, state, reach_states, coverage_region, headquarters_city, stores, enabled, last_scan'
        )
        .order('name');

      if (selectedStates.length > 0) {
        query = query.or(stateOrReachFilter(selectedStates));
      }

      const { data, error } = await query.limit(200);
      if (error) throw new Error(error.message);

      const mapped: ChainEntry[] = (data ?? []).map((c: Record<string, unknown>) => ({
        id: String(c.id),
        name: String(c.name ?? ''),
        state:
          (c.state as string | null) ??
          (operatingStates({ reach_states: c.reach_states as string[] | null }).join('/') || '—'),
        coverage_region: String(c.coverage_region ?? ''),
        headquarters_city: String(c.headquarters_city ?? ''),
        store_count: Number(c.stores ?? 0),
        active: Boolean(c.enabled),
        last_scan: c.last_scan ? String(c.last_scan) : null,
      }));
      setChains(mapped);
    } catch (e: unknown) {
      setChains([]);
      setLoadError(e instanceof Error ? e.message : 'Erro ao carregar redes.');
    } finally {
      setLoading(false);
    }
  }, [selectedStates]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function handleAddChain() {
    if (!form.name.trim() || !form.state || !form.headquarters_city.trim()) {
      showToast('error', 'Preencha nome, estado e cidade sede.');
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const slug = form.name
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const payload = {
        id: `chain-${slug}-${form.state.toLowerCase()}`,
        name: form.name.trim(),
        short_name: form.name.trim().slice(0, 24),
        state: form.state,
        coverage_region: form.coverage_region || REGION_BY_STATE[form.state] || '',
        headquarters_city: form.headquarters_city.trim(),
        stores: parseInt(form.store_count) || 1,
        enabled: true,
      };
      const { data, error } = await supabase
        .from('supermarket_chains')
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error(error.message);

      const created: ChainEntry = {
        id: String(data.id),
        name: String(data.name),
        state: String(data.state ?? form.state),
        coverage_region: String(data.coverage_region ?? ''),
        headquarters_city: String(data.headquarters_city ?? ''),
        store_count: Number(data.stores ?? 0),
        active: Boolean(data.enabled),
        last_scan: data.last_scan ? String(data.last_scan) : null,
      };
      setChains((prev) => [created, ...prev]);
      await logAuditEvent({
        action: 'regional_chain_added',
        entity_type: 'chain',
        entity_id: data?.id ?? null,
        details: { name: payload.name, state: payload.state },
      });
      showToast('success', `Rede "${form.name}" adicionada ao inventário.`);
      setShowForm(false);
      setForm(emptyForm(selectedStates[0] ?? 'RS'));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro ao adicionar rede.';
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  }

  async function handlePopulateAll() {
    setPopulatingAll(true);
    try {
      await load();
      await logAuditEvent({
        action: 'regional_inventory_populated',
        entity_type: 'chains',
        entity_id: null,
        details: { states: selectedStates.join(',') },
      });
      showToast(
        'success',
        `Inventário regional atualizado para ${selectedStates.length} estado(s).`
      );
    } catch {
      showToast('error', 'Erro ao popular inventário.');
    } finally {
      setPopulatingAll(false);
    }
  }

  async function handleToggleActive(chain: ChainEntry) {
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('supermarket_chains')
        .update({ enabled: !chain.active })
        .eq('id', chain.id);
      if (error) throw new Error(error.message);
      setChains((prev) => prev.map((c) => (c.id === chain.id ? { ...c, active: !c.active } : c)));
    } catch {
      showToast('error', 'Erro ao atualizar rede.');
    }
  }

  const filtered = chains.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.state.toLowerCase().includes(search.toLowerCase()) ||
      c.headquarters_city?.toLowerCase().includes(search.toLowerCase())
  );

  const activeCount = chains.filter((c) => c.active).length;
  const totalStores = chains.reduce((sum, c) => sum + (c.store_count ?? 0), 0);

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-accent/10 text-accent">
            <Store size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Inventário de Redes Regionais</h3>
            <p className="text-xs text-muted-foreground">
              Gerencie as redes cadastradas por estado
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePopulateAll}
            disabled={populatingAll || loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent/10 text-accent border border-accent/20 text-xs font-medium hover:bg-accent/20 transition-colors disabled:opacity-50"
          >
            {populatingAll ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Database size={12} />
            )}
            Popular
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm(selectedStates[0] ?? 'RS'));
              setShowForm((v) => !v);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
          >
            <Plus size={12} />
            Adicionar
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            aria-expanded={expanded}
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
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

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Redes', value: chains.length, icon: <Store size={13} /> },
          {
            label: 'Ativas',
            value: activeCount,
            icon: <CheckCircle2 size={13} className="text-success" />,
          },
          {
            label: 'Lojas',
            value: totalStores.toLocaleString('pt-BR'),
            icon: <MapPin size={13} />,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex items-center gap-2 p-2.5 rounded-lg bg-muted/50 border border-border"
          >
            <span className="text-muted-foreground">{stat.icon}</span>
            <div>
              <p className="text-sm font-bold text-foreground">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Add form */}
      {showForm && (
        <div className="border border-border rounded-xl p-4 bg-muted/30 space-y-3">
          <p className="text-xs font-semibold text-foreground">Nova Rede Regional</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="components-nome-da-rede"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Nome da Rede *
              </label>
              <input
                id="components-nome-da-rede"
                type="text"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ex: Supermercado Regional"
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label
                htmlFor="components-estado"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Estado *
              </label>
              <select
                id="components-estado"
                value={form.state}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    state: e.target.value,
                    coverage_region: REGION_BY_STATE[e.target.value] ?? '',
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                {selectedStates.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="components-n-de-lojas"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Nº de Lojas
              </label>
              <input
                id="components-n-de-lojas"
                type="number"
                min="1"
                value={form.store_count}
                onChange={(e) => setForm((f) => ({ ...f, store_count: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="col-span-2">
              <label
                htmlFor="components-cidade-sede"
                className="text-xs text-muted-foreground mb-1 block"
              >
                Cidade Sede *
              </label>
              <input
                id="components-cidade-sede"
                type="text"
                value={form.headquarters_city}
                onChange={(e) => setForm((f) => ({ ...f, headquarters_city: e.target.value }))}
                placeholder="Ex: Porto Alegre"
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleAddChain}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
              Adicionar Rede
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {expanded && (
        <>
          {/* Search */}
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Buscar no inventário de redes"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar rede, estado ou cidade…"
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Table */}
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <AlertTriangle size={28} className="text-destructive mb-2" />
              <p className="text-sm font-medium text-foreground">Erro ao carregar redes</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Store size={28} className="text-muted-foreground mb-2" />
              <p className="text-sm font-medium text-foreground">Nenhuma rede encontrada</p>
              <p className="text-xs text-muted-foreground mt-1">
                Adicione redes ou clique em &quot;Popular&quot; para carregar do banco de dados
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    <th
                      scope="col"
                      className="text-left px-3 py-2 font-semibold text-muted-foreground"
                    >
                      Rede
                    </th>
                    <th
                      scope="col"
                      className="text-left px-3 py-2 font-semibold text-muted-foreground"
                    >
                      Estado
                    </th>
                    <th
                      scope="col"
                      className="text-left px-3 py-2 font-semibold text-muted-foreground hidden sm:table-cell"
                    >
                      Cidade Sede
                    </th>
                    <th
                      scope="col"
                      className="text-right px-3 py-2 font-semibold text-muted-foreground hidden md:table-cell"
                    >
                      Lojas
                    </th>
                    <th
                      scope="col"
                      className="text-center px-3 py-2 font-semibold text-muted-foreground"
                    >
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 20).map((chain, idx) => (
                    <tr
                      key={chain.id}
                      className={`border-b border-border last:border-0 hover:bg-muted/30 transition-colors ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}
                    >
                      <td className="px-3 py-2 font-medium text-foreground">{chain.name}</td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-muted-foreground">{chain.state}</span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                        {chain.headquarters_city ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground hidden md:table-cell">
                        {chain.store_count ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(chain)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${chain.active ? 'bg-success/10 text-success border-success/20 hover:bg-success/20' : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'}`}
                        >
                          {chain.active ? <CheckCircle2 size={10} /> : <AlertTriangle size={10} />}
                          {chain.active ? 'Ativa' : 'Inativa'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length > 20 && (
                <div className="px-3 py-2 text-xs text-muted-foreground text-center border-t border-border bg-muted/30">
                  Exibindo 20 de {filtered.length} redes
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
