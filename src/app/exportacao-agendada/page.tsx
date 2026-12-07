'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  CalendarClock,
  Mail,
  FileText,
  FileDown,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  Send,
  X,
  Save,
  Loader2,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────
type ExportFormat = 'csv' | 'pdf';
type ExportFrequency = 'daily' | 'weekly' | 'monthly';
type ExportStatus = 'active' | 'paused' | 'error';
type ReportType =
  | 'price_comparison'
  | 'inflation_weekly'
  | 'basket_summary'
  | 'top_movers'
  | 'chain_competitiveness'
  | 'watchlist_alerts';

interface ScheduledExport {
  id: string;
  name: string;
  reportType: ReportType;
  format: ExportFormat;
  frequency: ExportFrequency;
  dayOfWeek?: number; // 0=Sun … 6=Sat (weekly)
  dayOfMonth?: number; // 1-28 (monthly)
  hour: number;
  recipients: string[];
  status: ExportStatus;
  lastSent?: string;
  nextSend: string;
  createdAt: string;
}

interface ScheduleRow {
  id: string;
  name: string;
  report_type: string;
  format: ExportFormat;
  frequency: ExportFrequency;
  day_of_week: number | null;
  day_of_month: number | null;
  hour_of_day: number;
  recipients: string[] | null;
  export_status: ExportStatus;
  last_sent_at: string | null;
  next_send_at: string | null;
  created_at: string | null;
}

interface LogRow {
  id: string;
  schedule_id: string | null;
  sent_at: string | null;
  format: ExportFormat;
  recipients_count: number;
  log_status: 'success' | 'failed';
  error_message: string | null;
  scheduled_exports: { name: string } | null;
}

const fmtDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const mapSchedule = (r: ScheduleRow): ScheduledExport => ({
  id: r.id,
  name: r.name,
  reportType: r.report_type as ReportType,
  format: r.format,
  frequency: r.frequency,
  dayOfWeek: r.day_of_week ?? undefined,
  dayOfMonth: r.day_of_month ?? undefined,
  hour: r.hour_of_day,
  recipients: r.recipients ?? [],
  status: r.export_status,
  lastSent: r.last_sent_at ? fmtDateTime(r.last_sent_at) : undefined,
  nextSend: r.export_status === 'active' ? fmtDateTime(r.next_send_at) : '—',
  createdAt: r.created_at ? r.created_at.slice(0, 10) : '—',
});

interface ExportLog {
  id: string;
  scheduleId: string;
  scheduleName: string;
  sentAt: string;
  format: ExportFormat;
  recipients: number;
  status: 'success' | 'failed';
  errorMsg?: string;
}

// ── Report types ──────────────────────────────────────────────
const REPORT_TYPES: { value: ReportType; label: string; description: string }[] = [
  {
    value: 'price_comparison',
    label: 'Comparação de Preços',
    description: 'Tabela completa de preços por rede e produto',
  },
  {
    value: 'inflation_weekly',
    label: 'Inflação Semanal',
    description: 'Variação de preços da cesta básica na semana',
  },
  {
    value: 'basket_summary',
    label: 'Resumo da Cesta Básica',
    description: 'Custo total e variação mensal da cesta',
  },
  {
    value: 'top_movers',
    label: 'Maiores Variações',
    description: 'Produtos com maior alta e queda no período',
  },
  {
    value: 'chain_competitiveness',
    label: 'Competitividade por Rede',
    description: 'Score e ranking de competitividade das redes',
  },
  {
    value: 'watchlist_alerts',
    label: 'Alertas da Watchlist',
    description: 'Seus produtos monitorados e os alertas de preço mínimo/máximo disparados',
  },
];

const MAX_RECIPIENTS = 5;

const DAYS_OF_WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const FREQ_LABELS: Record<ExportFrequency, string> = {
  daily: 'Diário',
  weekly: 'Semanal',
  monthly: 'Mensal',
};

const FORMAT_ICON = {
  csv: <FileText size={14} className="text-success" />,
  pdf: <FileDown size={14} className="text-danger" />,
};

const STATUS_CONFIG: Record<ExportStatus, { label: string; color: string; bg: string }> = {
  active: { label: 'Ativo', color: 'text-success', bg: 'bg-success/10' },
  paused: { label: 'Pausado', color: 'text-warning', bg: 'bg-warning/10' },
  error: { label: 'Erro', color: 'text-danger', bg: 'bg-danger/10' },
};

// ── Form Modal ─────────────────────────────────────────────────
interface FormState {
  name: string;
  reportType: ReportType;
  format: ExportFormat;
  frequency: ExportFrequency;
  dayOfWeek: number;
  dayOfMonth: number;
  hour: number;
  recipientInput: string;
  recipients: string[];
}

const DEFAULT_FORM: FormState = {
  name: '',
  reportType: 'price_comparison',
  format: 'csv',
  frequency: 'weekly',
  dayOfWeek: 1,
  dayOfMonth: 1,
  hour: 8,
  recipientInput: '',
  recipients: [],
};

function ScheduleModal({
  initial,
  onSave,
  onClose,
}: {
  initial?: Partial<FormState>;
  onSave: (f: FormState) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<FormState>({ ...DEFAULT_FORM, ...initial });
  const [emailError, setEmailError] = useState('');

  const set = (k: keyof FormState, v: unknown) => setForm((prev) => ({ ...prev, [k]: v }));

  const addRecipient = () => {
    const email = form.recipientInput.trim();
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(email)) {
      setEmailError('E-mail inválido');
      return;
    }
    if (form.recipients.length >= MAX_RECIPIENTS) {
      setEmailError(`No máximo ${MAX_RECIPIENTS} destinatários por agendamento`);
      return;
    }
    if (form.recipients.includes(email)) {
      setEmailError('E-mail já adicionado');
      return;
    }
    setEmailError('');
    set('recipients', [...form.recipients, email]);
    set('recipientInput', '');
  };

  const removeRecipient = (email: string) =>
    set(
      'recipients',
      form.recipients.filter((r) => r !== email)
    );

  const canSave = form.name.trim() && form.recipients.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">
            {initial?.name ? 'Editar Agendamento' : 'Novo Agendamento'}
          </h2>
          <button onClick={onClose} className="btn-ghost p-1.5 rounded-lg">
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Name */}
          <div>
            <label
              htmlFor="exportacao-agendada-nome-do-agendamento"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Nome do Agendamento
            </label>
            <input
              id="exportacao-agendada-nome-do-agendamento"
              type="text"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Ex: Relatório Semanal de Preços"
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Report type */}
          <div>
            <label
              htmlFor="exportacao-agendada-tipo-de-relatorio"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Tipo de Relatório
            </label>
            <select
              id="exportacao-agendada-tipo-de-relatorio"
              value={form.reportType}
              onChange={(e) => set('reportType', e.target.value as ReportType)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground mt-1">
              {REPORT_TYPES.find((r) => r.value === form.reportType)?.description}
            </p>
          </div>

          {/* Format */}
          <div>
            <label
              htmlFor="exportacao-agendada-formato"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Formato
            </label>
            <div className="flex gap-3">
              {(['csv', 'pdf'] as ExportFormat[]).map((fmt) => (
                <button
                  id="exportacao-agendada-formato"
                  key={fmt}
                  type="button"
                  onClick={() => set('format', fmt)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    form.format === fmt
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:border-primary/50'
                  }`}
                >
                  {FORMAT_ICON[fmt]}
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Frequency */}
          <div>
            <label
              htmlFor="exportacao-agendada-frequencia"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Frequência
            </label>
            <div className="flex gap-2">
              {(['daily', 'weekly', 'monthly'] as ExportFrequency[]).map((f) => (
                <button
                  id="exportacao-agendada-frequencia"
                  key={f}
                  onClick={() => set('frequency', f)}
                  className={`flex-1 py-2 rounded-lg border text-xs font-medium transition-colors ${
                    form.frequency === f
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:border-primary/50'
                  }`}
                >
                  {FREQ_LABELS[f]}
                </button>
              ))}
            </div>
          </div>

          {/* Day selector */}
          {form.frequency === 'weekly' && (
            <div>
              <label
                htmlFor="exportacao-agendada-dia-da-semana"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                Dia da Semana
              </label>
              <div className="flex gap-1.5">
                {DAYS_OF_WEEK.map((d, i) => (
                  <button
                    id="exportacao-agendada-dia-da-semana"
                    key={d}
                    onClick={() => set('dayOfWeek', i)}
                    className={`flex-1 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      form.dayOfWeek === i
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.frequency === 'monthly' && (
            <div>
              <label
                htmlFor="exportacao-agendada-dia-do-mes"
                className="block text-xs font-medium text-muted-foreground mb-1.5"
              >
                Dia do Mês
              </label>
              <input
                id="exportacao-agendada-dia-do-mes"
                type="number"
                min={1}
                max={28}
                value={form.dayOfMonth}
                onChange={(e) => set('dayOfMonth', Number(e.target.value))}
                className="w-24 px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          )}

          {/* Hour */}
          <div>
            <label
              htmlFor="exportacao-agendada-horario-de-envio"
              className="block text-xs font-medium text-muted-foreground mb-1.5"
            >
              Horário de Envio
            </label>
            <select
              id="exportacao-agendada-horario-de-envio"
              value={form.hour}
              onChange={(e) => set('hour', Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>
                  {String(i).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>

          {/* Recipients */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5">
              Destinatários ({form.recipients.length}/{MAX_RECIPIENTS})
            </label>
            <div className="flex gap-2">
              <input
                aria-label="Destinatário do e-mail"
                type="email"
                value={form.recipientInput}
                onChange={(e) => set('recipientInput', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addRecipient()}
                placeholder="email@empresa.com"
                className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <button onClick={addRecipient} className="btn-primary px-3 py-2 rounded-lg text-sm">
                <Plus size={15} />
              </button>
            </div>
            {emailError && <p className="text-xs text-danger mt-1">{emailError}</p>}
            {form.recipients.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {form.recipients.map((r) => (
                  <span
                    key={r}
                    className="flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20"
                  >
                    {r}
                    <button onClick={() => removeRecipient(r)}>
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-5 border-t border-border">
          <button onClick={onClose} className="btn-ghost px-4 py-2 rounded-lg text-sm">
            Cancelar
          </button>
          <button
            onClick={() => canSave && onSave(form)}
            disabled={!canSave}
            className="btn-primary flex items-center gap-2 px-4 py-2 rounded-lg text-sm disabled:opacity-50"
          >
            <Save size={14} />
            Salvar Agendamento
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────
export default function ExportacaoAgendadaPage() {
  const { user } = useAuth();
  const [schedules, setSchedules] = useState<ScheduledExport[]>([]);
  const [logs, setLogs] = useState<ExportLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduledExport | null>(null);
  const [activeTab, setActiveTab] = useState<'schedules' | 'logs'>('schedules');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    const supabase = createClient();

    const { data: sData, error: sErr } = await supabase
      .from('scheduled_exports')
      .select(
        'id, name, report_type, format, frequency, day_of_week, day_of_month, hour_of_day, recipients, export_status, last_sent_at, next_send_at, created_at'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (sErr) {
      setLoadError(sErr.message);
      setSchedules([]);
      setLogs([]);
      setLoading(false);
      return;
    }
    setSchedules(((sData ?? []) as unknown as ScheduleRow[]).map(mapSchedule));

    const { data: lData, error: lErr } = await supabase
      .from('export_logs')
      .select(
        'id, schedule_id, sent_at, format, recipients_count, log_status, error_message, scheduled_exports(name)'
      )
      .eq('user_id', user.id)
      .order('sent_at', { ascending: false })
      .limit(100);

    if (lErr) {
      setLoadError(lErr.message);
      setLogs([]);
    } else {
      setLogs(
        ((lData ?? []) as unknown as LogRow[]).map((l) => ({
          id: l.id,
          scheduleId: l.schedule_id ?? '',
          scheduleName: l.scheduled_exports?.name ?? 'Agendamento removido',
          sentAt: fmtDateTime(l.sent_at),
          format: l.format,
          recipients: l.recipients_count,
          status: l.log_status,
          errorMsg: l.error_message ?? undefined,
        }))
      );
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleStatus = async (s: ScheduledExport) => {
    const supabase = createClient();
    const next: ExportStatus = s.status === 'active' ? 'paused' : 'active';
    const { error } = await supabase
      .from('scheduled_exports')
      .update({ export_status: next })
      .eq('id', s.id)
      .eq('user_id', user?.id ?? '');
    if (error) {
      showToast(`Erro: ${error.message}`);
      return;
    }
    await loadData();
  };

  const deleteSchedule = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('scheduled_exports')
      .delete()
      .eq('id', id)
      .eq('user_id', user?.id ?? '');
    if (error) {
      showToast(`Erro: ${error.message}`);
      return;
    }
    showToast('Agendamento removido.');
    await loadData();
  };

  const sendNow = async (s: ScheduledExport) => {
    setSendingId(s.id);
    const supabase = createClient();
    // A função valida a posse do agendamento e limita envios manuais a 1 a cada 10 minutos.
    const { data, error } = await supabase.functions.invoke('send-scheduled-exports', {
      body: { scheduleId: s.id },
    });
    setSendingId(null);
    if (error) {
      // non-2xx: a função devolve { error } no corpo; tenta mostrar a mensagem real
      let msg = error.message;
      try {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json() : null;
        if (body?.error) msg = body.error;
      } catch {
        /* mantém a mensagem genérica */
      }
      showToast(`Erro: ${msg}`);
      await loadData();
      return;
    }
    const res = data as { success?: boolean; sent?: number; error?: string | null } | null;
    showToast(
      res?.success
        ? `Relatório enviado a ${res.sent ?? 0} destinatário(s).`
        : `Não enviado: ${res?.error ?? 'veja o histórico de envios.'}`
    );
    await loadData();
  };

  const handleSave = async (form: FormState) => {
    const supabase = createClient();
    const payload = {
      name: form.name,
      report_type: form.reportType,
      format: form.format,
      frequency: form.frequency,
      day_of_week: form.frequency === 'weekly' ? form.dayOfWeek : null,
      day_of_month: form.frequency === 'monthly' ? form.dayOfMonth : null,
      hour_of_day: form.hour,
      recipients: form.recipients,
    };

    if (editingSchedule) {
      const { error } = await supabase
        .from('scheduled_exports')
        .update(payload)
        .eq('id', editingSchedule.id)
        .eq('user_id', user?.id ?? '');
      if (error) {
        showToast(`Erro: ${error.message}`);
        return;
      }
      showToast('Agendamento atualizado.');
    } else {
      const { error } = await supabase
        .from('scheduled_exports')
        .insert({ ...payload, user_id: user?.id, export_status: 'active' });
      if (error) {
        showToast(`Erro: ${error.message}`);
        return;
      }
      showToast('Agendamento criado com sucesso!');
    }
    setShowModal(false);
    setEditingSchedule(null);
    await loadData();
  };

  const successLogs = logs.filter((l) => l.status === 'success').length;
  const kpis = {
    total: schedules.length,
    active: schedules.filter((s) => s.status === 'active').length,
    successRate: logs.length > 0 ? Math.round((successLogs / logs.length) * 100) : 0,
    totalSent: successLogs,
  };

  return (
    <AppLayout>
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        {/* Toast */}
        {toastMsg && (
          <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-card border border-border rounded-xl px-4 py-3 shadow-lg text-sm text-foreground">
            <CheckCircle2 size={15} className="text-success" />
            {toastMsg}
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <CalendarClock size={22} className="text-primary" />
              <h1 className="page-title">Exportação Agendada</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Envie relatórios em CSV automaticamente por e-mail (execução de hora em hora, no
              minuto 5; até {MAX_RECIPIENTS} destinatários por agendamento)
            </p>
          </div>
          <button
            onClick={() => {
              setEditingSchedule(null);
              setShowModal(true);
            }}
            className="btn-primary flex items-center gap-2 px-4 py-2 rounded-lg text-sm"
          >
            <Plus size={15} />
            Novo Agendamento
          </button>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            {
              label: 'Total de Agendamentos',
              value: kpis.total,
              icon: <CalendarClock size={18} className="text-primary" />,
              sub: 'configurados',
            },
            {
              label: 'Ativos',
              value: kpis.active,
              icon: <CheckCircle2 size={18} className="text-success" />,
              sub: 'em execução',
            },
            {
              label: 'Taxa de Sucesso',
              value: `${kpis.successRate}%`,
              icon: <Send size={18} className="text-primary" />,
              sub: 'dos envios',
            },
            {
              label: 'Relatórios Enviados',
              value: kpis.totalSent,
              icon: <Mail size={18} className="text-muted-foreground" />,
              sub: 'no histórico',
            },
          ].map((kpi) => (
            <div key={kpi.label} className="card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{kpi.label}</span>
                {kpi.icon}
              </div>
              <p className="text-2xl font-bold text-foreground">{kpi.value}</p>
              <p className="text-xs text-muted-foreground">{kpi.sub}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border">
          {(['schedules', 'logs'] as const).map((tab) => (
            <button
              aria-pressed={activeTab === tab}
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab === 'schedules' ? 'Agendamentos' : 'Histórico de Envios'}
            </button>
          ))}
        </div>

        {/* Schedules tab */}
        {activeTab === 'schedules' && (
          <div className="space-y-3">
            {loadError && (
              <div
                role="alert"
                className="flex items-center gap-2 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-xs"
              >
                <AlertCircle size={14} />
                {loadError}
              </div>
            )}
            {loading && (
              <div className="card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 size={16} className="animate-spin" />
                Carregando agendamentos…
              </div>
            )}
            {!loading && schedules.length === 0 && (
              <div className="card p-12 text-center text-muted-foreground text-sm">
                Nenhum agendamento configurado. Clique em &quot;Novo Agendamento&quot; para começar.
              </div>
            )}
            {schedules.map((s) => {
              const reportLabel =
                REPORT_TYPES.find((r) => r.value === s.reportType)?.label ?? s.reportType;
              const statusCfg = STATUS_CONFIG[s.status];
              return (
                <div key={s.id} className="card p-4 flex items-start gap-4 flex-wrap">
                  {/* Left: info */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-foreground">{s.name}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusCfg.bg} ${statusCfg.color}`}
                      >
                        {statusCfg.label}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        {FORMAT_ICON[s.format]}
                        {s.format.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <FileText size={12} />
                        {reportLabel}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        {FREQ_LABELS[s.frequency]} às {String(s.hour).padStart(2, '0')}:00
                        {s.frequency === 'weekly' && s.dayOfWeek !== undefined
                          ? ` (${DAYS_OF_WEEK[s.dayOfWeek]})`
                          : ''}
                        {s.frequency === 'monthly' && s.dayOfMonth ? ` (dia ${s.dayOfMonth})` : ''}
                      </span>
                      <span className="flex items-center gap-1">
                        <Mail size={12} />
                        {s.recipients.length} destinatário
                        {s.recipients.length !== 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs flex-wrap">
                      {s.lastSent && (
                        <span className="text-muted-foreground">Último envio: {s.lastSent}</span>
                      )}
                      <span
                        className={
                          s.status === 'active'
                            ? 'text-primary font-medium'
                            : 'text-muted-foreground'
                        }
                      >
                        Próximo: {s.nextSend}
                      </span>
                    </div>

                    {/* Recipients */}
                    <div className="flex flex-wrap gap-1.5">
                      {s.recipients.map((r) => (
                        <span
                          key={r}
                          className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Right: actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => sendNow(s)}
                      disabled={sendingId === s.id}
                      title="Enviar agora"
                      className="btn-ghost p-2 rounded-lg text-xs flex items-center gap-1 disabled:opacity-50"
                    >
                      {sendingId === s.id ? (
                        <Clock size={14} className="animate-spin" />
                      ) : (
                        <Send size={14} />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setEditingSchedule(s);
                        setShowModal(true);
                      }}
                      title="Editar"
                      className="btn-ghost p-2 rounded-lg"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => toggleStatus(s)}
                      title={s.status === 'active' ? 'Pausar' : 'Ativar'}
                      className="btn-ghost p-2 rounded-lg"
                    >
                      {s.status === 'active' ? (
                        <ToggleRight size={18} className="text-success" />
                      ) : (
                        <ToggleLeft size={18} className="text-muted-foreground" />
                      )}
                    </button>
                    <button
                      onClick={() => deleteSchedule(s.id)}
                      title="Remover"
                      className="btn-ghost p-2 rounded-lg text-danger hover:bg-danger/10"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Logs tab */}
        {activeTab === 'logs' && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    {['Agendamento', 'Enviado em', 'Formato', 'Destinatários', 'Status'].map(
                      (h) => (
                        <th
                          scope="col"
                          key={h}
                          className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-sm text-muted-foreground"
                      >
                        Nenhum envio registrado ainda.
                      </td>
                    </tr>
                  )}
                  {logs.map((log) => (
                    <tr
                      key={log.id}
                      className="border-b border-border hover:bg-muted/20 transition-colors"
                    >
                      <td className="px-4 py-3 text-sm text-foreground font-medium">
                        {log.scheduleName}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{log.sentAt}</td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-1 text-xs">
                          {FORMAT_ICON[log.format]}
                          {log.format.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{log.recipients}</td>
                      <td className="px-4 py-3">
                        {log.status === 'success' ? (
                          <span className="flex items-center gap-1 text-xs text-success">
                            <CheckCircle2 size={13} />
                            Enviado
                          </span>
                        ) : (
                          <span
                            className="flex items-center gap-1 text-xs text-danger"
                            title={log.errorMsg}
                          >
                            <AlertCircle size={13} />
                            Falhou
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-border bg-muted/20">
              <p className="text-xs text-muted-foreground">{logs.length} registros no histórico</p>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <ScheduleModal
          initial={
            editingSchedule
              ? {
                  name: editingSchedule.name,
                  reportType: editingSchedule.reportType,
                  format: editingSchedule.format,
                  frequency: editingSchedule.frequency,
                  dayOfWeek: editingSchedule.dayOfWeek ?? 1,
                  dayOfMonth: editingSchedule.dayOfMonth ?? 1,
                  hour: editingSchedule.hour,
                  recipients: editingSchedule.recipients,
                }
              : undefined
          }
          onSave={handleSave}
          onClose={() => {
            setShowModal(false);
            setEditingSchedule(null);
          }}
        />
      )}
    </AppLayout>
  );
}
