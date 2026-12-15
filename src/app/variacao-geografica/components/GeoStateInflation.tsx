'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

interface StateRede {
  nome: string;
  pares: number;
  pct: number | null;
  entra: boolean;
}
interface StateRow {
  uf: string;
  redes: StateRede[];
  redes_validas: number;
  pares: number;
  pct: number | null;
  ultima_leitura: string | null;
}
interface SemEstado {
  nome: string;
  alcance: string | null;
  estados: string[] | null;
  pares: number;
}
interface Payload {
  janela_dias: number;
  ate: string;
  estados: StateRow[];
  redes_sem_estado: SemEstado[];
}

const ALL_UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
];

function fmtPct(v: number | null): string {
  if (v === null) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`;
}

export default function GeoStateInflation({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = createClient();
      const { data: res, error: err } = await supabase.rpc('get_inflation_by_state', { p_days: 7 });
      if (cancelled) return;
      setError(!!err);
      setData(err ? null : (res as Payload));
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (error) {
    return (
      <div className="card p-5 text-sm text-muted-foreground">
        Não foi possível carregar a variação por estado agora.
      </div>
    );
  }
  if (!data) return <div className="card p-5 h-32 animate-pulse" aria-busy="true" />;

  const withData = new Set(data.estados.map((e) => e.uf));
  const semCobertura = ALL_UFS.filter((u) => !withData.has(u));

  return (
    <div className="card p-5 space-y-4">
      <div>
        <h2 className="section-header">Variação de preços por estado (7 dias)</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Só aparece estado com preços coletados de rede própria da região. Sem interpolação e sem
          média nacional emprestada.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {data.estados.map((e) => (
          <div key={e.uf} className="rounded-lg border border-border p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold">{e.uf}</span>
              <span className="text-lg font-bold tabular-nums">{fmtPct(e.pct)}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {e.redes_validas === 0
                ? 'Poucos pares para publicar'
                : `${e.redes_validas} ${e.redes_validas === 1 ? 'rede' : 'redes'} · ${e.pares} preços comparados`}
            </p>
            <p
              className="text-xs text-muted-foreground truncate"
              title={e.redes.map((r) => r.nome).join(', ')}
            >
              {e.redes.map((r) => r.nome).join(', ')}
            </p>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        <strong>Sem cobertura própria ({semCobertura.length} estados):</strong>{' '}
        {semCobertura.join(', ')}.
      </p>
      {data.redes_sem_estado.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Redes que entram no índice nacional mas não são atribuídas a um estado (a região do preço
          não é conhecida): {data.redes_sem_estado.map((r) => r.nome).join(', ')}.
        </p>
      )}
    </div>
  );
}
