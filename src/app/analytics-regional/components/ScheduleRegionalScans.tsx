'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Play,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';
import { useAuth } from '@/contexts/AuthContext';

interface ScheduleRegionalScansProps {
  selectedStates: string[];
}

interface ScanSchedule {
  id: string;
  states: string[];
  frequency: 'daily' | 'weekly' | 'manual';
  next_run: string | null;
  last_run: string | null;
  status: 'idle' | 'running' | 'completed' | 'error';
  label: string;
}

interface ScanLog {
  id: string;
  started_at: string;
  status: 'running' | 'completed' | 'error';
  products_scanned: number;
  chains_scanned: number;
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function formatDateTime(d: Date): string {
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nextWeeklyRun(scanDay: number, scanHour: number): Date {
  const now = new Date();
  const next = new Date(now);
  next.setHours(scanHour, 0, 0, 0);
  const diff = (scanDay - now.getDay() + 7) % 7;
  next.setDate(now.getDate() + diff);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 7);
  return next;
}

export default function ScheduleRegionalScans({ selectedStates }: ScheduleRegionalScansProps) {
  const { canTriggerScan } = useAuth();
  const [schedules, setSchedules] = useState<ScanSchedule[]>([]);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = createClient();
      const [configRes, runsRes, progressRes] = await Promise.all([
        supabase.from('scan_config').select('scan_day, scan_hour').eq('id', 1).maybeSingle(),
        supabase
          .from('scan_runs')
          .select('id, run_date, run_time, chains_scanned, products_found, run_status, created_at')
          .order('created_at', { ascending: false })
          .limit(8),
        supabase.from('scan_progress').select('status').eq('scan_id', 'latest').maybeSingle(),
      ]);

      if (configRes.error) throw new Error(configRes.error.message);
      if (runsRes.error) throw new Error(runsRes.error.message);

      const runs = runsRes.data ?? [];
      const lastCompleted = runs.find(
        (r) => r.run_status === 'completed' || r.run_status === 'partial'
      );
      const lastRunIso = lastCompleted?.created_at ? String(lastCompleted.created_at) : null;
      const isRunning =
        progressRes.data?.status === 'running' || runs.some((r) => r.run_status === 'running');
      const scanDay = configRes.data?.scan_day ?? 3;
      const scanHour = configRes.data?.scan_hour ?? 2;

      setSchedules([
        {
          id: 'sched-weekly',
          states: selectedStates,
          frequency: 'weekly',
          next_run: formatDateTime(nextWeeklyRun(scanDay, scanHour)),
          last_run: lastRunIso,
          status: isRunning ? 'running' : 'idle',
          label: `Varredura Semanal (${WEEKDAYS[scanDay] ?? '—'}, ${String(scanHour).padStart(2, '0')}:00)`,
        },
      ]);

      setLogs(
        runs.map((r) => ({
          id: String(r.id),
          started_at: r.created_at ? String(r.created_at) : `${r.run_date}T${r.run_time}`,
          status:
            r.run_status === 'running'
              ? 'running'
              : r.run_status === 'failed' || r.run_status === 'cancelled'
                ? 'error'
                : 'completed',
          products_scanned: Number(r.products_found ?? 0),
          chains_scanned: Number(r.chains_scanned ?? 0),
        }))
      );
    } catch (e: unknown) {
      setSchedules([]);
      setLogs([]);
      setLoadError(e instanceof Error ? e.message : 'Erro ao carregar varreduras.');
    } finally {
      setLoading(false);
    }
  }, [selectedStates]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRunNow(sched: ScanSchedule) {
    if (!canTriggerScan) return;
    setRunningId(sched.id);
    try {
      const res = await fetch('/api/trigger-scan', { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ?? `Falha ao iniciar varredura (${res.status})`
        );
      }
      await logAuditEvent({
        action: 'regional_scan_triggered',
        entity_type: 'scan_config',
        entity_id: null,
        details: { label: sched.label },
      });
      showToast('success', 'Varredura iniciada. O histórico será atualizado ao concluir.');
      await load();
    } catch (e: unknown) {
      showToast('error', e instanceof Error ? e.message : 'Erro ao iniciar varredura.');
    } finally {
      setRunningId(null);
    }
  }

  const STATUS_ICON: Record<ScanSchedule['status'], React.ReactNode> = {
    idle: <Clock size={13} className="text-muted-foreground" />,
    running: <Loader2 size={13} className="text-primary animate-spin" />,
    completed: <CheckCircle2 size={13} className="text-success" />,
    error: <AlertTriangle size={13} className="text-destructive" />,
  };

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-primary/10 text-primary">
            <Calendar size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Agendamento de Varreduras</h3>
            <p className="text-xs text-muted-foreground">
              Agenda configurada em Configuração de Varredura e histórico real de execuções
            </p>
          </div>
        </div>
        <button
          aria-expanded={expanded}
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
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

      {expanded && (
        <>
          {loading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <AlertTriangle size={24} className="text-destructive mb-2" />
              <p className="text-sm font-medium text-foreground">Erro ao carregar varreduras</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {schedules.map((sched) => (
                <div
                  key={sched.id}
                  className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card"
                >
                  <div className="shrink-0">{STATUS_ICON[sched.status]}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-foreground">{sched.label}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border capitalize">
                        {sched.frequency}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock size={10} />
                        Próxima: {sched.next_run ?? '—'}
                      </span>
                      <span>
                        Última:{' '}
                        {sched.last_run
                          ? new Date(sched.last_run).toLocaleDateString('pt-BR')
                          : 'Nenhuma varredura concluída'}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin size={10} />
                        {sched.states.length > 0
                          ? `${sched.states.slice(0, 4).join(', ')}${sched.states.length > 4 ? ` +${sched.states.length - 4}` : ''}`
                          : 'Todos os estados'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRunNow(sched)}
                    disabled={
                      runningId === sched.id || sched.status === 'running' || !canTriggerScan
                    }
                    title={
                      canTriggerScan
                        ? undefined
                        : 'Apenas o Master Admin pode iniciar varreduras manuais'
                    }
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary border border-primary/20 text-xs font-medium hover:bg-primary/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    {runningId === sched.id ? (
                      <Loader2 size={11} className="animate-spin" />
                    ) : (
                      <Play size={11} />
                    )}
                    Executar
                  </button>
                </div>
              ))}
            </div>
          )}

          {!loading && !loadError && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
                Histórico Recente
              </p>
              {logs.length === 0 ? (
                <p className="text-xs text-muted-foreground px-3 py-2 rounded-lg bg-muted/50 border border-border">
                  Nenhuma varredura registrada ainda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg bg-muted/50 border border-border text-xs"
                    >
                      {log.status === 'completed' ? (
                        <CheckCircle2 size={12} className="text-success shrink-0" />
                      ) : log.status === 'error' ? (
                        <AlertTriangle size={12} className="text-destructive shrink-0" />
                      ) : (
                        <Loader2 size={12} className="text-primary animate-spin shrink-0" />
                      )}
                      <span className="text-muted-foreground">
                        {new Date(log.started_at).toLocaleDateString('pt-BR')}{' '}
                        {new Date(log.started_at).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="text-foreground font-medium">
                        {log.products_scanned.toLocaleString('pt-BR')} produtos
                      </span>
                      <span className="text-muted-foreground ml-auto">
                        {log.chains_scanned} redes
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
