'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Kind = 'weekly' | 'monthly';
const FUNCTION: Record<Kind, string> = {
  weekly: 'send-weekly-summary',
  monthly: 'send-monthly-report',
};
const REASON: Record<string, string> = {
  insufficient_data: 'Ainda não há dados suficientes para este relatório; nada foi enviado.',
  not_entitled: 'Seu perfil de acesso não inclui este relatório.',
  too_soon: 'Aguarde 10 minutos entre um envio e outro.',
};

/**
 * Relatórios só chegam por e-mail se VOCÊ pedir: ligar o resumo semanal (desligado por padrão) ou clicar em "Enviar agora".
 * Todo e-mail traz um link para cancelar sem precisar entrar na conta.
 */
export default function EnvioPorPedido() {
  const [weekly, setWeekly] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = await createClient()
      .from('weekly_email_subscriptions')
      .select('subscribed')
      .maybeSingle();
    setWeekly(Boolean((data as { subscribed: boolean } | null)?.subscribed));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleWeekly = async (value: boolean) => {
    setBusy('toggle');
    setMsg(null);
    try {
      const supabase = createClient();
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error('Faça login.');
      const now = new Date().toISOString();
      const { error } = await supabase
        .from('weekly_email_subscriptions')
        .upsert(
          value
            ? { user_id: u.user.id, subscribed: true, subscribed_at: now }
            : { user_id: u.user.id, subscribed: false, unsubscribed_at: now }
        );
      if (error) throw new Error(error.message);
      setWeekly(value);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Falha ao salvar' });
    }
    setBusy(null);
  };

  const sendNow = async (kind: Kind) => {
    setBusy(kind);
    setMsg(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Faça login.');
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${FUNCTION[kind]}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
          },
          body: JSON.stringify({ sendNow: true }),
        }
      );
      const j = (await res.json().catch(() => ({}))) as {
        sent?: number;
        reason?: string;
        message?: string;
        error?: string;
      };
      if (res.ok && (j.sent ?? 0) > 0)
        setMsg({
          ok: true,
          text: 'Enviado para o seu e-mail. Confira a caixa de entrada e o spam.',
        });
      else
        setMsg({
          ok: false,
          text:
            (j.reason && REASON[j.reason]) ||
            j.message ||
            j.error ||
            'Não foi possível enviar agora.',
        });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Falha ao enviar' });
    }
    setBusy(null);
  };

  return (
    <section
      className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-4"
      aria-labelledby="pedido-titulo"
    >
      <div>
        <h2 id="pedido-titulo" className="text-base font-semibold text-gray-900">
          Receber por pedido
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Nenhum relatório é enviado sem você pedir, e todos têm um link no próprio e-mail para
          cancelar com um clique. Só enviamos quando há dados suficientes, e o que você pode receber
          depende do seu perfil de acesso.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm text-gray-800">
          <input
            type="checkbox"
            checked={weekly === true}
            disabled={weekly === null || busy === 'toggle'}
            onChange={(e) => void toggleWeekly(e.target.checked)}
            aria-label="Receber o resumo semanal toda segunda-feira"
          />
          Receber o <strong>resumo semanal</strong> toda segunda-feira (desligado por padrão)
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-secondary text-sm inline-flex items-center gap-2"
          disabled={busy !== null}
          onClick={() => void sendNow('weekly')}
        >
          <Send size={14} aria-hidden="true" />{' '}
          {busy === 'weekly' ? 'Enviando…' : 'Enviar o resumo semanal agora'}
        </button>
        <button
          type="button"
          className="btn-secondary text-sm inline-flex items-center gap-2"
          disabled={busy !== null}
          onClick={() => void sendNow('monthly')}
        >
          <Send size={14} aria-hidden="true" />{' '}
          {busy === 'monthly' ? 'Enviando…' : 'Enviar o relatório mensal agora'}
        </button>
      </div>

      {msg && (
        <p
          role={msg.ok ? 'status' : 'alert'}
          className={msg.ok ? 'text-sm text-green-700' : 'text-sm text-red-600'}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
