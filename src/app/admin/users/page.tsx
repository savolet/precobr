'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { logAuditEvent } from '@/lib/auditLogger';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/contexts/AuthContext';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { sendPriceAlertEmail } from '@/lib/emailNotifications';
import {
  Users,
  Shield,
  ShieldCheck,
  Eye,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Database,
  UserCog,
  Mail,
  UserPlus,
  X,
  Send,
  AlertCircle,
  Trash2,
  PencilLine,
  Save,
  Lock,
} from 'lucide-react';

type AppRole = 'viewer' | 'analyst' | 'admin' | 'master_admin';

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const ROLE_CONFIG: Record<
  AppRole,
  { label: string; color: string; icon: React.ReactNode; description: string }
> = {
  viewer: {
    label: 'Viewer',
    color: 'text-muted-foreground bg-muted border-border',
    icon: <Eye size={13} />,
    description: 'Visualiza dashboards e relatórios',
  },
  analyst: {
    label: 'Analista',
    color: 'text-primary bg-primary/10 border-primary/20',
    icon: <Shield size={13} />,
    description: 'Configura alertas e limiares de preço',
  },
  admin: {
    label: 'Admin',
    color: 'text-accent bg-accent/10 border-accent/20',
    icon: <ShieldCheck size={13} />,
    description: 'Gerencia usuários e exportações',
  },
  master_admin: {
    label: 'Master Admin',
    color: 'text-destructive bg-destructive/10 border-destructive/20',
    icon: <ShieldCheck size={13} />,
    description: 'Controle total, inclusive varreduras manuais e papéis de admin',
  },
};

export default function AdminUsersPage() {
  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <AdminUsersContent />
      </RoleGuard>
    </AppLayout>
  );
}

function AdminUsersContent() {
  const supabase = createClient();
  const { isMasterAdmin } = useAuth();
  // Só o Master Admin atribui admin/master_admin (o banco também bloqueia, via trigger).
  const assignableRoles: AppRole[] = isMasterAdmin
    ? ['viewer', 'analyst', 'admin', 'master_admin']
    : ['viewer', 'analyst'];
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<AppRole | 'all'>('all');
  const [dbConnected, setDbConnected] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  // Edit name state
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState('');

  // Delete confirmation state
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Create user modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createName, setCreateName] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<AppRole>('viewer');
  const [creating, setCreating] = useState(false);
  const [createResult, setCreateResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Invite modal state (email-only invite)
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AppRole>('viewer');
  const [inviteSending, setInviteSending] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Email notification state
  const [notifyingUser, setNotifyingUser] = useState<string | null>(null);
  const [notifyResult, setNotifyResult] = useState<{ userId: string; ok: boolean } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data) {
      setUsers(data as UserProfile[]);
      setDbConnected(true);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const updateRole = async (userId: string, newRole: AppRole) => {
    setSaving(userId);
    setOpenDropdown(null);
    const { error } = await supabase
      .from('user_profiles')
      .update({ role: newRole, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) {
      // The database trigger refuses promotions/changes the caller is not allowed to make: say so instead of failing silently.
      toast.error(`Não foi possível alterar o papel: ${error.message}`);
    } else {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
      void logAuditEvent({
        action: 'user_role_changed',
        entity_type: 'user',
        entity_id: userId,
        details: { new_role: newRole },
      });
    }
    setSaving(null);
  };

  const toggleActive = async (userId: string, current: boolean) => {
    setSaving(userId);
    const { error } = await supabase
      .from('user_profiles')
      .update({ is_active: !current, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) {
      toast.error(`Não foi possível alterar o status: ${error.message}`);
    } else {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, is_active: !current } : u)));
      void logAuditEvent({
        action: 'user_active_toggled',
        entity_type: 'user',
        entity_id: userId,
        details: { is_active: !current },
      });
    }
    setSaving(null);
  };

  const startEditName = (user: UserProfile) => {
    setEditingNameId(user.id);
    setEditingNameValue(user.full_name || '');
  };

  const saveEditName = async (userId: string) => {
    setSaving(userId);
    const { error } = await supabase
      .from('user_profiles')
      .update({ full_name: editingNameValue.trim(), updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (!error) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, full_name: editingNameValue.trim() } : u))
      );
    }
    setEditingNameId(null);
    setSaving(null);
  };

  const handleDeleteUser = async (userId: string) => {
    setDeleting(userId);
    setDeleteError(null);
    try {
      const { data, error } = await supabase.functions.invoke('admin-manage-users', {
        body: { action: 'deleteUser', userId },
      });
      if (error || data?.error) {
        setDeleteError(data?.error || error?.message || 'Erro ao excluir usuário');
      } else {
        setUsers((prev) => prev.filter((u) => u.id !== userId));
        setDeleteConfirmId(null);
      }
    } catch (err: unknown) {
      setDeleteError(errorMessage(err, 'Erro inesperado'));
    }
    setDeleting(null);
  };

  const handleCreateUser = async () => {
    if (!createEmail.trim() || !createPassword.trim()) return;
    setCreating(true);
    setCreateResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('admin-manage-users', {
        body: {
          action: 'createUser',
          email: createEmail.trim(),
          password: createPassword,
          fullName: createName.trim(),
          role: createRole,
        },
      });
      if (error || data?.error) {
        setCreateResult({
          ok: false,
          msg: data?.error || error?.message || 'Erro ao criar usuário',
        });
      } else {
        setCreateResult({ ok: true, msg: `Usuário ${createEmail} criado com sucesso!` });
        setCreateEmail('');
        setCreateName('');
        setCreatePassword('');
        setCreateRole('viewer');
        // Reload users list
        await loadUsers();
        setTimeout(() => {
          setShowCreateModal(false);
          setCreateResult(null);
        }, 1500);
      }
    } catch (err: unknown) {
      setCreateResult({ ok: false, msg: errorMessage(err, 'Erro inesperado') });
    }
    setCreating(false);
  };

  const sendWelcomeEmail = async (user: UserProfile) => {
    setNotifyingUser(user.id);
    const ok = await sendPriceAlertEmail({
      type: 'price_alert',
      recipientEmail: user.email,
      recipientName: user.full_name || undefined,
      productName: 'Bem-vindo ao PrecoBR',
      chainName: undefined,
      oldPrice: 0,
      newPrice: 0,
      changePct: 0,
      thresholdValue: 0,
      thresholdType: 'pct',
    });
    setNotifyResult({ userId: user.id, ok });
    setNotifyingUser(null);
    setTimeout(() => setNotifyResult(null), 3000);
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    setInviteSending(true);
    setInviteResult(null);
    try {
      const ok = await sendPriceAlertEmail({
        type: 'price_alert',
        recipientEmail: inviteEmail.trim(),
        recipientName: inviteName.trim() || undefined,
        productName: `Convite para PrecoBR — papel: ${ROLE_CONFIG[inviteRole].label}`,
        chainName: undefined,
        oldPrice: 0,
        newPrice: 0,
        changePct: 0,
        thresholdValue: 0,
        thresholdType: 'pct',
      });
      setInviteResult({
        ok,
        msg: ok
          ? `E-mail de aviso enviado para ${inviteEmail}. Isto NÃO cria a conta nem aplica o papel "${ROLE_CONFIG[inviteRole].label}": use "Criar usuário" para isso.`
          : 'Falha ao enviar convite. Verifique a chave RESEND_API_KEY.',
      });
      if (ok) {
        setInviteEmail('');
        setInviteName('');
        setInviteRole('viewer');
      }
    } catch {
      setInviteResult({ ok: false, msg: 'Erro inesperado ao enviar convite.' });
    }
    setInviteSending(false);
  };

  const filtered = users.filter((u) => {
    const matchSearch =
      (u.full_name || '').toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const counts = {
    total: users.length,
    admin: users.filter((u) => u.role === 'admin').length,
    analyst: users.filter((u) => u.role === 'analyst').length,
    viewer: users.filter((u) => u.role === 'viewer').length,
    active: users.filter((u) => u.is_active).length,
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-64"
      >
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Carregando usuários...</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="presentation"
      className="p-6 max-w-5xl mx-auto space-y-6 fade-in"
      onClick={() => {
        setOpenDropdown(null);
        setDeleteConfirmId(null);
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <UserCog size={22} className="text-primary" />
            <h1 className="page-title">Gerenciar Usuários</h1>
            {dbConnected && (
              <span className="flex items-center gap-1 text-xs text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                <Database size={11} />
                Supabase
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Crie, edite e exclua usuários, atribua papéis e gerencie contas sem precisar do Supabase
            Dashboard.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowCreateModal(true);
              setCreateResult(null);
            }}
            className="btn-primary flex items-center gap-2"
          >
            <UserPlus size={15} />
            Criar Usuário
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowInviteModal(true);
              setInviteResult(null);
            }}
            className="btn-secondary flex items-center gap-2"
          >
            <Send size={15} />
            Convidar por E-mail
          </button>
          <button onClick={loadUsers} className="btn-secondary">
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        {[
          { label: 'Total', value: counts.total, color: 'text-foreground', bg: 'bg-muted' },
          { label: 'Admins', value: counts.admin, color: 'text-accent', bg: 'bg-accent/10' },
          { label: 'Analistas', value: counts.analyst, color: 'text-primary', bg: 'bg-primary/10' },
          {
            label: 'Viewers',
            value: counts.viewer,
            color: 'text-muted-foreground',
            bg: 'bg-muted',
          },
          { label: 'Ativos', value: counts.active, color: 'text-success', bg: 'bg-success/10' },
        ].map((k) => (
          <div key={k.label} className="card p-4 flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-lg ${k.bg} flex items-center justify-center flex-shrink-0`}
            >
              <Users size={18} className={k.color} />
            </div>
            <div>
              <p className="metric-label">{k.label}</p>
              <p className={`text-2xl font-bold ${k.color}`}>{k.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Role legend */}
      <div className="card p-4">
        <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
          Permissões por Papel
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(Object.entries(ROLE_CONFIG) as [AppRole, (typeof ROLE_CONFIG)[AppRole]][]).map(
            ([r, cfg]) => (
              <div key={r} className={`flex items-start gap-2 p-3 rounded-lg border ${cfg.color}`}>
                <span className="mt-0.5 flex-shrink-0">{cfg.icon}</span>
                <div>
                  <p className="text-xs font-semibold">{cfg.label}</p>
                  <p className="text-xs opacity-75">{cfg.description}</p>
                </div>
              </div>
            )
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-48">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            aria-label="Buscar por nome ou e-mail"
            type="text"
            placeholder="Buscar por nome ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <div className="flex gap-2">
          {(['all', 'admin', 'analyst', 'viewer'] as const).map((r) => (
            <button
              aria-pressed={roleFilter === r}
              key={r}
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                roleFilter === r
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
              }`}
            >
              {r === 'all' ? 'Todos' : ROLE_CONFIG[r].label}
            </button>
          ))}
        </div>
      </div>

      {/* Users table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Usuário
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Papel
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Desde
                </th>
                <th
                  scope="col"
                  className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-muted-foreground text-sm">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((user) => {
                  const cfg = ROLE_CONFIG[user.role];
                  const isSaving = saving === user.id;
                  const isNotifying = notifyingUser === user.id;
                  const notified = notifyResult?.userId === user.id;
                  const isEditingName = editingNameId === user.id;
                  const isDeletingThis = deleting === user.id;
                  const isConfirmingDelete = deleteConfirmId === user.id;

                  return (
                    <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                      {/* User info / name edit */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <span className="text-xs font-bold text-primary">
                              {(user.full_name || user.email).charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div className="min-w-0">
                            {isEditingName ? (
                              <div
                                role="presentation"
                                className="flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  aria-label="Nome do usuário"
                                  // eslint-disable-next-line jsx-a11y/no-autofocus -- foco vai para o campo aberto por ação do usuário
                                  autoFocus
                                  type="text"
                                  value={editingNameValue}
                                  onChange={(e) => setEditingNameValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') saveEditName(user.id);
                                    if (e.key === 'Escape') setEditingNameId(null);
                                  }}
                                  className="w-32 px-2 py-0.5 text-sm bg-muted border border-primary rounded focus:outline-none"
                                />
                                <button
                                  onClick={() => saveEditName(user.id)}
                                  disabled={isSaving}
                                  className="p-1 rounded text-success hover:bg-success/10"
                                  title="Salvar"
                                >
                                  <Save size={13} />
                                </button>
                                <button
                                  onClick={() => setEditingNameId(null)}
                                  className="p-1 rounded text-muted-foreground hover:bg-muted"
                                  title="Cancelar"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 group">
                                <p className="font-semibold text-foreground text-sm leading-tight truncate">
                                  {user.full_name || '—'}
                                </p>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditName(user);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-muted-foreground hover:text-primary transition-opacity"
                                  title="Editar nome"
                                >
                                  <PencilLine size={11} />
                                </button>
                              </div>
                            )}
                            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                          </div>
                        </div>
                      </td>

                      {/* Role dropdown */}
                      <td className="px-4 py-3">
                        <div
                          role="presentation"
                          className="relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() =>
                              setOpenDropdown(openDropdown === user.id ? null : user.id)
                            }
                            disabled={isSaving}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${cfg.color} hover:opacity-80`}
                          >
                            {cfg.icon}
                            {cfg.label}
                            <svg
                              className="w-3 h-3 ml-0.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M19 9l-7 7-7-7"
                              />
                            </svg>
                          </button>
                          {openDropdown === user.id && (
                            <div className="absolute top-full left-0 mt-1 z-50 bg-card border border-border rounded-lg shadow-lg overflow-hidden min-w-[140px]">
                              {(
                                Object.entries(ROLE_CONFIG) as [
                                  AppRole,
                                  (typeof ROLE_CONFIG)[AppRole],
                                ][]
                              )
                                .filter(([role]) => assignableRoles.includes(role))
                                .map(([r, c]) => (
                                  <button
                                    key={r}
                                    onClick={() => updateRole(user.id, r)}
                                    className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-muted transition-colors ${
                                      user.role === r ? 'bg-muted/70' : ''
                                    }`}
                                  >
                                    {c.icon}
                                    {c.label}
                                    {user.role === r && (
                                      <CheckCircle2 size={11} className="ml-auto text-success" />
                                    )}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Active toggle */}
                      <td className="px-4 py-3">
                        <button
                          onClick={() => toggleActive(user.id, user.is_active)}
                          disabled={isSaving}
                          className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                            user.is_active
                              ? 'text-success bg-success/10 border-success/20 hover:bg-success/20'
                              : 'text-muted-foreground bg-muted border-border hover:bg-muted/80'
                          }`}
                        >
                          {user.is_active ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {user.is_active ? 'Ativo' : 'Inativo'}
                        </button>
                      </td>

                      {/* Created at */}
                      <td className="px-4 py-3">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {new Date(user.created_at).toLocaleDateString('pt-BR')}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3">
                        <div
                          role="presentation"
                          className="flex items-center justify-end gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {/* Send notification email */}
                          <button
                            onClick={() => sendWelcomeEmail(user)}
                            disabled={isNotifying}
                            title="Enviar e-mail de notificação"
                            className={`p-1.5 rounded-md transition-all duration-150 ${
                              notified
                                ? notifyResult?.ok
                                  ? 'text-success bg-success/10'
                                  : 'text-danger bg-danger/10'
                                : 'text-muted-foreground hover:text-primary hover:bg-primary/10'
                            }`}
                          >
                            {isNotifying ? (
                              <div className="w-3.5 h-3.5 border border-primary border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Mail size={14} />
                            )}
                          </button>

                          {/* Delete button / confirm */}
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1 bg-danger/10 border border-danger/20 rounded-lg px-2 py-1">
                              <span className="text-xs text-danger font-medium">Excluir?</span>
                              <button
                                onClick={() => handleDeleteUser(user.id)}
                                disabled={isDeletingThis}
                                className="text-xs font-bold text-danger hover:text-danger/80 px-1"
                              >
                                {isDeletingThis ? (
                                  <div className="w-3 h-3 border border-danger border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  'Sim'
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setDeleteConfirmId(null);
                                  setDeleteError(null);
                                }}
                                className="text-xs text-muted-foreground hover:text-foreground px-1"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeleteConfirmId(user.id)}
                              title="Excluir usuário"
                              className="p-1.5 rounded-md text-muted-foreground hover:text-danger hover:bg-danger/10 transition-all duration-150"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}

                          {isSaving && (
                            <div className="w-3.5 h-3.5 border border-primary border-t-transparent rounded-full animate-spin" />
                          )}
                        </div>
                        {/* Delete error inline */}
                        {deleteConfirmId === user.id && deleteError && (
                          <p className="text-xs text-danger mt-1 text-right">{deleteError}</p>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Create User Modal ── */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          role="presentation"
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            setShowCreateModal(false);
            setCreateResult(null);
          }}
        >
          <div
            className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-primary" />
                <h2 className="text-base font-bold text-foreground">Criar Novo Usuário</h2>
              </div>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateResult(null);
                }}
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="users-e-mail-2"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  E-mail *
                </label>
                <input
                  id="users-e-mail-2"
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="usuario@empresa.com"
                  className="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="users-nome-completo-2"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  Nome completo
                </label>
                <input
                  id="users-nome-completo-2"
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Nome do usuário"
                  className="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="users-senha"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  Senha *
                </label>
                <div className="relative">
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    id="users-senha"
                    type="password"
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-8 pr-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="users-papel-2"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  Papel
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.entries(ROLE_CONFIG) as [AppRole, (typeof ROLE_CONFIG)[AppRole]][])
                    .filter(([role]) => assignableRoles.includes(role))
                    .map(([r, cfg]) => (
                      <button
                        aria-pressed={createRole === r}
                        id="users-papel-2"
                        key={r}
                        onClick={() => setCreateRole(r)}
                        className={`flex flex-col items-center gap-1 p-3 rounded-lg border text-xs font-medium transition-colors ${
                          createRole === r
                            ? `${cfg.color} ring-1 ring-primary`
                            : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                        }`}
                      >
                        {cfg.icon}
                        {cfg.label}
                      </button>
                    ))}
                </div>
              </div>

              {createResult && (
                <div
                  className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
                    createResult.ok
                      ? 'bg-success/10 text-success border border-success/20'
                      : 'bg-danger/10 text-danger border border-danger/20'
                  }`}
                >
                  {createResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  {createResult.msg}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setCreateResult(null);
                  }}
                  className="flex-1 btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCreateUser}
                  disabled={!createEmail.trim() || !createPassword.trim() || creating}
                  className="flex-1 btn-primary flex items-center justify-center gap-2"
                >
                  {creating ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <UserPlus size={14} />
                  )}
                  Criar Usuário
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Invite by Email Modal ── */}
      {showInviteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInviteModal(false);
          }}
        >
          <div
            className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Send size={18} className="text-primary" />
                <h2 className="text-base font-bold text-foreground">Convidar por E-mail</h2>
              </div>
              <button
                onClick={() => setShowInviteModal(false)}
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="users-e-mail"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  E-mail *
                </label>
                <input
                  id="users-e-mail"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="usuario@empresa.com"
                  className="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="users-nome-completo"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  Nome completo
                </label>
                <input
                  id="users-nome-completo"
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Nome do usuário"
                  className="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="users-papel"
                  className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide"
                >
                  Papel
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.entries(ROLE_CONFIG) as [AppRole, (typeof ROLE_CONFIG)[AppRole]][])
                    .filter(([role]) => assignableRoles.includes(role))
                    .map(([r, cfg]) => (
                      <button
                        aria-pressed={inviteRole === r}
                        id="users-papel"
                        key={r}
                        onClick={() => setInviteRole(r)}
                        className={`flex flex-col items-center gap-1 p-3 rounded-lg border text-xs font-medium transition-colors ${
                          inviteRole === r
                            ? `${cfg.color} ring-1 ring-primary`
                            : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                        }`}
                      >
                        {cfg.icon}
                        {cfg.label}
                      </button>
                    ))}
                </div>
              </div>

              {inviteResult && (
                <div
                  className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
                    inviteResult.ok
                      ? 'bg-success/10 text-success border border-success/20'
                      : 'bg-danger/10 text-danger border border-danger/20'
                  }`}
                >
                  {inviteResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  {inviteResult.msg}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowInviteModal(false)} className="flex-1 btn-secondary">
                  Cancelar
                </button>
                <button
                  onClick={handleInvite}
                  disabled={!inviteEmail.trim() || inviteSending}
                  className="flex-1 btn-primary flex items-center justify-center gap-2"
                >
                  {inviteSending ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  Enviar Convite
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
