'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import {
  Mail,
  Eye,
  Edit3,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Loader2,
  Send,
  CalendarClock,
  Users,
  TrendingUp,
  Zap,
  RefreshCw,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────
interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  description: string;
  variables: string[];
  body: string;
}

type TabMode = 'edit' | 'preview';

interface WeeklySendResult {
  success: boolean;
  sent?: number;
  failed?: number;
  total?: number;
  error?: string;
}

// ── Default Templates ─────────────────────────────────────────
const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: 'price_alert',
    name: 'Alerta de Preço',
    subject: '⚠️ Alerta de Preço: {{productName}} variou {{changePct}}%',
    description: 'Enviado quando um produto ultrapassa o limiar de variação configurado.',
    variables: ['productName', 'chainName', 'oldPrice', 'newPrice', 'changePct', 'thresholdValue'],
    body: `<div style="font-family: 'Plus Jakarta Sans', sans-serif; max-width: 600px; margin: 0 auto; background: #F8FAFC; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0;">
  <div style="background: #0F4C81; padding: 28px 32px;">
    <h1 style="color: #FFFFFF; margin: 0; font-size: 20px; font-weight: 700;">⚠️ Alerta de Preço Disparado</h1>
    <p style="color: #93C5FD; margin: 6px 0 0; font-size: 14px;">PrecoBR — Monitor de Preços</p>
  </div>
  <div style="padding: 32px;">
    <p style="color: #0F172A; font-size: 15px; margin: 0 0 20px;">Olá,</p>
    <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
      O produto <strong>{{productName}}</strong> na rede <strong>{{chainName}}</strong> registrou uma variação de
      <strong style="color: #DC2626;">{{changePct}}%</strong>, ultrapassando o limiar configurado de {{thresholdValue}}.
    </p>
    <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 20px; margin-bottom: 24px;">
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Preço Anterior</td>
          <td style="padding: 8px 0; color: #0F172A; font-size: 14px; font-weight: 600; text-align: right;">R$ {{oldPrice}}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Preço Atual</td>
          <td style="padding: 8px 0; color: #DC2626; font-size: 14px; font-weight: 700; text-align: right;">R$ {{newPrice}}</td>
        </tr>
        <tr style="border-top: 1px solid #E2E8F0;">
          <td style="padding: 12px 0 0; color: #64748B; font-size: 13px;">Variação</td>
          <td style="padding: 12px 0 0; color: #DC2626; font-size: 15px; font-weight: 700; text-align: right;">{{changePct}}%</td>
        </tr>
      </table>
    </div>
    <a href="{{dashboardUrl}}" style="display: inline-block; background: #0F4C81; color: #FFFFFF; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">Ver no Dashboard →</a>
  </div>
  <div style="padding: 20px 32px; border-top: 1px solid #E2E8F0; background: #F1F5F9;">
    <p style="color: #94A3B8; font-size: 12px; margin: 0;">Este email foi gerado automaticamente pelo PrecoBR. Para gerenciar alertas, acesse as configurações.</p>
  </div>
</div>`,
  },
  {
    id: 'threshold_breach',
    name: 'Violação de Limiar',
    subject: '🚨 Limiar Violado: {{productName}} — Ação Necessária',
    description: 'Enviado para administradores quando um limiar crítico é violado.',
    variables: [
      'productName',
      'chainName',
      'oldPrice',
      'newPrice',
      'changePct',
      'thresholdValue',
      'thresholdType',
    ],
    body: `<div style="font-family: 'Plus Jakarta Sans', sans-serif; max-width: 600px; margin: 0 auto; background: #F8FAFC; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0;">
  <div style="background: #DC2626; padding: 28px 32px;">
    <h1 style="color: #FFFFFF; margin: 0; font-size: 20px; font-weight: 700;">🚨 Limiar Crítico Violado</h1>
    <p style="color: #FCA5A5; margin: 6px 0 0; font-size: 14px;">Requer atenção imediata — PrecoBR</p>
  </div>
  <div style="padding: 32px;">
    <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px; padding: 16px; margin-bottom: 24px;">
      <p style="color: #991B1B; font-size: 14px; font-weight: 600; margin: 0;">
        O produto <strong>{{productName}}</strong> ultrapassou o limiar de {{thresholdValue}} ({{thresholdType}}) na rede {{chainName}}.
      </p>
    </div>
    <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 20px; margin-bottom: 24px;">
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Preço Anterior</td>
          <td style="padding: 8px 0; color: #0F172A; font-size: 14px; font-weight: 600; text-align: right;">R$ {{oldPrice}}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Preço Atual</td>
          <td style="padding: 8px 0; color: #DC2626; font-size: 14px; font-weight: 700; text-align: right;">R$ {{newPrice}}</td>
        </tr>
        <tr style="border-top: 1px solid #E2E8F0;">
          <td style="padding: 12px 0 0; color: #64748B; font-size: 13px;">Variação Total</td>
          <td style="padding: 12px 0 0; color: #DC2626; font-size: 15px; font-weight: 700; text-align: right;">{{changePct}}%</td>
        </tr>
      </table>
    </div>
    <a href="{{dashboardUrl}}" style="display: inline-block; background: #DC2626; color: #FFFFFF; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">Revisar Agora →</a>
  </div>
  <div style="padding: 20px 32px; border-top: 1px solid #E2E8F0; background: #F1F5F9;">
    <p style="color: #94A3B8; font-size: 12px; margin: 0;">Notificação automática do PrecoBR. Acesse o painel para gerenciar limiares.</p>
  </div>
</div>`,
  },
  {
    id: 'welcome',
    name: 'Boas-vindas',
    subject: '👋 Bem-vindo ao PrecoBR, {{userName}}!',
    description: 'Enviado para novos usuários após o cadastro.',
    variables: ['userName', 'userEmail', 'role', 'dashboardUrl'],
    body: `<div style="font-family: 'Plus Jakarta Sans', sans-serif; max-width: 600px; margin: 0 auto; background: #F8FAFC; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0;">
  <div style="background: linear-gradient(135deg, #0F4C81 0%, #1e6bb8 100%); padding: 40px 32px; text-align: center;">
    <h1 style="color: #FFFFFF; margin: 0 0 8px; font-size: 24px; font-weight: 800;">Bem-vindo ao PrecoBR</h1>
    <p style="color: #93C5FD; margin: 0; font-size: 15px;">Monitor de Preços em Tempo Real</p>
  </div>
  <div style="padding: 32px;">
    <p style="color: #0F172A; font-size: 16px; font-weight: 600; margin: 0 0 12px;">Olá, {{userName}}! 👋</p>
    <p style="color: #334155; font-size: 14px; line-height: 1.7; margin: 0 0 24px;">
      Sua conta foi criada com sucesso. Você tem acesso ao PrecoBR com o perfil <strong>{{role}}</strong>.
      Comece a monitorar preços, configurar alertas e exportar relatórios agora mesmo.
    </p>
    <div style="background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 10px; padding: 20px; margin-bottom: 28px;">
      <p style="color: #1D4ED8; font-size: 13px; font-weight: 600; margin: 0 0 8px;">Suas credenciais de acesso:</p>
      <p style="color: #1E40AF; font-size: 13px; margin: 0;">Email: <strong>{{userEmail}}</strong></p>
    </div>
    <a href="{{dashboardUrl}}" style="display: inline-block; background: #0F4C81; color: #FFFFFF; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 700;">Acessar Dashboard →</a>
  </div>
  <div style="padding: 20px 32px; border-top: 1px solid #E2E8F0; background: #F1F5F9;">
    <p style="color: #94A3B8; font-size: 12px; margin: 0;">PrecoBR — Monitoramento de Preços. Em caso de dúvidas, entre em contato com o administrador.</p>
  </div>
</div>`,
  },
];

// ── Weekly Summary Panel ──────────────────────────────────────
function WeeklySummaryPanel() {
  const [previewEmail, setPreviewEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [result, setResult] = useState<WeeklySendResult | null>(null);

  const supabase = createClient();

  const handleSendPreview = async () => {
    if (!previewEmail) return;
    setSending(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('send-weekly-summary', {
        body: { preview: true, recipientEmail: previewEmail },
      });
      if (error) throw new Error(error.message);
      setResult(data as WeeklySendResult);
    } catch (e) {
      setResult({ success: false, error: (e as Error).message });
    } finally {
      setSending(false);
    }
  };

  const handleSendAll = async () => {
    setSendingAll(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('send-weekly-summary', {
        body: { manual: true },
      });
      if (error) throw new Error(error.message);
      setResult(data as WeeklySendResult);
    } catch (e) {
      setResult({ success: false, error: (e as Error).message });
    } finally {
      setSendingAll(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden mb-6">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-gradient-to-r from-primary/5 to-transparent">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <CalendarClock size={18} className="text-primary" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">Resumo Semanal Automatizado</p>
            <p className="text-xs text-muted-foreground">
              Enviado toda segunda-feira às 08:00 UTC via Resend
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-success/10 border border-success/20 rounded-full">
          <div className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          <span className="text-xs font-semibold text-success">Agendado</span>
        </div>
      </div>

      <div className="p-5">
        {/* Coverage chips */}
        <div className="flex flex-wrap gap-2 mb-5">
          {[
            {
              icon: TrendingUp,
              label: 'Top Movers',
              color: 'text-blue-600 bg-blue-50 border-blue-200',
            },
            {
              icon: RefreshCw,
              label: 'Métricas de Inflação',
              color: 'text-amber-600 bg-amber-50 border-amber-200',
            },
            {
              icon: Eye,
              label: 'Watchlist Changes',
              color: 'text-green-600 bg-green-50 border-green-200',
            },
            {
              icon: Zap,
              label: 'Anomalias Detectadas',
              color: 'text-red-600 bg-red-50 border-red-200',
            },
            {
              icon: Users,
              label: 'Todos os Usuários Ativos',
              color: 'text-purple-600 bg-purple-50 border-purple-200',
            },
          ].map(({ icon: Icon, label, color }) => (
            <span
              key={label}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${color}`}
            >
              <Icon size={11} />
              {label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4">
          {/* Preview / Test send */}
          <div className="bg-muted/40 border border-border rounded-xl p-4">
            <p className="text-xs font-semibold text-foreground mb-1">Enviar Preview</p>
            <p className="text-xs text-muted-foreground mb-3">
              Teste o email em um endereço específico antes do envio em massa.
            </p>
            <input
              aria-label="E-mail para o preview"
              type="email"
              value={previewEmail}
              onChange={(e) => setPreviewEmail(e.target.value)}
              placeholder="email@exemplo.com"
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 mb-2"
            />
            <button
              onClick={handleSendPreview}
              disabled={!previewEmail || sending}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              {sending ? 'Enviando...' : 'Enviar Preview'}
            </button>
          </div>

          {/* Send to all */}
          <div className="bg-muted/40 border border-border rounded-xl p-4">
            <p className="text-xs font-semibold text-foreground mb-1">Disparar Agora</p>
            <p className="text-xs text-muted-foreground mb-3">
              Envia o resumo semanal imediatamente para todos os usuários ativos.
            </p>
            <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg mb-2">
              <AlertCircle size={13} className="text-amber-600 shrink-0" />
              <p className="text-xs text-amber-700">
                Isso enviará emails para todos os usuários ativos.
              </p>
            </div>
            <button
              onClick={handleSendAll}
              disabled={sendingAll}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 transition-colors disabled:opacity-50"
            >
              {sendingAll ? <Loader2 size={13} className="animate-spin" /> : <Users size={13} />}
              {sendingAll ? 'Enviando...' : 'Enviar para Todos'}
            </button>
          </div>
        </div>

        {/* Result feedback */}
        {result && (
          <div
            className={`mt-4 flex items-start gap-3 px-4 py-3 rounded-lg border text-sm ${
              result.success
                ? 'bg-success/10 border-success/20 text-success'
                : 'bg-danger/10 border-danger/20 text-danger'
            }`}
          >
            {result.success ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
            )}
            <div>
              {result.success ? (
                <p className="font-semibold">
                  Resumo enviado com sucesso!{' '}
                  {result.sent !== undefined && (
                    <span className="font-normal">
                      {result.sent} de {result.total} emails entregues
                      {result.failed ? `, ${result.failed} falha(s)` : ''}.
                    </span>
                  )}
                </p>
              ) : (
                <p className="font-semibold">
                  Erro ao enviar: <span className="font-normal">{result.error}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────
export default function EmailTemplatesPage() {
  const [templates, setTemplates] = useState<EmailTemplate[]>(DEFAULT_TEMPLATES);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_TEMPLATES[0].id);
  const [tab, setTab] = useState<TabMode>('edit');
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [testEmail, setTestEmail] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [showVariables, setShowVariables] = useState(false);

  const selected = templates.find((t) => t.id === selectedId)!;

  const updateField = (field: keyof EmailTemplate, value: string) => {
    setTemplates((prev) => prev.map((t) => (t.id === selectedId ? { ...t, [field]: value } : t)));
    setSaveStatus('idle');
  };

  const handleSave = async () => {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 800));
    setSaving(false);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 3000);
  };

  const handleReset = () => {
    const original = DEFAULT_TEMPLATES.find((t) => t.id === selectedId);
    if (original) {
      setTemplates((prev) => prev.map((t) => (t.id === selectedId ? { ...original } : t)));
      setSaveStatus('idle');
    }
  };

  const handleSendTest = async () => {
    if (!testEmail) return;
    setSendingTest(true);
    await new Promise((r) => setTimeout(r, 1200));
    setSendingTest(false);
    setTestStatus('sent');
    setTimeout(() => setTestStatus('idle'), 4000);
  };

  const insertVariable = (v: string) => {
    const textarea = document.getElementById('template-body') as HTMLTextAreaElement | null;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const current = selected.body;
    const newVal = current.slice(0, start) + `{{${v}}}` + current.slice(end);
    updateField('body', newVal);
  };

  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <div className="p-6 max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <Mail size={20} className="text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">Templates de Email</h1>
                <p className="text-sm text-muted-foreground">
                  Personalize os emails enviados pelo sistema via Resend
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleReset}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted text-sm font-medium transition-colors"
              >
                <RotateCcw size={14} />
                Restaurar
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {saving ? 'Salvando...' : 'Salvar Template'}
              </button>
            </div>
          </div>

          {/* Save status */}
          {saveStatus === 'saved' && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-success/10 border border-success/20 rounded-lg text-success text-sm font-medium mb-4">
              <CheckCircle2 size={15} />
              Template salvo com sucesso!
            </div>
          )}
          {saveStatus === 'error' && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-danger/10 border border-danger/20 rounded-lg text-danger text-sm font-medium mb-4">
              <AlertCircle size={15} />
              Erro ao salvar. Tente novamente.
            </div>
          )}

          {/* ── Weekly Summary Panel ── */}
          <WeeklySummaryPanel />

          <div className="grid grid-cols-12 gap-5">
            {/* Template List */}
            <div className="col-span-3">
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Templates
                  </p>
                </div>
                <div className="p-2">
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setSelectedId(t.id);
                        setSaveStatus('idle');
                        setTab('edit');
                      }}
                      className={`w-full text-left px-3 py-3 rounded-lg transition-colors mb-1 ${
                        selectedId === t.id
                          ? 'bg-primary/10 border border-primary/20'
                          : 'hover:bg-muted border border-transparent'
                      }`}
                    >
                      <p
                        className={`text-sm font-semibold ${selectedId === t.id ? 'text-primary' : 'text-foreground'}`}
                      >
                        {t.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {t.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Test Email */}
              <div className="bg-card border border-border rounded-xl p-4 mt-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                  Enviar Teste
                </p>
                <input
                  aria-label="E-mail para o teste"
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="email@exemplo.com"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 mb-2"
                />
                <button
                  onClick={handleSendTest}
                  disabled={!testEmail || sendingTest}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent/90 transition-colors disabled:opacity-50"
                >
                  {sendingTest ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Send size={13} />
                  )}
                  {sendingTest ? 'Enviando...' : 'Enviar Teste'}
                </button>
                {testStatus === 'sent' && (
                  <p className="text-xs text-success mt-2 flex items-center gap-1">
                    <CheckCircle2 size={12} /> Email de teste enviado!
                  </p>
                )}
              </div>
            </div>

            {/* Editor */}
            <div className="col-span-9">
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                {/* Tabs */}
                <div className="flex items-center justify-between px-4 border-b border-border">
                  <div className="flex">
                    {(['edit', 'preview'] as TabMode[]).map((t) => (
                      <button
                        aria-pressed={tab === t}
                        key={t}
                        onClick={() => setTab(t)}
                        className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                          tab === t
                            ? 'border-primary text-primary'
                            : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {t === 'edit' ? <Edit3 size={14} /> : <Eye size={14} />}
                        {t === 'edit' ? 'Editor' : 'Pré-visualização'}
                      </button>
                    ))}
                  </div>
                  <button
                    aria-expanded={showVariables}
                    onClick={() => setShowVariables((v) => !v)}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors py-3"
                  >
                    Variáveis disponíveis
                    <ChevronDown
                      size={13}
                      className={`transition-transform ${showVariables ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                {/* Variables panel */}
                {showVariables && (
                  <div className="px-4 py-3 bg-muted/50 border-b border-border flex flex-wrap gap-2">
                    {selected.variables.map((v) => (
                      <button
                        key={v}
                        onClick={() => insertVariable(v)}
                        className="px-2.5 py-1 bg-primary/10 text-primary text-xs font-mono rounded-md hover:bg-primary/20 transition-colors"
                        title={`Inserir {{${v}}}`}
                      >
                        {`{{${v}}}`}
                      </button>
                    ))}
                    <span className="text-xs text-muted-foreground self-center ml-1">
                      Clique para inserir no cursor
                    </span>
                  </div>
                )}

                <div className="p-5">
                  {tab === 'edit' ? (
                    <div className="space-y-4">
                      {/* Subject */}
                      <div>
                        <label
                          htmlFor="email-templates-assunto"
                          className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5"
                        >
                          Assunto
                        </label>
                        <input
                          id="email-templates-assunto"
                          type="text"
                          value={selected.subject}
                          onChange={(e) => updateField('subject', e.target.value)}
                          className="w-full px-3 py-2.5 text-sm border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      {/* Body */}
                      <div>
                        <label
                          htmlFor="template-body"
                          className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5"
                        >
                          Corpo HTML
                        </label>
                        <textarea
                          id="template-body"
                          value={selected.body}
                          onChange={(e) => updateField('body', e.target.value)}
                          rows={22}
                          className="w-full px-3 py-2.5 text-xs font-mono border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none leading-relaxed"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="mb-3 px-3 py-2 bg-muted rounded-lg">
                        <span className="text-xs text-muted-foreground font-medium">Assunto: </span>
                        <span className="text-xs text-foreground">{selected.subject}</span>
                      </div>
                      <div
                        className="border border-border rounded-xl overflow-hidden bg-white"
                        style={{ minHeight: 400 }}
                        dangerouslySetInnerHTML={{ __html: selected.body }}
                      />
                      <p className="text-xs text-muted-foreground mt-2">
                        * As variáveis{' '}
                        <code className="bg-muted px-1 rounded">{'{{variavel}}'}</code> serão
                        substituídas pelos valores reais no envio.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
