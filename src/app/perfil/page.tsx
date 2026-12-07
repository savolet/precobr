'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { errorMessage } from '@/lib/errors';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import {
  User,
  Bell,
  Bookmark,
  Download,
  Save,
  CheckCircle2,
  AlertCircle,
  Mail,
  Shield,
  Eye,
  EyeOff,
  RefreshCw,
  FileJson,
  FileText,
  FileSpreadsheet,
  Clock,
  Loader2,
  ChevronRight,
  Link2,
} from 'lucide-react';

// OAuth provider helpers
const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  github: 'GitHub',
  azure: 'Microsoft',
  linkedin_oidc: 'LinkedIn',
  discord: 'Discord',
  apple: 'Apple',
  facebook: 'Facebook',
  email: 'E-mail / Senha',
};

const PROVIDER_COLORS: Record<string, string> = {
  google: 'bg-red-50 text-red-600 border-red-200',
  github: 'bg-gray-100 text-gray-700 border-gray-300',
  azure: 'bg-blue-50 text-blue-600 border-blue-200',
  linkedin_oidc: 'bg-sky-50 text-sky-600 border-sky-200',
  discord: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  apple: 'bg-gray-100 text-gray-800 border-gray-300',
  facebook: 'bg-blue-50 text-blue-700 border-blue-200',
  email: 'bg-muted text-muted-foreground border-border',
};

interface ProfileForm {
  full_name: string;
  email: string;
}

interface NotificationPrefs {
  email_price_alerts: boolean;
  email_weekly_summary: boolean;
  email_anomaly_alerts: boolean;
  in_app_price_alerts: boolean;
  in_app_scan_complete: boolean;
  alert_threshold_pct: number;
}

interface WatchlistSyncPrefs {
  auto_sync_enabled: boolean;
  sync_frequency: 'realtime' | 'hourly' | 'daily';
  notify_on_sync: boolean;
  max_watchlist_items: number;
}

interface ExportPrefs {
  default_format: 'csv' | 'json' | 'xlsx';
  include_metadata: boolean;
  date_range_days: number;
  auto_export_enabled: boolean;
}

const DEFAULT_NOTIF: NotificationPrefs = {
  email_price_alerts: true,
  email_weekly_summary: true,
  email_anomaly_alerts: false,
  in_app_price_alerts: true,
  in_app_scan_complete: false,
  alert_threshold_pct: 5,
};

const DEFAULT_WATCHLIST: WatchlistSyncPrefs = {
  auto_sync_enabled: true,
  sync_frequency: 'hourly',
  notify_on_sync: false,
  max_watchlist_items: 50,
};

const DEFAULT_EXPORT: ExportPrefs = {
  default_format: 'csv',
  include_metadata: true,
  date_range_days: 30,
  auto_export_enabled: false,
};

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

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
      <span className="flex items-center gap-1.5 text-xs text-success">
        <CheckCircle2 size={12} /> Salvo
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 text-xs text-danger">
      <AlertCircle size={12} /> Erro ao salvar
    </span>
  );
}

export default function PerfilPage() {
  const { profile, user, refreshProfile } = useAuth();
  const supabase = createClient();

  const [profileForm, setProfileForm] = useState<ProfileForm>({
    full_name: '',
    email: '',
  });
  const [profileStatus, setProfileStatus] = useState<SaveStatus>('idle');

  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIF);
  const [notifStatus, setNotifStatus] = useState<SaveStatus>('idle');

  const [watchlistPrefs, setWatchlistPrefs] = useState<WatchlistSyncPrefs>(DEFAULT_WATCHLIST);
  const [watchlistStatus, setWatchlistStatus] = useState<SaveStatus>('idle');

  const [exportPrefs, setExportPrefs] = useState<ExportPrefs>(DEFAULT_EXPORT);
  const [exportStatus, setExportStatus] = useState<SaveStatus>('idle');

  const [watchlistCount, setWatchlistCount] = useState<number | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<SaveStatus>('idle');
  const [passwordError, setPasswordError] = useState('');

  // Load profile data
  useEffect(() => {
    if (profile) {
      setProfileForm({
        full_name: profile.full_name ?? '',
        email: profile.email ?? '',
      });
    }
  }, [profile]);

  // Load watchlist count
  const loadWatchlistMeta = useCallback(async () => {
    if (!user) return;
    const { count } = await supabase
      .from('watchlist')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id);
    setWatchlistCount(count ?? 0);

    const { data } = await supabase
      .from('watchlist')
      .select('added_at')
      .eq('user_id', user.id)
      .order('added_at', { ascending: false })
      .limit(1)
      .single();
    if (data?.added_at) setLastSyncAt(data.added_at);
  }, [user, supabase]);

  useEffect(() => {
    loadWatchlistMeta();
  }, [loadWatchlistMeta]);

  // Load alert settings from Supabase on mount
  useEffect(() => {
    if (!user) return;
    async function loadAlertSettings() {
      const { data: rpcData } = await supabase.rpc('get_my_alert_settings');
      const data = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (data) {
        if (data.alert_frequency) {
          setWatchlistPrefs((p) => ({
            ...p,
            sync_frequency: data.alert_frequency as 'realtime' | 'hourly' | 'daily',
          }));
        }
        if (data.alert_spike_threshold_pct != null) {
          setNotifPrefs((p) => ({
            ...p,
            alert_threshold_pct: Number(data.alert_spike_threshold_pct),
          }));
        }
      }
    }
    loadAlertSettings();
  }, [user, supabase]);

  // Save profile
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setProfileStatus('saving');
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ full_name: profileForm.full_name.trim() })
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

  // Save notifications (stored in localStorage as user preferences)
  function handleSaveNotif() {
    setNotifStatus('saving');
    async function persist() {
      try {
        if (user) {
          const { error } = await supabase.rpc('set_my_alert_settings', {
            p_alert_spike_threshold_pct: notifPrefs.alert_threshold_pct,
          });
          if (error) throw error;
        }
        localStorage.setItem('notif_prefs', JSON.stringify(notifPrefs));
        setNotifStatus('saved');
        setTimeout(() => setNotifStatus('idle'), 3000);
      } catch {
        setNotifStatus('error');
        setTimeout(() => setNotifStatus('idle'), 3000);
      }
    }
    persist();
  }

  // Save watchlist prefs
  function handleSaveWatchlist() {
    setWatchlistStatus('saving');
    async function persist() {
      try {
        if (user) {
          const { error } = await supabase.rpc('set_my_alert_settings', {
            p_alert_frequency: watchlistPrefs.sync_frequency,
          });
          if (error) throw error;
        }
        localStorage.setItem('watchlist_prefs', JSON.stringify(watchlistPrefs));
        setWatchlistStatus('saved');
        setTimeout(() => setWatchlistStatus('idle'), 3000);
      } catch {
        setWatchlistStatus('error');
        setTimeout(() => setWatchlistStatus('idle'), 3000);
      }
    }
    persist();
  }

  // Save export prefs
  function handleSaveExport() {
    setExportStatus('saving');
    try {
      localStorage.setItem('export_prefs', JSON.stringify(exportPrefs));
      setExportStatus('saved');
      setTimeout(() => setExportStatus('idle'), 3000);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 3000);
    }
  }

  // Load prefs from localStorage on mount
  useEffect(() => {
    try {
      const n = localStorage.getItem('notif_prefs');
      if (n) setNotifPrefs({ ...DEFAULT_NOTIF, ...JSON.parse(n) });
      const w = localStorage.getItem('watchlist_prefs');
      if (w) setWatchlistPrefs({ ...DEFAULT_WATCHLIST, ...JSON.parse(w) });
      const ex = localStorage.getItem('export_prefs');
      if (ex) setExportPrefs({ ...DEFAULT_EXPORT, ...JSON.parse(ex) });
    } catch {
      // ignore
    }
  }, []);

  // Change password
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
      setPasswordForm({ current: '', next: '', confirm: '' });
      setTimeout(() => {
        setPasswordStatus('idle');
        setShowPasswordSection(false);
      }, 2500);
    } catch (err: unknown) {
      setPasswordError(errorMessage(err, 'Erro ao alterar senha.'));
      setPasswordStatus('error');
    }
  }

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

  // Detect OAuth provider from user identities
  const oauthProvider: string = (() => {
    const identities = user?.identities as Array<{ provider: string }> | undefined;
    if (identities && identities.length > 0) {
      return identities[0].provider ?? 'email';
    }
    return 'email';
  })();

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <AppLayout>
      <div className="px-6 py-6 max-w-3xl mx-auto space-y-6">
        {/* Page header */}
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <User size={20} />
          </div>
          <div>
            <h1 className="page-title">Perfil &amp; Configurações</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Gerencie suas informações, preferências e opções de exportação
            </p>
          </div>
        </div>

        {/* ── Account Info ── */}
        <SectionCard
          icon={<User size={18} />}
          title="Informações da Conta"
          description="Seu nome, e-mail e papel no sistema"
        >
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="perfil-nome-completo"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Nome completo
                </label>
                <input
                  id="perfil-nome-completo"
                  className="input-base"
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Seu nome"
                />
              </div>
              <div>
                <label
                  htmlFor="perfil-e-mail"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  E-mail
                </label>
                <input
                  id="perfil-e-mail"
                  className="input-base opacity-60 cursor-not-allowed"
                  value={profileForm.email}
                  readOnly
                  disabled
                />
                <p className="text-xs text-muted-foreground mt-1">
                  O e-mail não pode ser alterado aqui.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Papel:</span>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${roleColor[profile?.role ?? 'viewer']}`}
                >
                  {roleLabel[profile?.role ?? 'viewer']}
                </span>
              </div>
              {profile?.role === 'admin' && (
                <span className="flex items-center gap-1 text-xs text-accent font-medium">
                  <Shield size={12} /> Acesso total
                </span>
              )}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Provedor:</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${
                    PROVIDER_COLORS[oauthProvider] ?? PROVIDER_COLORS['email']
                  }`}
                >
                  <Link2 size={10} />
                  {PROVIDER_LABELS[oauthProvider] ?? oauthProvider}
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
                Salvar Nome
              </button>
            </div>
          </form>

          {/* Password change */}
          <div className="mt-5 pt-4 border-t border-border">
            <button
              aria-expanded={showPasswordSection}
              type="button"
              onClick={() => setShowPasswordSection((v) => !v)}
              className="flex items-center gap-2 text-sm font-medium text-primary hover:underline"
            >
              <Shield size={14} />
              Alterar senha
              <ChevronRight
                size={14}
                className={`transition-transform duration-200 ${showPasswordSection ? 'rotate-90' : ''}`}
              />
            </button>

            {showPasswordSection && (
              <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
                <div className="relative">
                  <label
                    htmlFor="perfil-nova-senha"
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Nova senha
                  </label>
                  <input
                    id="perfil-nova-senha"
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
                    htmlFor="perfil-confirmar-nova-senha"
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Confirmar nova senha
                  </label>
                  <input
                    id="perfil-confirmar-nova-senha"
                    type={showPwd ? 'text' : 'password'}
                    className="input-base"
                    value={passwordForm.confirm}
                    onChange={(e) => setPasswordForm((f) => ({ ...f, confirm: e.target.value }))}
                    placeholder="Repita a nova senha"
                  />
                </div>
                {passwordError && (
                  <p role="alert" className="text-xs text-danger flex items-center gap-1">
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
          description="Controle quais alertas você recebe e como"
        >
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
                <Mail size={12} /> Por e-mail
              </p>
              <div className="space-y-3">
                {[
                  {
                    key: 'email_price_alerts' as const,
                    label: 'Alertas de preço',
                    desc: 'Quando um produto da watchlist ultrapassa o limite',
                  },
                  {
                    key: 'email_weekly_summary' as const,
                    label: 'Resumo semanal',
                    desc: 'Relatório consolidado toda segunda-feira',
                  },
                  {
                    key: 'email_anomaly_alerts' as const,
                    label: 'Anomalias detectadas',
                    desc: 'Quando uma anomalia crítica ou alta é identificada',
                  },
                ].map(({ key, label, desc }) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
                    <Toggle
                      label={label}
                      checked={notifPrefs[key]}
                      onChange={(v) => setNotifPrefs((p) => ({ ...p, [key]: v }))}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
                <Bell size={12} /> No aplicativo
              </p>
              <div className="space-y-3">
                {[
                  {
                    key: 'in_app_price_alerts' as const,
                    label: 'Alertas de preço em tempo real',
                    desc: 'Notificação no sino quando preço muda',
                  },
                  {
                    key: 'in_app_scan_complete' as const,
                    label: 'Varredura concluída',
                    desc: 'Aviso quando uma varredura de preços termina',
                  },
                ].map(({ key, label, desc }) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
                    <Toggle
                      label={label}
                      checked={notifPrefs[key]}
                      onChange={(v) => setNotifPrefs((p) => ({ ...p, [key]: v }))}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <label
                htmlFor="perfil-limite-minimo-de-variacao-pa"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                Limite mínimo de variação para alertar (%)
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="perfil-limite-minimo-de-variacao-pa"
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={notifPrefs.alert_threshold_pct}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, alert_threshold_pct: Number(e.target.value) }))
                  }
                  className="flex-1 accent-primary"
                />
                <span className="text-sm font-semibold text-primary w-10 text-right tabular-nums">
                  {notifPrefs.alert_threshold_pct}%
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <SaveFeedback status={notifStatus} />
              <button type="button" onClick={handleSaveNotif} className="btn-primary ml-auto">
                <Save size={14} />
                Salvar Preferências
              </button>
            </div>
          </div>
        </SectionCard>

        {/* ── Watchlist Sync ── */}
        <SectionCard
          icon={<Bookmark size={18} />}
          title="Sincronização da Watchlist"
          description="Configure como sua lista de observação é atualizada"
        >
          <div className="space-y-4">
            {/* Stats row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-muted rounded-lg px-4 py-3">
                <p className="text-xs text-muted-foreground">Itens na watchlist</p>
                <p className="text-xl font-bold text-foreground tabular-nums mt-0.5">
                  {watchlistCount ?? '—'}
                  <span className="text-xs font-normal text-muted-foreground ml-1">
                    / {watchlistPrefs.max_watchlist_items}
                  </span>
                </p>
              </div>
              <div className="bg-muted rounded-lg px-4 py-3">
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock size={11} /> Última atualização
                </p>
                <p className="text-xs font-semibold text-foreground mt-1">
                  {formatDate(lastSyncAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">Sincronização automática</p>
                <p className="text-xs text-muted-foreground">
                  Atualiza preços da watchlist automaticamente
                </p>
              </div>
              <Toggle
                label="Sincronização automática"
                checked={watchlistPrefs.auto_sync_enabled}
                onChange={(v) => setWatchlistPrefs((p) => ({ ...p, auto_sync_enabled: v }))}
              />
            </div>

            {watchlistPrefs.auto_sync_enabled && (
              <div>
                <label
                  htmlFor="perfil-frequencia-de-sincronizacao"
                  className="block text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Frequência de sincronização
                </label>
                <div className="flex gap-2">
                  {(['realtime', 'hourly', 'daily'] as const).map((freq) => {
                    const labels = {
                      realtime: 'Tempo real',
                      hourly: 'A cada hora',
                      daily: 'Diário',
                    };
                    return (
                      <button
                        id="perfil-frequencia-de-sincronizacao"
                        key={freq}
                        type="button"
                        onClick={() => setWatchlistPrefs((p) => ({ ...p, sync_frequency: freq }))}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border transition-all duration-150 ${
                          watchlistPrefs.sync_frequency === freq
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-card text-muted-foreground border-border hover:border-primary/50'
                        }`}
                      >
                        {labels[freq]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">Notificar ao sincronizar</p>
                <p className="text-xs text-muted-foreground">
                  Exibe aviso quando a watchlist é atualizada
                </p>
              </div>
              <Toggle
                label="Notificar ao sincronizar"
                checked={watchlistPrefs.notify_on_sync}
                onChange={(v) => setWatchlistPrefs((p) => ({ ...p, notify_on_sync: v }))}
              />
            </div>

            <div>
              <label
                htmlFor="perfil-limite-maximo-de-itens-na-wa"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                Limite máximo de itens na watchlist
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="perfil-limite-maximo-de-itens-na-wa"
                  type="range"
                  min={10}
                  max={200}
                  step={10}
                  value={watchlistPrefs.max_watchlist_items}
                  onChange={(e) =>
                    setWatchlistPrefs((p) => ({
                      ...p,
                      max_watchlist_items: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-primary"
                />
                <span className="text-sm font-semibold text-primary w-12 text-right tabular-nums">
                  {watchlistPrefs.max_watchlist_items}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <SaveFeedback status={watchlistStatus} />
              <div className="flex items-center gap-2 ml-auto">
                <button type="button" onClick={loadWatchlistMeta} className="btn-ghost">
                  <RefreshCw size={14} />
                  Atualizar
                </button>
                <button type="button" onClick={handleSaveWatchlist} className="btn-primary">
                  <Save size={14} />
                  Salvar
                </button>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* ── Export Options ── */}
        <SectionCard
          icon={<Download size={18} />}
          title="Opções de Exportação"
          description="Defina o formato padrão e o período para exportações de dados"
        >
          <div className="space-y-4">
            <div>
              <span
                id="perfil-formato-exportacao"
                className="block text-xs font-medium text-muted-foreground mb-2"
              >
                Formato padrão de exportação
              </span>
              <div
                role="group"
                aria-labelledby="perfil-formato-exportacao"
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    { fmt: 'csv', label: 'CSV', icon: <FileText size={16} />, desc: 'Planilhas' },
                    {
                      fmt: 'json',
                      label: 'JSON',
                      icon: <FileJson size={16} />,
                      desc: 'APIs / Dev',
                    },
                    {
                      fmt: 'xlsx',
                      label: 'Excel',
                      icon: <FileSpreadsheet size={16} />,
                      desc: 'Office',
                    },
                  ] as const
                ).map(({ fmt, label, icon, desc }) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportPrefs((p) => ({ ...p, default_format: fmt }))}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-lg border text-xs font-medium transition-all duration-150 ${
                      exportPrefs.default_format === fmt
                        ? 'bg-primary/10 text-primary border-primary/40'
                        : 'bg-card text-muted-foreground border-border hover:border-primary/40'
                    }`}
                  >
                    {icon}
                    <span className="font-semibold">{label}</span>
                    <span className="text-muted-foreground font-normal">{desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="perfil-periodo-padrao-de-dados-dias"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                Período padrão de dados (dias)
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="perfil-periodo-padrao-de-dados-dias"
                  type="range"
                  min={7}
                  max={365}
                  step={7}
                  value={exportPrefs.date_range_days}
                  onChange={(e) =>
                    setExportPrefs((p) => ({ ...p, date_range_days: Number(e.target.value) }))
                  }
                  className="flex-1 accent-primary"
                />
                <span className="text-sm font-semibold text-primary w-16 text-right tabular-nums">
                  {exportPrefs.date_range_days}d
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Exportações incluirão dados dos últimos {exportPrefs.date_range_days} dias por
                padrão.
              </p>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">Incluir metadados</p>
                <p className="text-xs text-muted-foreground">
                  Adiciona colunas de data, fonte e versão ao arquivo
                </p>
              </div>
              <Toggle
                label="Incluir metadados"
                checked={exportPrefs.include_metadata}
                onChange={(v) => setExportPrefs((p) => ({ ...p, include_metadata: v }))}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">Exportação automática semanal</p>
                <p className="text-xs text-muted-foreground">
                  Gera e envia por e-mail toda segunda-feira
                </p>
              </div>
              <Toggle
                label="Exportação automática semanal"
                checked={exportPrefs.auto_export_enabled}
                onChange={(v) => setExportPrefs((p) => ({ ...p, auto_export_enabled: v }))}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <SaveFeedback status={exportStatus} />
              <button type="button" onClick={handleSaveExport} className="btn-primary ml-auto">
                <Save size={14} />
                Salvar Preferências
              </button>
            </div>
          </div>
        </SectionCard>
      </div>
    </AppLayout>
  );
}
