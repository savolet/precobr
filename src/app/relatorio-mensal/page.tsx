'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import { createClient } from '@/lib/supabase/client';
import {
  Mail,
  Bell,
  BellOff,
  CheckCircle,
  AlertCircle,
  Send,
  Calendar,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  RefreshCw,
  Info,
} from 'lucide-react';

interface Subscription {
  id?: string;
  subscribed: boolean;
  include_price_variations: boolean;
  include_top_movers: boolean;
  include_cheapest_chains: boolean;
  last_sent_at: string | null;
}

interface ReportLog {
  id: string;
  report_month: string;
  recipients_count: number;
  success_count: number;
  failure_count: number;
  triggered_by: string;
  started_at: string;
  completed_at: string | null;
}

const defaultSub: Subscription = {
  subscribed: true,
  include_price_variations: true,
  include_top_movers: true,
  include_cheapest_chains: true,
  last_sent_at: null,
};

export default function RelatorioMensalPage() {
  const supabase = createClient();
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [userId, setUserId] = useState('');
  const [subscription, setSubscription] = useState<Subscription>(defaultSub);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [previewEmail, setPreviewEmail] = useState('');
  const [sendingPreview, setSendingPreview] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [logs, setLogs] = useState<ReportLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      setUserId(user.id);
      setUserEmail(user.email ?? '');
      setPreviewEmail(user.email ?? '');

      const { data: profile } = await supabase
        .from('user_profiles')
        .select('full_name')
        .eq('id', user.id)
        .single();
      setUserName(profile?.full_name ?? '');

      const { data: sub } = await supabase
        .from('monthly_email_subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (sub) {
        setSubscription({
          id: sub.id,
          subscribed: sub.subscribed,
          include_price_variations: sub.include_price_variations,
          include_top_movers: sub.include_top_movers,
          include_cheapest_chains: sub.include_cheapest_chains,
          last_sent_at: sub.last_sent_at,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const { data } = await supabase
        .from('monthly_report_logs')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(10);
      setLogs((data as ReportLog[]) ?? []);
    } finally {
      setLogsLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchData();
    fetchLogs();
  }, [fetchData, fetchLogs]);

  const handleSave = async () => {
    setSaving(true);
    setSaveStatus('idle');
    try {
      const payload = {
        user_id: userId,
        email: userEmail,
        full_name: userName || null,
        subscribed: subscription.subscribed,
        include_price_variations: subscription.include_price_variations,
        include_top_movers: subscription.include_top_movers,
        include_cheapest_chains: subscription.include_cheapest_chains,
        ...(subscription.subscribed ? {} : { unsubscribed_at: new Date().toISOString() }),
      };

      const { error } = await supabase
        .from('monthly_email_subscriptions')
        .upsert(payload, { onConflict: 'user_id' });

      if (error) throw error;
      setSaveStatus('success');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch {
      setSaveStatus('error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPreview = async () => {
    if (!previewEmail) return;
    setSendingPreview(true);
    setPreviewStatus('idle');
    try {
      const res = await fetch('/api/trigger-monthly-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preview_email: previewEmail }),
      });
      const data = await res.json();
      setPreviewStatus(data.success ? 'success' : 'error');
      setTimeout(() => setPreviewStatus('idle'), 4000);
    } catch {
      setPreviewStatus('error');
    } finally {
      setSendingPreview(false);
    }
  };

  const formatMonth = (m: string) => {
    try {
      return new Date(m + '-15').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    } catch {
      return m;
    }
  };

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return d;
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <RefreshCw size={24} className="animate-spin text-blue-500" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        {/* Header */}
        <div className="flex items-start gap-4">
          <div className="p-3 bg-blue-100 rounded-xl">
            <Mail size={28} className="text-blue-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Relatório Mensal por Email</h1>
            <p className="text-gray-500 mt-1 text-sm">
              Receba todo dia 1º um resumo com variações de preços, maiores altas/quedas e redes
              mais baratas do mês.
            </p>
          </div>
        </div>

        {/* Subscription toggle */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {subscription.subscribed ? (
                <Bell size={20} className="text-blue-600" />
              ) : (
                <BellOff size={20} className="text-gray-400" />
              )}
              <div>
                <p className="font-semibold text-gray-900">Inscrição no Relatório</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {subscription.subscribed
                    ? 'Você receberá o relatório todo dia 1º do mês'
                    : 'Você não está inscrito'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={subscription.subscribed}
              aria-label="Receber o relatório mensal"
              onClick={() => setSubscription((s) => ({ ...s, subscribed: !s.subscribed }))}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                subscription.subscribed ? 'bg-blue-600' : 'bg-gray-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  subscription.subscribed ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Content preferences */}
          <div className="px-6 py-5 space-y-4">
            <p className="text-sm font-medium text-gray-700">Conteúdo do relatório</p>

            {[
              {
                key: 'include_top_movers',
                label: 'Maiores altas e quedas',
                desc: 'Top 5 produtos com maior variação no mês',
                icon: <TrendingUp size={16} className="text-red-500" />,
              },
              {
                key: 'include_cheapest_chains',
                label: 'Redes mais baratas',
                desc: 'Ranking das redes com menor preço médio',
                icon: <ShoppingCart size={16} className="text-blue-500" />,
              },
              {
                key: 'include_price_variations',
                label: 'Variações de preço',
                desc: 'Resumo geral das variações mensais',
                icon: <TrendingDown size={16} className="text-green-500" />,
              },
            ].map(({ key, label, desc, icon }) => (
              <label
                key={key}
                className={`flex items-center gap-4 p-3 rounded-xl border cursor-pointer transition-colors ${
                  subscription[key as keyof Subscription] && subscription.subscribed
                    ? 'border-blue-200 bg-blue-50'
                    : 'border-gray-100 bg-gray-50'
                } ${!subscription.subscribed ? 'opacity-50 pointer-events-none' : ''}`}
              >
                <div className="p-1.5 bg-white rounded-lg shadow-sm">{icon}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{label}</p>
                  <p className="text-xs text-gray-500">{desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={!!subscription[key as keyof Subscription]}
                  onChange={(e) => setSubscription((s) => ({ ...s, [key]: e.target.checked }))}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            ))}
          </div>

          {/* Email info */}
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center gap-2">
            <Info size={14} className="text-gray-400 flex-shrink-0" />
            <p className="text-xs text-gray-500">
              O relatório será enviado para <strong>{userEmail}</strong>
              {subscription.last_sent_at && (
                <> · Último envio: {formatDate(subscription.last_sent_at)}</>
              )}
            </p>
          </div>

          {/* Save button */}
          <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
            {saveStatus === 'success' && (
              <div className="flex items-center gap-2 text-green-600 text-sm">
                <CheckCircle size={16} />
                <span>Preferências salvas!</span>
              </div>
            )}
            {saveStatus === 'error' && (
              <div className="flex items-center gap-2 text-red-600 text-sm">
                <AlertCircle size={16} />
                <span>Erro ao salvar. Tente novamente.</span>
              </div>
            )}
            {saveStatus === 'idle' && <div />}
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors"
            >
              {saving ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : (
                <CheckCircle size={15} />
              )}
              {saving ? 'Salvando...' : 'Salvar Preferências'}
            </button>
          </div>
        </div>

        {/* Preview section */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <Send size={18} className="text-gray-600" />
              <h2 className="font-semibold text-gray-900">Enviar Preview</h2>
            </div>
            <p className="text-sm text-gray-500">
              Receba uma prévia do relatório agora mesmo para ver como ficará.
            </p>
          </div>
          <div className="px-6 py-5">
            <div className="flex gap-3">
              <input
                aria-label="E-mail para o preview"
                type="email"
                value={previewEmail}
                onChange={(e) => setPreviewEmail(e.target.value)}
                placeholder="email@exemplo.com"
                className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <button
                onClick={handleSendPreview}
                disabled={sendingPreview || !previewEmail}
                className="flex items-center gap-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors whitespace-nowrap"
              >
                {sendingPreview ? (
                  <RefreshCw size={15} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                {sendingPreview ? 'Enviando...' : 'Enviar Preview'}
              </button>
            </div>
            {previewStatus === 'success' && (
              <div className="mt-3 flex items-center gap-2 text-green-600 text-sm">
                <CheckCircle size={15} />
                <span>Preview enviado! Verifique sua caixa de entrada.</span>
              </div>
            )}
            {previewStatus === 'error' && (
              <div className="mt-3 flex items-center gap-2 text-red-600 text-sm">
                <AlertCircle size={15} />
                <span>Erro ao enviar preview. Verifique a chave RESEND_API_KEY.</span>
              </div>
            )}
          </div>
        </div>

        {/* Schedule info */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl px-6 py-5 flex items-start gap-4">
          <Calendar size={20} className="text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-blue-900 text-sm">Agendamento Automático</p>
            <p className="text-blue-700 text-sm mt-1">
              O relatório é enviado automaticamente todo{' '}
              <strong>dia 1º de cada mês às 08:00 UTC</strong> (05:00 horário de Brasília) via cron
              job no Supabase.
            </p>
          </div>
        </div>

        {/* Send logs */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Histórico de Envios</h2>
            <button
              onClick={fetchLogs}
              disabled={logsLoading}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <RefreshCw size={16} className={logsLoading ? 'animate-spin' : ''} />
            </button>
          </div>
          {logs.length === 0 ? (
            <div className="px-6 py-10 text-center text-gray-400 text-sm">
              Nenhum envio registrado ainda.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {logs.map((log) => (
                <div key={log.id} className="px-6 py-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900 capitalize">
                      {formatMonth(log.report_month)}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {formatDate(log.started_at)} ·{' '}
                      {log.triggered_by === 'manual' ? 'Manual' : 'Automático'}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-right">
                    <div>
                      <p className="text-xs text-gray-500">Destinatários</p>
                      <p className="text-sm font-semibold text-gray-900">{log.recipients_count}</p>
                    </div>
                    <div>
                      <p className="text-xs text-green-600">Sucesso</p>
                      <p className="text-sm font-semibold text-green-700">{log.success_count}</p>
                    </div>
                    {log.failure_count > 0 && (
                      <div>
                        <p className="text-xs text-red-500">Falhas</p>
                        <p className="text-sm font-semibold text-red-600">{log.failure_count}</p>
                      </div>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        log.completed_at
                          ? 'bg-green-100 text-green-700'
                          : 'bg-yellow-100 text-yellow-700'
                      }`}
                    >
                      {log.completed_at ? 'Concluído' : 'Em andamento'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
