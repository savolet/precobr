'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Code2,
  Check,
  X,
  Zap,
  Building2,
  Key,
  Copy,
  BarChart2,
  Globe,
  Lock,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
} from 'lucide-react';

interface PlanFeature {
  label: string;
  free: boolean | string;
  pro: boolean | string;
  enterprise: boolean | string;
}

type PlanSlug = 'free' | 'pro' | 'enterprise';

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  plan: PlanSlug;
  requests: number;
  limit: number;
  createdAt: string;
  lastUsedAt: string | null;
  status: 'active' | 'revoked';
}

interface UsageRow {
  endpoint: string;
  count: number;
  avgMs: number;
}

const PLAN_FEATURES: PlanFeature[] = [
  { label: 'Requisições/mês', free: '1.000', pro: '50.000', enterprise: 'Ilimitado' },
  { label: 'Rate limit', free: '10/min', pro: '100/min', enterprise: '1.000/min' },
  { label: 'Endpoints de produtos', free: true, pro: true, enterprise: true },
  { label: 'Endpoints de preços', free: true, pro: true, enterprise: true },
  { label: 'Endpoint de cesta básica', free: false, pro: true, enterprise: true },
  { label: 'Tendências históricas', free: false, pro: true, enterprise: true },
  { label: 'Dados em tempo real', free: false, pro: true, enterprise: true },
  { label: 'Webhook de alertas', free: false, pro: false, enterprise: true },
  { label: 'Dados regionais', free: false, pro: true, enterprise: true },
  { label: 'Exportação em massa', free: false, pro: false, enterprise: true },
  { label: 'SLA garantido', free: false, pro: '99,5%', enterprise: '99,9%' },
  { label: 'Suporte', free: 'Comunidade', pro: 'E-mail', enterprise: 'Dedicado' },
  { label: 'Acesso a dados de atacado', free: false, pro: true, enterprise: true },
];

const PLAN_CONFIG = {
  free: {
    label: 'Free',
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    border: 'border-border',
    badge: 'bg-muted text-muted-foreground',
  },
  pro: {
    label: 'Pro',
    color: 'text-primary',
    bg: 'bg-primary/5',
    border: 'border-primary',
    badge: 'bg-primary/10 text-primary',
  },
  enterprise: {
    label: 'Enterprise',
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    border: 'border-purple-300',
    badge: 'bg-purple-100 text-purple-700',
  },
};

const ENDPOINTS = [
  {
    method: 'GET',
    path: '/api/v1/products',
    description: 'Lista produtos com preços médios',
    plan: 'free',
  },
  {
    method: 'GET',
    path: '/api/v1/products/{id}',
    description: 'Detalhes de um produto específico',
    plan: 'free',
  },
  {
    method: 'GET',
    path: '/api/v1/chains',
    description: 'Lista redes e supermercados',
    plan: 'free',
  },
  { method: 'GET', path: '/api/v1/basket', description: 'Preços da cesta básica', plan: 'pro' },
  {
    method: 'GET',
    path: '/api/v1/price-trends',
    description: 'Tendências históricas de preços',
    plan: 'pro',
  },
  {
    method: 'GET',
    path: '/api/v1/wholesale',
    description: 'Preços de atacado por rede',
    plan: 'pro',
  },
  {
    method: 'GET',
    path: '/api/v1/regional',
    description: 'Variação de preços por região',
    plan: 'pro',
  },
  {
    method: 'POST',
    path: '/api/v1/webhooks',
    description: 'Configurar alertas via webhook',
    plan: 'enterprise',
  },
  {
    method: 'GET',
    path: '/api/v1/bulk-export',
    description: 'Exportação em massa de dados',
    plan: 'enterprise',
  },
];

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-green-100 text-green-700',
  POST: 'bg-blue-100 text-blue-700',
  PUT: 'bg-yellow-100 text-yellow-700',
  DELETE: 'bg-red-100 text-red-700',
};

const PLAN_ENDPOINT_COLORS: Record<string, string> = {
  free: 'bg-muted text-muted-foreground',
  pro: 'bg-primary/10 text-primary',
  enterprise: 'bg-purple-100 text-purple-700',
};

interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  requests_this_month: number | null;
  last_used_at: string | null;
  status: string;
  created_at: string | null;
  api_plans: { slug: string; requests_per_month: number | null } | null;
}

export default function ApiPlanosPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'planos' | 'chaves' | 'endpoints' | 'docs'>('planos');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [revealed, setRevealed] = useState<{ id: string; key: string } | null>(null);

  const loadKeys = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { data, error: qErr } = await supabase
      .from('api_keys')
      .select(
        'id, name, key_prefix, requests_this_month, last_used_at, status, created_at, api_plans(slug, requests_per_month)'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (qErr) {
      setError(qErr.message);
      setKeys([]);
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as unknown as ApiKeyRow[];
    setKeys(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        keyPrefix: r.key_prefix,
        plan: (r.api_plans?.slug as PlanSlug) ?? 'free',
        requests: r.requests_this_month ?? 0,
        limit: r.api_plans?.requests_per_month ?? 1000,
        createdAt: r.created_at ? r.created_at.slice(0, 10) : '—',
        lastUsedAt: r.last_used_at,
        status: r.status === 'revoked' ? 'revoked' : 'active',
      }))
    );

    const ids = rows.map((r) => r.id);
    if (ids.length > 0) {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: logs, error: logErr } = await supabase
        .from('api_usage_log')
        .select('endpoint, response_ms')
        .in('api_key_id', ids)
        .gte('created_at', since)
        .limit(5000);
      if (!logErr) {
        const map = new Map<string, { count: number; ms: number }>();
        (logs ?? []).forEach((l: { endpoint: string; response_ms: number | null }) => {
          const cur = map.get(l.endpoint) ?? { count: 0, ms: 0 };
          cur.count += 1;
          cur.ms += l.response_ms ?? 0;
          map.set(l.endpoint, cur);
        });
        setUsage(
          Array.from(map.entries())
            .map(([endpoint, v]) => ({
              endpoint,
              count: v.count,
              avgMs: v.count ? Math.round(v.ms / v.count) : 0,
            }))
            .sort((a, b) => b.count - a.count)
        );
      }
    } else {
      setUsage([]);
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data, error: rpcErr } = await supabase.rpc('create_api_key', {
      p_name: newName,
      p_plan_slug: 'free',
    });
    if (rpcErr) {
      setError(rpcErr.message);
      setBusy(false);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.plain_key) setRevealed({ id: row.id, key: row.plain_key });
    setNewName('');
    setShowNew(false);
    setBusy(false);
    await loadKeys();
  };

  const handleRegenerate = async (id: string) => {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data, error: rpcErr } = await supabase.rpc('regenerate_api_key', { p_key_id: id });
    if (rpcErr) {
      setError(rpcErr.message);
      setBusy(false);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.plain_key) setRevealed({ id: row.id, key: row.plain_key });
    setBusy(false);
    await loadKeys();
  };

  const handleRevoke = async (id: string) => {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error: upErr } = await supabase
      .from('api_keys')
      .update({ status: 'revoked' })
      .eq('id', id)
      .eq('user_id', user?.id ?? '');
    if (upErr) setError(upErr.message);
    setBusy(false);
    await loadKeys();
  };

  return (
    <AppLayout>
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Code2 size={22} className="text-primary" />
              <h1 className="page-title">API com Planos de Acesso</h1>
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                v2.0
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Monetize o acesso à API com planos Free, Pro e Enterprise
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api-publica"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground hover:text-foreground text-sm transition-colors"
            >
              <Globe size={14} />
              API Pública
            </a>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-border">
          {[
            { id: 'planos', label: 'Planos & Preços', icon: <BarChart2 size={14} /> },
            { id: 'chaves', label: 'Minhas Chaves', icon: <Key size={14} /> },
            { id: 'endpoints', label: 'Endpoints', icon: <Code2 size={14} /> },
            { id: 'docs', label: 'Documentação', icon: <Globe size={14} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-all duration-150 -mb-px ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Plans Tab */}
        {activeTab === 'planos' && (
          <div className="space-y-6">
            {/* Plan cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Free */}
              <div className="card p-5 border-2 border-border">
                <div className="flex items-center gap-2 mb-3">
                  <Globe size={18} className="text-muted-foreground" />
                  <h3 className="font-bold text-foreground">Free</h3>
                </div>
                <div className="mb-4">
                  <span className="text-3xl font-bold text-foreground">R$ 0</span>
                  <span className="text-sm text-muted-foreground">/mês</span>
                </div>
                <ul className="space-y-2 mb-5">
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check size={13} className="text-success" /> 1.000 requisições/mês
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check size={13} className="text-success" /> Endpoints básicos
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check size={13} className="text-success" /> Suporte da comunidade
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <X size={13} className="text-danger" /> Dados históricos
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <X size={13} className="text-danger" /> Webhooks
                  </li>
                </ul>
                <button
                  onClick={() => setActiveTab('chaves')}
                  className="w-full py-2 rounded-lg border border-border text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Criar chave Free
                </button>
              </div>

              {/* Pro */}
              <div className="card p-5 border-2 border-primary relative">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="bg-primary text-primary-foreground text-xs font-bold px-3 py-1 rounded-full">
                    POPULAR
                  </span>
                </div>
                <div className="flex items-center gap-2 mb-3">
                  <Zap size={18} className="text-primary" />
                  <h3 className="font-bold text-foreground">Pro</h3>
                </div>
                <div className="mb-4">
                  <span className="text-3xl font-bold text-foreground">R$ 149</span>
                  <span className="text-sm text-muted-foreground">/mês</span>
                </div>
                <ul className="space-y-2 mb-5">
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> 50.000 requisições/mês
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Todos os endpoints
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Dados históricos
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Dados de atacado
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <X size={13} className="text-danger" /> Webhooks
                  </li>
                </ul>
                <a
                  href="mailto:contato@precobr.com.br?subject=Assinar%20API%20Pro"
                  className="block w-full text-center py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  Assinar Pro
                </a>
              </div>

              {/* Enterprise */}
              <div className="card p-5 border-2 border-purple-300">
                <div className="flex items-center gap-2 mb-3">
                  <Building2 size={18} className="text-purple-600" />
                  <h3 className="font-bold text-foreground">Enterprise</h3>
                </div>
                <div className="mb-4">
                  <span className="text-3xl font-bold text-foreground">Sob consulta</span>
                </div>
                <ul className="space-y-2 mb-5">
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Requisições ilimitadas
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Webhooks de alertas
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Exportação em massa
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> SLA 99,9%
                  </li>
                  <li className="flex items-center gap-2 text-xs text-foreground">
                    <Check size={13} className="text-success" /> Suporte dedicado
                  </li>
                </ul>
                <a
                  href="mailto:contato@precobr.com.br?subject=API%20Enterprise"
                  className="block w-full text-center py-2 rounded-lg border-2 border-purple-300 text-purple-700 text-sm font-semibold hover:bg-purple-50 transition-colors"
                >
                  Falar com Vendas
                </a>
              </div>
            </div>

            {/* Feature comparison table */}
            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">Comparação Detalhada</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th
                        scope="col"
                        className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Funcionalidade
                      </th>
                      <th
                        scope="col"
                        className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Free
                      </th>
                      <th
                        scope="col"
                        className="text-center px-4 py-3 text-xs font-semibold text-primary"
                      >
                        Pro
                      </th>
                      <th
                        scope="col"
                        className="text-center px-4 py-3 text-xs font-semibold text-purple-600"
                      >
                        Enterprise
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {PLAN_FEATURES.map((feature, idx) => (
                      <tr
                        key={idx}
                        className={`border-b border-border/50 ${idx % 2 === 0 ? '' : 'bg-muted/10'}`}
                      >
                        <td className="px-5 py-2.5 text-xs text-foreground">{feature.label}</td>
                        {(['free', 'pro', 'enterprise'] as const).map((plan) => (
                          <td key={plan} className="px-4 py-2.5 text-center">
                            {typeof feature[plan] === 'boolean' ? (
                              feature[plan] ? (
                                <Check size={14} className="text-success mx-auto" />
                              ) : (
                                <X size={14} className="text-danger mx-auto" />
                              )
                            ) : (
                              <span className="text-xs font-medium text-foreground">
                                {feature[plan]}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* API Keys Tab */}
        {activeTab === 'chaves' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">Chaves de API</h2>
              <button
                aria-expanded={showNew}
                onClick={() => setShowNew((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm hover:opacity-90 transition-opacity"
              >
                <Key size={14} />
                Nova Chave
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-xs"
              >
                <AlertCircle size={14} />
                {error}
              </div>
            )}

            {revealed && (
              <div className="p-4 rounded-xl bg-success/10 border border-success/30 space-y-2">
                <p className="text-xs font-semibold text-success">
                  Copie sua chave agora. Ela não será exibida novamente.
                </p>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-card px-2 py-1 rounded font-mono text-foreground break-all">
                    {revealed.key}
                  </code>
                  <button
                    onClick={() => handleCopy(revealed.key, 'revealed')}
                    className="p-1 rounded hover:bg-muted transition-colors"
                  >
                    {copiedKey === 'revealed' ? (
                      <Check size={13} className="text-success" />
                    ) : (
                      <Copy size={13} className="text-muted-foreground" />
                    )}
                  </button>
                  <button
                    onClick={() => setRevealed(null)}
                    className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}

            {showNew && (
              <div className="card p-4 flex items-end gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <label
                    htmlFor="api-planos-nome-da-chave-plano-free"
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Nome da chave (plano Free)
                  </label>
                  <input
                    id="api-planos-nome-da-chave-plano-free"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex: Produção"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <button
                  onClick={handleCreate}
                  disabled={busy}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
                  Gerar chave
                </button>
              </div>
            )}

            {loading && (
              <div className="card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 size={16} className="animate-spin" />
                Carregando chaves…
              </div>
            )}

            {!loading && !user && (
              <div className="card p-8 text-center text-sm text-muted-foreground">
                Faça login para gerenciar suas chaves de API.
              </div>
            )}

            {!loading && user && keys.length === 0 && !error && (
              <div className="card p-8 text-center text-sm text-muted-foreground">
                Você ainda não tem chaves de API. Clique em &quot;Nova Chave&quot; para criar a
                primeira.
              </div>
            )}

            {keys.map((apiKey) => {
              const planCfg = PLAN_CONFIG[apiKey.plan];
              const unlimited = apiKey.limit < 0;
              const usagePct =
                unlimited || apiKey.limit === 0 ? 0 : (apiKey.requests / apiKey.limit) * 100;
              return (
                <div key={apiKey.id} className="card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-foreground text-sm">{apiKey.name}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${planCfg.badge}`}
                        >
                          {planCfg.label}
                        </span>
                        {apiKey.status === 'active' ? (
                          <span className="flex items-center gap-1 text-xs text-success">
                            <CheckCircle2 size={11} /> Ativa
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-xs text-danger">
                            <AlertCircle size={11} /> Revogada
                          </span>
                        )}
                      </div>
                      <code className="text-xs bg-muted px-2 py-1 rounded font-mono text-muted-foreground">
                        {apiKey.keyPrefix}••••••••••••••••
                      </code>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground flex items-center gap-1 justify-end">
                        <Clock size={11} /> Criada em {apiKey.createdAt}
                      </p>
                      {apiKey.lastUsedAt && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Último uso: {apiKey.lastUsedAt.slice(0, 10)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs text-muted-foreground">Uso este mês</span>
                      <span className="text-xs font-semibold text-foreground">
                        {apiKey.requests.toLocaleString('pt-BR')} /{' '}
                        {unlimited ? 'ilimitado' : apiKey.limit.toLocaleString('pt-BR')} req
                      </span>
                    </div>
                    <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          usagePct > 80 ? 'bg-danger' : usagePct > 60 ? 'bg-warning' : 'bg-primary'
                        }`}
                        style={{ width: `${Math.min(usagePct, 100)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {unlimited ? 'Sem limite mensal' : `${usagePct.toFixed(1)}% utilizado`}
                    </p>
                  </div>

                  {apiKey.status === 'active' && (
                    <div className="flex items-center gap-2 pt-1 border-t border-border">
                      <button
                        onClick={() => handleRegenerate(apiKey.id)}
                        disabled={busy}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                      >
                        Regenerar
                      </button>
                      <span className="text-border">·</span>
                      <button
                        onClick={() => handleRevoke(apiKey.id)}
                        disabled={busy}
                        className="text-xs text-danger hover:opacity-80 transition-opacity disabled:opacity-50"
                      >
                        Revogar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {!loading && usage.length > 0 && (
              <div className="card overflow-hidden">
                <div className="px-5 py-3 border-b border-border">
                  <h3 className="text-sm font-semibold text-foreground">
                    Uso por endpoint (últimos 30 dias)
                  </h3>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th
                        scope="col"
                        className="text-left px-5 py-2.5 text-xs font-semibold text-muted-foreground"
                      >
                        Endpoint
                      </th>
                      <th
                        scope="col"
                        className="text-right px-5 py-2.5 text-xs font-semibold text-muted-foreground"
                      >
                        Requisições
                      </th>
                      <th
                        scope="col"
                        className="text-right px-5 py-2.5 text-xs font-semibold text-muted-foreground"
                      >
                        Tempo médio
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.map((u) => (
                      <tr key={u.endpoint} className="border-b border-border/50">
                        <td className="px-5 py-2.5">
                          <code className="text-xs font-mono">{u.endpoint}</code>
                        </td>
                        <td className="px-5 py-2.5 text-right text-xs">
                          {u.count.toLocaleString('pt-BR')}
                        </td>
                        <td className="px-5 py-2.5 text-right text-xs text-muted-foreground">
                          {u.avgMs} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Endpoints Tab */}
        {activeTab === 'endpoints' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 rounded-xl bg-muted/50 border border-border">
              <Lock size={15} className="text-muted-foreground flex-shrink-0" />
              <p className="text-xs text-muted-foreground">
                Autentique com o header{' '}
                <code className="bg-muted px-1.5 py-0.5 rounded font-mono">
                  Authorization: Bearer YOUR_API_KEY
                </code>
                . Endpoints marcados como Pro ou Enterprise requerem plano ativo.
              </p>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th
                        scope="col"
                        className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Método
                      </th>
                      <th
                        scope="col"
                        className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Endpoint
                      </th>
                      <th
                        scope="col"
                        className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Descrição
                      </th>
                      <th
                        scope="col"
                        className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                      >
                        Plano
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ENDPOINTS.map((ep, idx) => (
                      <tr
                        key={idx}
                        className={`border-b border-border/50 hover:bg-muted/30 transition-colors ${idx % 2 === 0 ? '' : 'bg-muted/10'}`}
                      >
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${METHOD_COLORS[ep.method] || 'bg-muted text-foreground'}`}
                          >
                            {ep.method}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <code className="text-xs font-mono text-foreground">{ep.path}</code>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs text-muted-foreground">{ep.description}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded-full capitalize ${PLAN_ENDPOINT_COLORS[ep.plan]}`}
                          >
                            {ep.plan}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Docs Tab */}
        {activeTab === 'docs' && (
          <div className="space-y-4">
            <div className="card p-5 space-y-4">
              <h3 className="text-sm font-semibold text-foreground">Início Rápido</h3>
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-xs font-semibold text-muted-foreground mb-2">
                    1. Autenticação
                  </p>
                  <pre className="text-xs font-mono text-foreground overflow-x-auto">{`curl -H "Authorization: Bearer YOUR_API_KEY" \\
  https://precobr.com.br/api/v1/products`}</pre>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-xs font-semibold text-muted-foreground mb-2">
                    2. Buscar produtos
                  </p>
                  <pre className="text-xs font-mono text-foreground overflow-x-auto">{`GET /api/v1/products?search=arroz&limit=10

Response:
{
  "data": [{ "id": "...", "name": "Arroz Tipo 1 5kg", "avg_price": 24.90 }],
  "meta": { "total": 1, "limit": 10, "offset": 0 }
}`}</pre>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-xs font-semibold text-muted-foreground mb-2">
                    3. Preços de atacado (Pro)
                  </p>
                  <pre className="text-xs font-mono text-foreground overflow-x-auto">{`GET /api/v1/wholesale?chain=atacadao

Response:
{
  "chain": "atacadao",
  "products": [{ "name": "Arroz 5kg", "retail_avg": 24.90, "wholesale_price": 19.50 }]
}`}</pre>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="card p-4">
                <h4 className="text-xs font-semibold text-foreground mb-3 flex items-center gap-2">
                  <AlertCircle size={14} className="text-warning" />
                  Códigos de Erro
                </h4>
                <div className="space-y-2">
                  {[
                    { code: '401', msg: 'API key inválida ou ausente' },
                    { code: '403', msg: 'Endpoint requer plano superior' },
                    { code: '429', msg: 'Rate limit excedido' },
                    { code: '500', msg: 'Erro interno do servidor' },
                  ].map((err) => (
                    <div key={err.code} className="flex items-center gap-3">
                      <code className="text-xs font-mono font-bold text-danger w-8">
                        {err.code}
                      </code>
                      <span className="text-xs text-muted-foreground">{err.msg}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card p-4">
                <h4 className="text-xs font-semibold text-foreground mb-3 flex items-center gap-2">
                  <RefreshCw size={14} className="text-primary" />
                  Rate Limits
                </h4>
                <div className="space-y-2">
                  {[
                    { plan: 'Free', limit: '10 req/min · 1.000/mês' },
                    { plan: 'Pro', limit: '100 req/min · 50.000/mês' },
                    { plan: 'Enterprise', limit: '1.000 req/min · ilimitado' },
                  ].map((r) => (
                    <div key={r.plan} className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">{r.plan}</span>
                      <span className="text-xs text-muted-foreground">{r.limit}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
