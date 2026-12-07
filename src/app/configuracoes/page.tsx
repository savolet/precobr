'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { errorMessage } from '@/lib/errors';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import {
  Settings,
  User,
  Bell,
  CreditCard,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Shield,
  Eye,
  EyeOff,
  ChevronRight,
  BarChart3,
  Package,
  Bookmark,
  Activity,
  Crown,
  Zap,
  Lock,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ProfileForm {
  full_name: string;
  username: string;
}

interface NotifPrefs {
  email_price_alerts: boolean;
  email_weekly_summary: boolean;
  email_anomaly_alerts: boolean;
  in_app_price_alerts: boolean;
  alert_frequency: 'realtime' | 'hourly' | 'daily' | 'weekly';
  alert_spike_threshold_pct: number;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

// ─── Sub-components ───────────────────────────────────────────────────────────

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none ${
        checked ? 'bg-primary' : 'bg-border'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-4' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-6">
      <div className="flex items-start gap-3 mb-5">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-primary">
          {icon}
        </div>
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function SaveFeedback({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null;
  if (status === 'saving')
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 size={12} className="animate-spin" /> Salvando…
      </span>
    );
  if (status === 'saved')
    return (
      <span className="flex items-center gap-1.5 text-xs text-green-600">
        <CheckCircle2 size={12} /> Salvo
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 text-xs text-red-500">
      <AlertCircle size={12} /> Erro ao salvar
    </span>
  );
}

function NotifRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border last:border-0">
      <div className="min-w-0 flex-1 pr-4">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ConfiguracoesPage() {
  const { profile, user, refreshProfile } = useAuth();
  const supabase = createClient();

  // Account
  const [profileForm, setProfileForm] = useState<ProfileForm>({ full_name: '', username: '' });
  const [profileStatus, setProfileStatus] = useState<SaveStatus>('idle');
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ next: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<SaveStatus>('idle');
  const [passwordError, setPasswordError] = useState('');

  // Notifications
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs>({
    email_price_alerts: true,
    email_weekly_summary: true,
    email_anomaly_alerts: false,
    in_app_price_alerts: true,
    alert_frequency: 'hourly',
    alert_spike_threshold_pct: 5,
  });
  const [notifStatus, setNotifStatus] = useState<SaveStatus>('idle');

  // Usage stats
  const [usageStats, setUsageStats] = useState({
    watchlistCount: 0,
    alertsCount: 0,
    scansTotal: 0,
    productsTracked: 0,
    loading: true,
  });

  // ── Load profile ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (profile) {
      setProfileForm({
        full_name: profile.full_name ?? '',
        username: (profile as typeof profile & { username?: string | null }).username ?? '',
      });
    }
  }, [profile]);

  // ── Load notification prefs from DB ──────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    async function load() {
      const { data } = await supabase.rpc('get_my_alert_settings');
      const row = Array.isArray(data) ? data[0] : data;
      if (row) {
        setNotifPrefs((p) => ({
          ...p,
          alert_frequency: (row.alert_frequency as NotifPrefs['alert_frequency']) ?? 'hourly',
          alert_spike_threshold_pct: Number(row.alert_spike_threshold_pct ?? 5),
        }));
      }
      // Restore local toggles
      try {
        const stored = localStorage.getItem('settings_notif_prefs');
        if (stored) {
          const parsed = JSON.parse(stored);
          setNotifPrefs((p) => ({ ...p, ...parsed }));
        }
      } catch {
        // ignore
      }
    }
    load();
  }, [user, supabase]);

  // ── Load usage stats ──────────────────────────────────────────────────────
  const loadUsage = useCallback(async () => {
    if (!user) return;
    const [watchlistRes, alertsRes, scansRes, productsRes] = await Promise.all([
      supabase.from('watchlist').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('price_thresholds').select('*', { count: 'exact', head: true }),
      supabase.from('scan_runs').select('*', { count: 'exact', head: true }),
      supabase.from('products').select('*', { count: 'exact', head: true }),
    ]);
    setUsageStats({
      watchlistCount: watchlistRes.count ?? 0,
      alertsCount: alertsRes.count ?? 0,
      scansTotal: scansRes.count ?? 0,
      productsTracked: productsRes.count ?? 0,
      loading: false,
    });
  }, [user, supabase]);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  // ── Save profile ──────────────────────────────────────────────────────────
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setProfileStatus('saving');
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          full_name: profileForm.full_name.trim(),
          username: profileForm.username.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      setProfileStatus('saved');
      setTimeout(() => setProfileStatus('idle'), 3000);
    } catch {
      setProfileStatus('error');
      setTimeout(() => setProfileStatus('idle'), 3000);
    }
  }

  // ── Save notifications ────────────────────────────────────────────────────
  async function handleSaveNotif(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setNotifStatus('saving');
    try {
      const { error } = await supabase.rpc('set_my_alert_settings', {
        p_alert_frequency: notifPrefs.alert_frequency,
        p_alert_spike_threshold_pct: notifPrefs.alert_spike_threshold_pct,
      });
      if (error) throw error;
      // Persist toggles locally
      localStorage.setItem(
        'settings_notif_prefs',
        JSON.stringify({
          email_price_alerts: notifPrefs.email_price_alerts,
          email_weekly_summary: notifPrefs.email_weekly_summary,
          email_anomaly_alerts: notifPrefs.email_anomaly_alerts,
          in_app_price_alerts: notifPrefs.in_app_price_alerts,
        })
      );
      setNotifStatus('saved');
      setTimeout(() => setNotifStatus('idle'), 3000);
    } catch {
      setNotifStatus('error');
      setTimeout(() => setNotifStatus('idle'), 3000);
    }
  }

  // ── Change password ───────────────────────────────────────────────────────
  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError('');
    if (passwordForm.next.length < 8) {
      setPasswordError('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError('As senhas não coincidem.');
      return;
    }
    setPasswordStatus('saving');
    try {
      const { error } = await supabase.auth.updateUser({ password: passwordForm.next });
      if (error) throw error;
      setPasswordStatus('saved');
      setPasswordForm({ next: '', confirm: '' });
      setTimeout(() => {
        setPasswordStatus('idle');
        setShowPasswordSection(false);
      }, 2500);
    } catch (err: unknown) {
      setPasswordError(errorMessage(err, 'Erro ao alterar senha.'));
      setPasswordStatus('error');
    }
  }

  // ── Role helpers ──────────────────────────────────────────────────────────
  const roleLabel: Record<string, string> = {
    viewer: 'Visualizador',
    analyst: 'Analista',
    admin: 'Administrador',
    master_admin: 'Administrador Master',
  };
  const roleColor: Record<string, string> = {
    viewer: 'bg-muted text-muted-foreground',
    analyst: 'bg-primary/10 text-primary',
    admin: 'bg-accent/10 text-warning',
    master_admin: 'bg-accent/10 text-warning',
  };

  const tierInfo = {
    viewer: {
      label: 'Plano Gratuito',
      icon: <Zap size={16} />,
      color: 'text-muted-foreground',
      bg: 'bg-muted',
      limits: { watchlist: 50, alerts: 10 },
    },
    analyst: {
      label: 'Plano Analista',
      icon: <Crown size={16} />,
      color: 'text-primary',
      bg: 'bg-primary/10',
      limits: { watchlist: 200, alerts: 50 },
    },
    admin: {
      label: 'Plano Administrador',
      icon: <Shield size={16} />,
      color: 'text-accent',
      bg: 'bg-accent/10',
      limits: { watchlist: 999, alerts: 999 },
    },
  };

  const rawRole = profile?.role ?? 'viewer';
  // master_admin has the same access level as admin on this page
  const currentRole: 'viewer' | 'analyst' | 'admin' =
    rawRole === 'master_admin' || rawRole === 'admin'
      ? 'admin'
      : rawRole === 'analyst'
        ? 'analyst'
        : 'viewer';
  const tier = tierInfo[currentRole] ?? tierInfo.viewer;

  return (
    <AppLayout>
      <div className="px-6 py-6 max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <Settings size={20} />
          </div>
          <div>
            <h1 className="page-title">Configurações</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Gerencie sua conta, notificações e assinatura
            </p>
          </div>
        </div>

        {/* ── Account Details ── */}
        <SectionCard
          icon={<User size={18} />}
          title="Detalhes da Conta"
          description="Atualize seu nome, nome de usuário e senha"
        >
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="configuracoes-nome-completo"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Nome completo
                </label>
                <input
                  id="configuracoes-nome-completo"
                  className="input-base"
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Seu nome"
                />
              </div>
              <div>
                <label
                  htmlFor="configuracoes-nome-de-usuario"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Nome de usuário
                </label>
                <input
                  id="configuracoes-nome-de-usuario"
                  className="input-base"
                  value={profileForm.username}
                  onChange={(e) => setProfileForm((f) => ({ ...f, username: e.target.value }))}
                  placeholder="@usuario"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="configuracoes-e-mail"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                E-mail
              </label>
              <input
                id="configuracoes-e-mail"
                className="input-base opacity-60 cursor-not-allowed"
                value={profile?.email ?? ''}
                readOnly
                disabled
              />
              <p className="text-xs text-muted-foreground mt-1">
                O e-mail não pode ser alterado aqui.
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Papel:</span>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${roleColor[rawRole] ?? roleColor.viewer}`}
                >
                  {roleLabel[rawRole] ?? roleLabel.viewer}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <SaveFeedback status={profileStatus} />
              <button
                type="submit"
                className="btn-primary ml-auto"
                disabled={profileStatus === 'saving'}
              >
                <Save size={14} />
                Salvar Conta
              </button>
            </div>
          </form>

          {/* Password */}
          <div className="mt-5 pt-4 border-t border-border">
            <button
              aria-expanded={showPasswordSection}
              type="button"
              onClick={() => setShowPasswordSection((v) => !v)}
              className="flex items-center gap-2 text-sm font-medium text-primary hover:underline"
            >
              <Lock size={14} />
              Alterar senha
              <ChevronRight
                size={14}
                className={`transition-transform duration-200 ${showPasswordSection ? 'rotate-90' : ''}`}
              />
            </button>

            {showPasswordSection && (
              <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <label
                      htmlFor="configuracoes-nova-senha"
                      className="block text-xs font-medium text-muted-foreground mb-1.5"
                    >
                      Nova senha
                    </label>
                    <input
                      id="configuracoes-nova-senha"
                      type={showPwd ? 'text' : 'password'}
                      className="input-base pr-10"
                      value={passwordForm.next}
                      onChange={(e) => setPasswordForm((f) => ({ ...f, next: e.target.value }))}
                      placeholder="Mínimo 8 caracteres"
                    />
                    <button
                      aria-pressed={showPwd}
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-8 text-muted-foreground hover:text-foreground"
                    >
                      {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <div>
                    <label
                      htmlFor="configuracoes-confirmar-senha"
                      className="block text-xs font-medium text-muted-foreground mb-1.5"
                    >
                      Confirmar senha
                    </label>
                    <input
                      id="configuracoes-confirmar-senha"
                      type={showPwd ? 'text' : 'password'}
                      className="input-base"
                      value={passwordForm.confirm}
                      onChange={(e) => setPasswordForm((f) => ({ ...f, confirm: e.target.value }))}
                      placeholder="Repita a senha"
                    />
                  </div>
                </div>
                {passwordError && (
                  <p role="alert" className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle size={12} /> {passwordError}
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <SaveFeedback status={passwordStatus} />
                  <button
                    type="submit"
                    className="btn-primary ml-auto"
                    disabled={passwordStatus === 'saving'}
                  >
                    <Shield size={14} />
                    Alterar Senha
                  </button>
                </div>
              </form>
            )}
          </div>
        </SectionCard>

        {/* ── Notification Preferences ── */}
        <SectionCard
          icon={<Bell size={18} />}
          title="Preferências de Notificação"
          description="Controle como e quando você recebe alertas"
        >
          <form onSubmit={handleSaveNotif} className="space-y-4">
            {/* Toggles */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                E-mail
              </p>
              <NotifRow
                label="Alertas de preço por e-mail"
                description="Receba e-mail quando um preço monitorado mudar"
                checked={notifPrefs.email_price_alerts}
                onChange={(v) => setNotifPrefs((p) => ({ ...p, email_price_alerts: v }))}
              />
              <NotifRow
                label="Resumo semanal"
                description="Relatório semanal com as principais variações"
                checked={notifPrefs.email_weekly_summary}
                onChange={(v) => setNotifPrefs((p) => ({ ...p, email_weekly_summary: v }))}
              />
              <NotifRow
                label="Alertas de anomalias"
                description="Notificação quando anomalias críticas forem detectadas"
                checked={notifPrefs.email_anomaly_alerts}
                onChange={(v) => setNotifPrefs((p) => ({ ...p, email_anomaly_alerts: v }))}
              />
            </div>

            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                No aplicativo
              </p>
              <NotifRow
                label="Alertas de preço no app"
                description="Notificações em tempo real dentro da plataforma"
                checked={notifPrefs.in_app_price_alerts}
                onChange={(v) => setNotifPrefs((p) => ({ ...p, in_app_price_alerts: v }))}
              />
            </div>

            {/* Frequency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label
                  htmlFor="configuracoes-frequencia-de-alertas"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Frequência de alertas
                </label>
                <select
                  id="configuracoes-frequencia-de-alertas"
                  className="input-base"
                  value={notifPrefs.alert_frequency}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({
                      ...p,
                      alert_frequency: e.target.value as NotifPrefs['alert_frequency'],
                    }))
                  }
                >
                  <option value="realtime">Tempo real</option>
                  <option value="hourly">A cada hora</option>
                  <option value="daily">Diário</option>
                  <option value="weekly">Semanal</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="configuracoes-limite-de-variacao"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Limite de variação (%)
                </label>
                <input
                  id="configuracoes-limite-de-variacao"
                  type="number"
                  min={1}
                  max={100}
                  step={0.5}
                  className="input-base"
                  value={notifPrefs.alert_spike_threshold_pct}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({
                      ...p,
                      alert_spike_threshold_pct: Number(e.target.value),
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Alertar quando o preço variar acima deste percentual
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <SaveFeedback status={notifStatus} />
              <button
                type="submit"
                className="btn-primary ml-auto"
                disabled={notifStatus === 'saving'}
              >
                <Save size={14} />
                Salvar Notificações
              </button>
            </div>
          </form>
        </SectionCard>

        {/* ── Subscription & Usage ── */}
        <SectionCard
          icon={<CreditCard size={18} />}
          title="Assinatura e Uso"
          description="Seu plano atual e consumo de recursos"
        >
          {/* Tier badge */}
          <div className={`flex items-center gap-3 px-4 py-3 rounded-lg ${tier.bg} mb-5`}>
            <span className={tier.color}>{tier.icon}</span>
            <div>
              <p className={`text-sm font-semibold ${tier.color}`}>{tier.label}</p>
              <p className="text-xs text-muted-foreground">
                {currentRole === 'admin'
                  ? 'Acesso total a todos os recursos'
                  : currentRole === 'analyst'
                    ? 'Acesso a análises avançadas e exportações'
                    : 'Acesso a visualizações públicas e watchlist'}
              </p>
            </div>
            {currentRole === 'admin' && (
              <Shield size={16} className="text-accent ml-auto flex-shrink-0" />
            )}
          </div>

          {/* Usage stats */}
          {usageStats.loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 size={14} className="animate-spin" />
              Carregando uso…
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
              <UsageStat
                icon={<Bookmark size={15} />}
                label="Watchlist"
                value={usageStats.watchlistCount}
                limit={tier.limits.watchlist}
              />
              <UsageStat
                icon={<Bell size={15} />}
                label="Alertas"
                value={usageStats.alertsCount}
                limit={tier.limits.alerts}
              />
              <UsageStat
                icon={<Activity size={15} />}
                label="Varreduras"
                value={usageStats.scansTotal}
              />
              <UsageStat
                icon={<Package size={15} />}
                label="Produtos"
                value={usageStats.productsTracked}
              />
            </div>
          )}

          {/* Feature access table */}
          <div className="border border-border rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-muted/40 border-b border-border">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Recursos incluídos
              </p>
            </div>
            {[
              {
                label: 'Painel de preços',
                viewer: true,
                analyst: true,
                admin: true,
              },
              {
                label: 'Lista de observação',
                viewer: true,
                analyst: true,
                admin: true,
              },
              {
                label: 'Exportar relatórios',
                viewer: false,
                analyst: true,
                admin: true,
              },
              {
                label: 'Elasticidade de preços',
                viewer: false,
                analyst: true,
                admin: true,
              },
              {
                label: 'Detecção de anomalias',
                viewer: false,
                analyst: true,
                admin: true,
              },
              {
                label: 'Gerenciar usuários',
                viewer: false,
                analyst: false,
                admin: true,
              },
              {
                label: 'Configurações do sistema',
                viewer: false,
                analyst: false,
                admin: true,
              },
            ].map((row) => {
              const hasAccess = row[currentRole as 'viewer' | 'analyst' | 'admin'];
              return (
                <div
                  key={row.label}
                  className="flex items-center justify-between px-4 py-2.5 border-b border-border last:border-0 hover:bg-muted/20 transition-colors"
                >
                  <span className="text-sm text-foreground">{row.label}</span>
                  {hasAccess ? (
                    <CheckCircle2 size={15} className="text-green-500 flex-shrink-0" />
                  ) : (
                    <Lock size={14} className="text-muted-foreground flex-shrink-0" />
                  )}
                </div>
              );
            })}
          </div>

          {currentRole === 'viewer' && (
            <div className="mt-4 p-3 rounded-lg bg-primary/5 border border-primary/20 flex items-start gap-3">
              <BarChart3 size={16} className="text-primary flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">
                  Desbloqueie análises avançadas
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Entre em contato com o administrador para elevar seu nível de acesso.
                </p>
              </div>
            </div>
          )}
        </SectionCard>
      </div>
    </AppLayout>
  );
}

// ─── Usage Stat Card ──────────────────────────────────────────────────────────

function UsageStat({
  icon,
  label,
  value,
  limit,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  limit?: number;
}) {
  const pct = limit ? Math.min((value / limit) * 100, 100) : null;
  const isNearLimit = pct !== null && pct >= 80;

  return (
    <div className="card p-3 flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <p className="text-xl font-bold text-foreground leading-none">{value}</p>
      {limit !== undefined && (
        <>
          <div className="w-full h-1 rounded-full bg-border overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isNearLimit ? 'bg-warning' : 'bg-primary'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">de {limit === 999 ? '∞' : limit}</p>
        </>
      )}
    </div>
  );
}
