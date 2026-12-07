'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { errorMessage } from '@/lib/errors';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Users,
  Plus,
  ThumbsUp,
  ThumbsDown,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  MapPin,
  ShoppingCart,
  Search,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────
interface CrowdsourcedReport {
  id: string;
  user_id: string;
  product_id: string | null;
  product_name: string;
  barcode: string | null;
  chain_id: string | null;
  chain_name: string | null;
  city: string | null;
  state_code: string | null;
  price: number;
  unit: string | null;
  purchase_date: string;
  notes: string | null;
  status: string;
  upvotes: number;
  downvotes: number;
  created_at: string;
  user_email?: string;
}

interface NewReport {
  product_name: string;
  barcode: string;
  chain_name: string;
  city: string;
  state_code: string;
  price: string;
  unit: string;
  purchase_date: string;
  notes: string;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

const STATUS_CONFIG: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Pendente',
    color: 'text-yellow-400',
    bg: 'bg-yellow-500/10',
    icon: <Clock size={12} className="text-yellow-400" />,
  },
  approved: {
    label: 'Aprovado',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    icon: <CheckCircle2 size={12} className="text-emerald-400" />,
  },
  rejected: {
    label: 'Rejeitado',
    color: 'text-red-400',
    bg: 'bg-red-500/10',
    icon: <XCircle size={12} className="text-red-400" />,
  },
  duplicate: {
    label: 'Duplicado',
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    icon: <AlertCircle size={12} />,
  },
};

const STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
];

const UNITS = ['un', 'kg', 'g', 'L', 'ml', 'dz', 'cx', 'pct', 'frd'];

const EMPTY_FORM: NewReport = {
  product_name: '',
  barcode: '',
  chain_name: '',
  city: '',
  state_code: '',
  price: '',
  unit: 'kg',
  purchase_date: new Date().toISOString().split('T')[0],
  notes: '',
};

// ── Main Component ─────────────────────────────────────────────────────────────
export default function CrowdsourcingPrecosPage() {
  const { user } = useAuth();
  const supabase = createClient();

  const [reports, setReports] = useState<CrowdsourcedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<NewReport>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('crowdsourced_prices')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      setReports(data ?? []);
    } catch (err: unknown) {
      setReports([]);
      setLoadError(errorMessage(err, 'Não foi possível carregar os reportes.'));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const price = parseFloat(form.price.replace(',', '.'));
      if (isNaN(price) || price <= 0) throw new Error('Preço inválido');

      const { error } = await supabase.from('crowdsourced_prices').insert({
        user_id: user.id,
        product_name: form.product_name.trim(),
        barcode: form.barcode.trim() || null,
        chain_name: form.chain_name.trim() || null,
        city: form.city.trim() || null,
        state_code: form.state_code || null,
        price,
        unit: form.unit || null,
        purchase_date: form.purchase_date,
        notes: form.notes.trim() || null,
        status: 'pending',
      });

      if (error) throw error;
      setSubmitSuccess(true);
      setForm(EMPTY_FORM);
      setShowForm(false);
      setTimeout(() => setSubmitSuccess(false), 4000);
      load();
    } catch (err: unknown) {
      setSubmitError(errorMessage(err, 'Não foi possível salvar o reporte. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (reportId: string, vote: 1 | -1) => {
    if (!user || votingId) return;
    setVotingId(reportId);
    try {
      await supabase.from('crowdsourced_votes').upsert(
        {
          report_id: reportId,
          user_id: user.id,
          vote,
        },
        { onConflict: 'report_id,user_id' }
      );

      setReports((prev) =>
        prev.map((r) => {
          if (r.id !== reportId) return r;
          return {
            ...r,
            upvotes: vote === 1 ? r.upvotes + 1 : r.upvotes,
            downvotes: vote === -1 ? r.downvotes + 1 : r.downvotes,
          };
        })
      );
    } finally {
      setVotingId(null);
    }
  };

  const filtered = reports.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !r.product_name.toLowerCase().includes(q) &&
        !(r.chain_name ?? '').toLowerCase().includes(q) &&
        !(r.city ?? '').toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });

  // KPIs
  const approvedCount = reports.filter((r) => r.status === 'approved').length;
  const pendingCount = reports.filter((r) => r.status === 'pending').length;
  const totalUpvotes = reports.reduce((s, r) => s + r.upvotes, 0);
  const uniqueProducts = new Set(reports.map((r) => r.product_name.toLowerCase())).size;

  return (
    <RoleGuard minRole="viewer">
      <AppLayout>
        <div className="p-6 space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Users size={22} className="text-blue-400" />
                <h1 className="text-2xl font-bold text-foreground">Crowdsourcing de Preços</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Usuários registrados reportam preços de produtos que o scanner ainda não cobre
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={load}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 text-sm text-muted-foreground transition-colors disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
              {user && (
                <button
                  aria-expanded={showForm}
                  onClick={() => setShowForm((v) => !v)}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
                >
                  <Plus size={14} />
                  Reportar Preço
                </button>
              )}
            </div>
          </div>

          {/* Success banner */}
          {submitSuccess && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm">
              <CheckCircle2 size={16} />
              Preço reportado com sucesso! Aguardando revisão.
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="flex items-center gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm"
            >
              <AlertCircle size={16} />
              Erro ao carregar dados: {loadError}
            </div>
          )}

          <div className="flex items-start gap-3 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/30 text-yellow-300 text-xs">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>
              Os preços desta página foram informados por usuários e não vêm da varredura
              automática. Só os reportes aprovados são considerados confiáveis.
            </span>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Aprovados',
                value: approvedCount,
                color: 'text-emerald-400',
                bg: 'bg-emerald-500/10',
                icon: <CheckCircle2 size={18} className="text-emerald-400" />,
              },
              {
                label: 'Pendentes',
                value: pendingCount,
                color: 'text-yellow-400',
                bg: 'bg-yellow-500/10',
                icon: <Clock size={18} className="text-yellow-400" />,
              },
              {
                label: 'Produtos Únicos',
                value: uniqueProducts,
                color: 'text-blue-400',
                bg: 'bg-blue-500/10',
                icon: <ShoppingCart size={18} className="text-blue-400" />,
              },
              {
                label: 'Total de Votos',
                value: totalUpvotes,
                color: 'text-purple-400',
                bg: 'bg-purple-500/10',
                icon: <ThumbsUp size={18} className="text-purple-400" />,
              },
            ].map((kpi) => (
              <div key={kpi.label} className={`rounded-xl border border-border p-4 ${kpi.bg}`}>
                <div className="flex items-center gap-2 mb-2">
                  {kpi.icon}
                  <span className="text-xs text-muted-foreground">{kpi.label}</span>
                </div>
                <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Report Form */}
          {showForm && user && (
            <div className="bg-card border border-border rounded-xl p-5">
              <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                <Plus size={14} className="text-primary" />
                Novo Reporte de Preço
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-produto"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Produto *
                    </label>
                    <input
                      id="crowdsourcing-precos-produto"
                      required
                      value={form.product_name}
                      onChange={(e) => setForm((p) => ({ ...p, product_name: e.target.value }))}
                      placeholder="Ex: Pão Francês 1kg"
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-codigo-de-barras"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Código de Barras
                    </label>
                    <input
                      id="crowdsourcing-precos-codigo-de-barras"
                      value={form.barcode}
                      onChange={(e) => setForm((p) => ({ ...p, barcode: e.target.value }))}
                      placeholder="Ex: 7891234567890"
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-preco-r"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Preço (R$) *
                    </label>
                    <input
                      id="crowdsourcing-precos-preco-r"
                      required
                      value={form.price}
                      onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                      placeholder="Ex: 4,50"
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-unidade"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Unidade
                    </label>
                    <select
                      id="crowdsourcing-precos-unidade"
                      value={form.unit}
                      onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-rede-loja"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Rede / Loja
                    </label>
                    <input
                      id="crowdsourcing-precos-rede-loja"
                      value={form.chain_name}
                      onChange={(e) => setForm((p) => ({ ...p, chain_name: e.target.value }))}
                      placeholder="Ex: Feira Livre, Padaria Central"
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-cidade"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Cidade
                    </label>
                    <input
                      id="crowdsourcing-precos-cidade"
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="Ex: Maceió"
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-estado"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Estado
                    </label>
                    <select
                      id="crowdsourcing-precos-estado"
                      value={form.state_code}
                      onChange={(e) => setForm((p) => ({ ...p, state_code: e.target.value }))}
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground"
                    >
                      <option value="">Selecionar…</option>
                      {STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="crowdsourcing-precos-data-da-compra"
                      className="text-xs text-muted-foreground mb-1 block"
                    >
                      Data da Compra *
                    </label>
                    <input
                      id="crowdsourcing-precos-data-da-compra"
                      required
                      type="date"
                      value={form.purchase_date}
                      onChange={(e) => setForm((p) => ({ ...p, purchase_date: e.target.value }))}
                      className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="crowdsourcing-precos-observacoes"
                    className="text-xs text-muted-foreground mb-1 block"
                  >
                    Observações
                  </label>
                  <textarea
                    id="crowdsourcing-precos-observacoes"
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Promoção, condição especial, etc."
                    rows={2}
                    className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                  />
                </div>
                {submitError && <p className="text-xs text-red-400">{submitError}</p>}
                <div className="flex items-center gap-3 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="px-4 py-2 rounded-lg bg-muted text-muted-foreground text-sm hover:bg-muted/80 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      <Plus size={14} />
                    )}
                    Enviar Reporte
                  </button>
                </div>
              </form>
            </div>
          )}

          {!user && (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 text-sm">
              <AlertCircle size={16} />
              Faça login para reportar preços e contribuir com a comunidade.
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-48">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                aria-label="Buscar produto"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar produto, rede ou cidade…"
                className="w-full bg-muted border border-border rounded-lg pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex gap-1.5">
              {(['all', 'pending', 'approved', 'rejected'] as StatusFilter[]).map((s) => (
                <button
                  aria-pressed={statusFilter === s}
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${statusFilter === s ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                >
                  {s === 'all' ? 'Todos' : (STATUS_CONFIG[s]?.label ?? s)}
                </button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">{filtered.length} reportes</span>
          </div>

          {/* Reports list */}
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <RefreshCw size={20} className="animate-spin mr-2" />
              Carregando reportes…
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              {reports.length === 0
                ? 'Ainda não há reportes de preço. Seja o primeiro a contribuir.'
                : 'Nenhum reporte encontrado.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((r) => {
                const statusCfg = STATUS_CONFIG[r.status] ?? STATUS_CONFIG.pending;
                const isExpanded = expandedId === r.id;
                const score = r.upvotes - r.downvotes;
                const daysAgo = Math.floor(
                  (Date.now() - new Date(r.created_at).getTime()) / 86400000
                );
                return (
                  <div
                    key={r.id}
                    className="bg-card border border-border rounded-xl overflow-hidden"
                  >
                    <button
                      className="w-full text-left p-4"
                      onClick={() => setExpandedId(isExpanded ? null : r.id)}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5 p-1.5 rounded-lg bg-blue-500/10">
                            <ShoppingCart size={14} className="text-blue-400" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground text-sm">
                              {r.product_name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                              {r.chain_name && (
                                <span className="flex items-center gap-1">
                                  <ShoppingCart size={10} />
                                  {r.chain_name}
                                </span>
                              )}
                              {(r.city || r.state_code) && (
                                <span className="flex items-center gap-1">
                                  <MapPin size={10} />
                                  {[r.city, r.state_code].filter(Boolean).join(', ')}
                                </span>
                              )}
                              <span>{daysAgo === 0 ? 'hoje' : `há ${daysAgo}d`}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="font-bold text-foreground text-lg">
                              {r.price.toLocaleString('pt-BR', {
                                style: 'currency',
                                currency: 'BRL',
                              })}
                            </p>
                            {r.unit && <p className="text-xs text-muted-foreground">/{r.unit}</p>}
                          </div>
                          <span
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}
                          >
                            {statusCfg.icon}
                            {statusCfg.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-500/10 text-yellow-400">
                            Reporte de usuário
                          </span>
                          {isExpanded ? (
                            <ChevronUp size={14} className="text-muted-foreground" />
                          ) : (
                            <ChevronDown size={14} className="text-muted-foreground" />
                          )}
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border p-4 bg-muted/20">
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div className="space-y-1 text-sm">
                            {r.barcode && (
                              <p className="text-xs text-muted-foreground">
                                Código:{' '}
                                <span className="text-foreground font-mono">{r.barcode}</span>
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Data da compra:{' '}
                              <span className="text-foreground">
                                {new Date(r.purchase_date).toLocaleDateString('pt-BR')}
                              </span>
                            </p>
                            {r.notes && (
                              <p className="text-xs text-muted-foreground">
                                Obs: <span className="text-foreground">{r.notes}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span
                              className={`text-sm font-semibold ${score > 0 ? 'text-emerald-400' : score < 0 ? 'text-red-400' : 'text-muted-foreground'}`}
                            >
                              Score: {score > 0 ? '+' : ''}
                              {score}
                            </span>
                            <button
                              onClick={() => handleVote(r.id, 1)}
                              disabled={votingId === r.id}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 text-xs hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                            >
                              <ThumbsUp size={12} />
                              {r.upvotes}
                            </button>
                            <button
                              onClick={() => handleVote(r.id, -1)}
                              disabled={votingId === r.id}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 text-xs hover:bg-red-500/20 transition-colors disabled:opacity-50"
                            >
                              <ThumbsDown size={12} />
                              {r.downvotes}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AppLayout>
    </RoleGuard>
  );
}
