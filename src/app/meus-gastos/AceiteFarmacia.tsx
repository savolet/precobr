'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

/**
 * Aceite do dono das notas para detalhar farmácia por produto (medicamentos etc.).
 * Sem aceite (padrão), todo gasto de farmácia aparece como "Gasto com farmácia", sem identificar o produto: nome de remédio é dado de saúde (LGPD).
 */
export default function AceiteFarmacia({ onChanged }: { onChanged: () => void }) {
  const [detalhar, setDetalhar] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data, error: err } = await createClient()
        .from('user_pharmacy_consent')
        .select('detalhar')
        .maybeSingle();
      if (err) throw new Error(err.message);
      setDetalhar(Boolean((data as { detalhar: boolean } | null)?.detalhar));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao ler o aceite');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error('Faça login para alterar o aceite.');
      const { error: err } = await supabase
        .from('user_pharmacy_consent')
        .upsert({ user_id: u.user.id, detalhar: value, updated_at: new Date().toISOString() });
      if (err) throw new Error(err.message);
      setDetalhar(value);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao gravar o aceite');
    }
    setBusy(false);
  };

  if (detalhar === null && !error) return null;
  return (
    <section className="card p-4 space-y-2" aria-labelledby="aceite-farmacia">
      <div className="flex items-start gap-2">
        <ShieldCheck size={16} className="mt-0.5 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <h2 id="aceite-farmacia" className="section-header">
            Farmácia: detalhar por produto?
          </h2>
          <p className="text-xs text-muted-foreground">
            O nome de um remédio pode revelar uma condição de saúde (dado sensível pela LGPD).{' '}
            {detalhar
              ? 'Você autorizou: os itens de farmácia aparecem por categoria (Medicamentos, Higiene pessoal, etc.), só para você.'
              : 'Sem a sua autorização, todo gasto de farmácia aparece como "Gasto com farmácia", sem identificar produto.'}{' '}
            Você pode mudar isso quando quiser.
          </p>
          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}
          <button
            type="button"
            className={detalhar ? 'btn-secondary text-sm' : 'btn-primary text-sm'}
            disabled={busy || detalhar === null}
            onClick={() => void set(!detalhar)}
          >
            {detalhar
              ? 'Parar de detalhar (voltar a "Gasto com farmácia")'
              : 'Autorizo detalhar por produto'}
          </button>
        </div>
      </div>
    </section>
  );
}
