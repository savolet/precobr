'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const DONE: Record<string, string> = {
  weekly:
    'Pronto: você não receberá mais o Resumo Semanal. Para voltar a receber, ative-o em Relatório Mensal, quando quiser.',
  monthly:
    'Pronto: você não receberá mais o Relatório Mensal. Para voltar a receber, ative-o em Relatório Mensal, quando quiser.',
  alert:
    'Pronto: você não receberá mais alertas de preço por e-mail. Eles continuam aparecendo dentro do sistema.',
  export:
    'Pronto: este relatório agendado foi pausado e não será mais enviado. Você pode reativá-lo em Exportação Agendada.',
};

function Content() {
  const t = useSearchParams().get('t') ?? '';
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'invalid' | 'error'>('idle');
  const [kind, setKind] = useState('');

  const cancel = async () => {
    setState('busy');
    try {
      const res = await fetch(`/api/email/unsubscribe?t=${encodeURIComponent(t)}`, {
        method: 'POST',
      });
      const j = (await res.json()) as { ok: boolean; kind: string };
      if (j.ok) {
        setKind(j.kind);
        setState('done');
      } else setState(res.status === 500 ? 'error' : 'invalid');
    } catch {
      setState('error');
    }
  };

  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-xl font-semibold">Cancelar recebimento de e-mail</h1>
      {!t && (
        <p className="text-sm">Link inválido. Use o link de cancelamento que veio no e-mail.</p>
      )}
      {t && (state === 'idle' || state === 'busy') && (
        <>
          <p className="text-sm text-muted-foreground">
            Confirme para parar de receber este relatório por e-mail. Não é preciso entrar na conta.
          </p>
          <button
            type="button"
            className="btn-primary text-sm"
            disabled={state === 'busy'}
            onClick={() => void cancel()}
          >
            {state === 'busy' ? 'Cancelando…' : 'Cancelar o recebimento'}
          </button>
        </>
      )}
      {state === 'done' && (
        <p role="status" className="text-sm text-green-700">
          {DONE[kind] ?? 'Pronto: cancelado.'}
        </p>
      )}
      {state === 'invalid' && (
        <p role="alert" className="text-sm text-red-600">
          Link inválido ou já usado. Se ainda receber e-mails, entre na conta e desative em
          Relatório Mensal.
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="text-sm text-red-600">
          Não consegui cancelar agora. Tente de novo em instantes.
        </p>
      )}
    </main>
  );
}

export default function CancelarEmailPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
