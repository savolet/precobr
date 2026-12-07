'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import {
  HardDrive,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Play,
  Loader2,
  Database,
  Shield,
  Archive,
  Trash2,
  ChevronRight,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────
type BackupStatus = 'completed' | 'running' | 'failed' | 'scheduled';

interface BackupEntry {
  id: string;
  name: string;
  type: 'full' | 'incremental' | 'schema';
  status: BackupStatus;
  sizeBytes: number | null;
  createdAt: string;
  durationMs: number | null;
  tables: number;
  rows: number;
  errorMessage: string | null;
}

interface BackupConfig {
  autoBackup: boolean;
  frequency: 'daily' | 'weekly' | 'monthly';
  retentionDays: number;
  includeSchema: boolean;
  includeData: boolean;
}

interface BackupRow {
  id: string;
  name: string;
  backup_type: BackupEntry['type'];
  backup_status: BackupStatus;
  tables_count: number;
  rows_count: number | null;
  size_bytes: number | null;
  duration_ms: number | null;
  error_message: string | null;
  created_at: string | null;
}

interface SettingsRow {
  auto_backup: boolean;
  frequency: BackupConfig['frequency'];
  retention_days: number;
  include_schema: boolean;
  include_data: boolean;
}

const DEFAULT_CONFIG: BackupConfig = {
  autoBackup: true,
  frequency: 'daily',
  retentionDays: 30,
  includeSchema: true,
  includeData: true,
};

// ── Helpers ───────────────────────────────────────────────────
function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diff / 60000));
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

const mapBackup = (r: BackupRow): BackupEntry => ({
  id: r.id,
  name: r.name,
  type: r.backup_type,
  status: r.backup_status,
  sizeBytes: r.size_bytes,
  createdAt: r.created_at ?? new Date(0).toISOString(),
  durationMs: r.duration_ms,
  tables: r.tables_count,
  rows: r.rows_count ?? 0,
  errorMessage: r.error_message,
});

const STATUS_META: Record<
  BackupStatus,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  completed: {
    label: 'Concluído',
    color: 'text-success',
    bg: 'bg-success/10',
    icon: <CheckCircle2 size={13} />,
  },
  running: {
    label: 'Em execução',
    color: 'text-primary',
    bg: 'bg-primary/10',
    icon: <Loader2 size={13} className="animate-spin" />,
  },
  failed: {
    label: 'Falhou',
    color: 'text-danger',
    bg: 'bg-danger/10',
    icon: <AlertCircle size={13} />,
  },
  scheduled: {
    label: 'Agendado',
    color: 'text-warning',
    bg: 'bg-warning/10',
    icon: <Clock size={13} />,
  },
};

const TYPE_META: Record<string, { label: string; color: string }> = {
  full: { label: 'Completo', color: 'text-primary bg-primary/10' },
  incremental: { label: 'Incremental', color: 'text-accent bg-accent/10' },
  schema: { label: 'Schema', color: 'text-muted-foreground bg-muted' },
};

// ── Component ─────────────────────────────────────────────────
export default function SystemBackupPage() {
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [config, setConfig] = useState<BackupConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();

    const { data, error: bErr } = await supabase
      .from('system_backups')
      .select(
        'id, name, backup_type, backup_status, tables_count, rows_count, size_bytes, duration_ms, error_message, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (bErr) {
      setError(bErr.message);
      setBackups([]);
    } else {
      setBackups(((data ?? []) as unknown as BackupRow[]).map(mapBackup));
    }

    const { data: sData, error: sErr } = await supabase
      .from('backup_settings')
      .select('auto_backup, frequency, retention_days, include_schema, include_data')
      .eq('id', 1)
      .maybeSingle();

    if (sErr) {
      setError((prev) => prev ?? sErr.message);
    } else if (sData) {
      const s = sData as unknown as SettingsRow;
      setConfig({
        autoBackup: s.auto_backup,
        frequency: s.frequency,
        retentionDays: s.retention_days,
        includeSchema: s.include_schema,
        includeData: s.include_data,
      });
    }

    setLastRefresh(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const completedCount = backups.filter((b) => b.status === 'completed').length;
  const failedCount = backups.filter((b) => b.status === 'failed').length;
  const lastSuccess = backups.find((b) => b.status === 'completed');
  const totalSize = formatBytes(
    backups.filter((b) => b.status === 'completed').reduce((sum, b) => sum + (b.sizeBytes ?? 0), 0)
  );

  const handleRunBackup = async () => {
    setRunning(true);
    setRunStatus('idle');
    setError(null);
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc('run_system_backup', { p_type: 'full' });
    if (rpcErr) {
      setError(rpcErr.message);
      setRunStatus('error');
    } else {
      setRunStatus('success');
      setTimeout(() => setRunStatus('idle'), 4000);
    }
    setRunning(false);
    await load();
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    const supabase = createClient();
    const { error: dErr } = await supabase.from('system_backups').delete().eq('id', id);
    if (dErr) setError(dErr.message);
    setDeletingId(null);
    await load();
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setConfigSaved(false);
    setError(null);
    const supabase = createClient();
    const { error: uErr } = await supabase.from('backup_settings').upsert(
      {
        id: 1,
        auto_backup: config.autoBackup,
        frequency: config.frequency,
        retention_days: config.retentionDays,
        include_schema: config.includeSchema,
        include_data: config.includeData,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (uErr) {
      setError(uErr.message);
    } else {
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 3000);
    }
    setSavingConfig(false);
  };

  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <div className="p-6 max-w-6xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <HardDrive size={20} className="text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">Backup do Sistema</h1>
                <p className="text-sm text-muted-foreground">
                  Gerencie backups do banco de dados e configurações de retenção
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={load}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted text-sm font-medium transition-colors disabled:opacity-60"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
              <button
                onClick={handleRunBackup}
                disabled={running}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
              >
                {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {running ? 'Executando...' : 'Executar Backup'}
              </button>
            </div>
          </div>

          {/* Run status */}
          {runStatus === 'success' && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-success/10 border border-success/20 rounded-lg text-success text-sm font-medium mb-4">
              <CheckCircle2 size={15} />
              Registro de backup criado com sucesso!
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 px-4 py-2.5 bg-danger/10 border border-danger/20 rounded-lg text-danger text-sm font-medium mb-4"
            >
              <AlertCircle size={15} />
              {error}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-4 gap-4 mb-6">
            {[
              {
                label: 'Total de Backups',
                value: backups.length.toString(),
                icon: <Archive size={18} />,
                color: 'text-primary',
                bg: 'bg-primary/10',
              },
              {
                label: 'Concluídos',
                value: completedCount.toString(),
                icon: <CheckCircle2 size={18} />,
                color: 'text-success',
                bg: 'bg-success/10',
              },
              {
                label: 'Falhas',
                value: failedCount.toString(),
                icon: <AlertCircle size={18} />,
                color: 'text-danger',
                bg: 'bg-danger/10',
              },
              {
                label: 'Armazenamento Total',
                value: totalSize,
                icon: <Database size={18} />,
                color: 'text-accent',
                bg: 'bg-accent/10',
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs text-muted-foreground font-medium">{kpi.label}</p>
                  <div
                    className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center ${kpi.color}`}
                  >
                    {kpi.icon}
                  </div>
                </div>
                <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-12 gap-5">
            {/* Backup List */}
            <div className="col-span-8">
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                  <p className="text-sm font-semibold text-foreground">Histórico de Backups</p>
                  {lastRefresh && (
                    <p className="text-xs text-muted-foreground">
                      Atualizado {timeAgo(lastRefresh.toISOString())}
                    </p>
                  )}
                </div>
                <div className="divide-y divide-border">
                  {loading && backups.length === 0 && (
                    <div className="px-5 py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                      <Loader2 size={16} className="animate-spin" />
                      Carregando backups…
                    </div>
                  )}
                  {!loading && backups.length === 0 && !error && (
                    <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                      Nenhum backup registrado. Clique em &quot;Executar Backup&quot; para criar o
                      primeiro.
                    </div>
                  )}
                  {backups.map((b) => {
                    const sm = STATUS_META[b.status];
                    const tm = TYPE_META[b.type];
                    return (
                      <div
                        key={b.id}
                        className="px-5 py-4 flex items-center gap-4 hover:bg-muted/30 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="text-sm font-medium text-foreground truncate">{b.name}</p>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium ${tm.color}`}
                            >
                              {tm.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground">
                            <span>{formatDate(b.createdAt)}</span>
                            {b.sizeBytes !== null && <span>• {formatBytes(b.sizeBytes)}</span>}
                            {b.durationMs !== null && <span>• {formatDuration(b.durationMs)}</span>}
                            {b.tables > 0 && <span>• {b.tables} tabelas</span>}
                            {b.rows > 0 && <span>• ~{b.rows.toLocaleString('pt-BR')} linhas</span>}
                          </div>
                          {b.errorMessage && (
                            <p className="text-xs text-danger mt-1">{b.errorMessage}</p>
                          )}
                        </div>
                        <div
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sm.bg} ${sm.color}`}
                        >
                          {sm.icon}
                          {sm.label}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDelete(b.id)}
                            disabled={deletingId === b.id || b.status === 'running'}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-danger hover:bg-danger/10 transition-colors disabled:opacity-40"
                            title="Excluir registro"
                          >
                            {deletingId === b.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Config Panel */}
            <div className="col-span-4 space-y-4">
              {/* Last backup info */}
              {lastSuccess && (
                <div className="bg-success/10 border border-success/20 rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield size={15} className="text-success" />
                    <p className="text-sm font-semibold text-success">Último Backup OK</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(lastSuccess.createdAt)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatBytes(lastSuccess.sizeBytes)} • {formatDuration(lastSuccess.durationMs)}
                  </p>
                </div>
              )}

              {/* Auto backup config */}
              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
                  Configurações
                </p>
                <div className="space-y-4">
                  {/* Auto backup toggle */}
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">Backup Automático</p>
                      <p className="text-xs text-muted-foreground">Executar backups agendados</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.autoBackup}
                      aria-label="Backup automático"
                      onClick={() => setConfig((c) => ({ ...c, autoBackup: !c.autoBackup }))}
                      className={`relative w-10 h-5 rounded-full transition-colors ${config.autoBackup ? 'bg-primary' : 'bg-muted'}`}
                    >
                      <span
                        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${config.autoBackup ? 'translate-x-5' : 'translate-x-0.5'}`}
                      />
                    </button>
                  </div>

                  {/* Frequency */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1.5">Frequência</p>
                    <select
                      aria-label="Frequência do backup"
                      value={config.frequency}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          frequency: e.target.value as BackupConfig['frequency'],
                        }))
                      }
                      disabled={!config.autoBackup}
                      className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                    >
                      <option value="daily">Diário</option>
                      <option value="weekly">Semanal</option>
                      <option value="monthly">Mensal</option>
                    </select>
                  </div>

                  {/* Retention */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1.5">
                      Retenção:{' '}
                      <span className="text-foreground font-semibold">
                        {config.retentionDays} dias
                      </span>
                    </p>
                    <input
                      aria-label="Dias de retenção do backup"
                      type="range"
                      min={7}
                      max={90}
                      step={7}
                      value={config.retentionDays}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, retentionDays: Number(e.target.value) }))
                      }
                      className="w-full accent-primary"
                    />
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span>7d</span>
                      <span>90d</span>
                    </div>
                  </div>

                  {/* Checkboxes */}
                  {[
                    { key: 'includeSchema', label: 'Incluir Schema' },
                    { key: 'includeData', label: 'Incluir Dados' },
                  ].map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config[key as keyof BackupConfig] as boolean}
                        onChange={(e) => setConfig((c) => ({ ...c, [key]: e.target.checked }))}
                        className="w-4 h-4 accent-primary rounded"
                      />
                      <span className="text-sm text-foreground">{label}</span>
                    </label>
                  ))}

                  <button
                    onClick={handleSaveConfig}
                    disabled={savingConfig}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors mt-2 disabled:opacity-60"
                  >
                    {savingConfig ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    {configSaved ? 'Configurações salvas' : 'Salvar Configurações'}
                  </button>
                </div>
              </div>

              {/* Next scheduled */}
              {config.autoBackup && (
                <div className="bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock size={14} className="text-warning" />
                    <p className="text-sm font-semibold text-foreground">Política configurada</p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {config.frequency === 'daily'
                      ? 'Backup diário'
                      : config.frequency === 'weekly'
                        ? 'Backup semanal'
                        : 'Backup mensal'}{' '}
                    com retenção de {config.retentionDays} dias
                  </p>
                  <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                    <ChevronRight size={12} />
                    Os backups completos de dados do banco são gerenciados pelo Supabase; aqui ficam
                    os registros e a política.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
