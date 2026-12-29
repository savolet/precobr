'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Map as MapIcon } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatBRL } from '@/lib/formatBRL';
import {
  GRANULARITIES,
  periodLabel,
  pivot,
  quality,
  type Dimension,
  type Granularity,
  type MapRow,
} from '@/lib/spending/spendingMap';

type View = Dimension | 'qualidade';
const VIEWS: { id: View; label: string }[] = [
  { id: 'categoria', label: 'Por categoria' },
  { id: 'estabelecimento', label: 'Por estabelecimento' },
  { id: 'local', label: 'Por cidade/UF' },
  { id: 'qualidade', label: 'Qualidade do dado' },
];
const FONTE_LABEL = {
  nota: 'Nota fiscal (NF-e)',
  extrato: 'Extrato bancário (Pix)',
  manual: 'Lançamento manual',
} as const;
const pct = (a: number, b: number) =>
  b > 0 ? `${((100 * a) / b).toFixed(1).replace('.', ',')}%` : '0%';

export default function MapaApurado({ year, refreshKey }: { year: number; refreshKey: number }) {
  const [rows, setRows] = useState<MapRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState<Granularity>('mensal');
  const [view, setView] = useState<View>('categoria');
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data, error: err } = await createClient().rpc('my_spending_map', { p_year: year });
      if (err) throw new Error(err.message);
      setRows(
        ((data ?? []) as (Omit<MapRow, 'valor'> & { valor: number | string })[]).map((r) => ({
          ...r,
          valor: Number(r.valor),
        }))
      );
    } catch (e) {
      setRows(null);
      setError(e instanceof Error ? e.message : 'Falha ao carregar o mapa');
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const dim: Dimension = view === 'qualidade' ? 'categoria' : view;
  const pv = useMemo(() => (rows ? pivot(rows, g, dim) : null), [rows, g, dim]);
  const q = useMemo(() => (rows ? quality(rows) : null), [rows]);
  const lines = pv ? (all ? pv.lines : pv.lines.slice(0, 25)) : [];
  const max = pv && pv.lines.length ? pv.lines[0].total : 0;

  return (
    <section className="card p-5 space-y-4" aria-labelledby="mapa-titulo">
      <div className="flex items-start gap-2">
        <MapIcon size={16} className="mt-0.5 text-primary" aria-hidden="true" />
        <div>
          <h2 id="mapa-titulo" className="section-header">
            Mapa apurado dos gastos
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Soma as notas fiscais com os lançamentos de Pix e dinheiro (duplicatas que você recusou
            não entram), de todos os segmentos. Cada valor vem de uma fonte, e a aba “Qualidade do
            dado” mostra quanto é documentado e quanto ainda está sem categoria. Pix e dinheiro não
            têm cidade, então aparecem em “Sem local”.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-600"
        >
          {error}
        </div>
      )}
      {rows && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">Sem gastos em {year} para mostrar.</p>
      )}

      {rows && rows.length > 0 && q && pv && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-border p-3">
              <p className="metric-label">Total no ano</p>
              <p className="text-lg font-semibold tabular-nums">{formatBRL(q.total)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="metric-label">Com nota fiscal</p>
              <p className="text-lg font-semibold tabular-nums">{pct(q.porFonte.nota, q.total)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="metric-label">Pix e dinheiro</p>
              <p className="text-lg font-semibold tabular-nums">
                {pct(q.porFonte.extrato + q.porFonte.manual, q.total)}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="metric-label">Sem categoria</p>
              <p className="text-lg font-semibold tabular-nums">{pct(q.semCategoria, q.total)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <div role="group" aria-label="Período" className="flex gap-1">
              {GRANULARITIES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={g === x.id}
                  onClick={() => setG(x.id)}
                  className={g === x.id ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Visão" className="flex flex-wrap gap-1">
              {VIEWS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={view === x.id}
                  onClick={() => {
                    setView(x.id);
                    setAll(false);
                  }}
                  className={view === x.id ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>

          {view === 'qualidade' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3">Fonte</th>
                    <th className="py-2 pr-3 text-right">Gasto</th>
                    <th className="py-2 pr-3 text-right">% do total</th>
                    <th className="py-2 text-right">Sem categoria</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(['nota', 'extrato', 'manual'] as const).map((f) => (
                    <tr key={f}>
                      <td className="py-2 pr-3">{FONTE_LABEL[f]}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {formatBRL(q.porFonte[f])}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {pct(q.porFonte[f], q.total)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatBRL(q.semCategoriaPorFonte[f])} (
                        {pct(q.semCategoriaPorFonte[f], q.porFonte[f])})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted-foreground mt-2">
                Nota fiscal tem emitente, data e itens: é o dado mais firme. Extrato mostra o que o
                banco debitou, mas a categoria é sua escolha. Lançamento manual é o que você
                declarou.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3">
                      {VIEWS.find((v) => v.id === view)?.label.replace('Por ', '')}
                    </th>
                    {pv.periods.map((p) => (
                      <th key={p} className="py-2 pr-3 text-right whitespace-nowrap">
                        {periodLabel(p)}
                      </th>
                    ))}
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {lines.map((l) => (
                    <tr key={l.key}>
                      <td className="py-1.5 pr-3">
                        <div>{l.key}</div>
                        <div
                          className="h-1 mt-1 rounded bg-primary/60"
                          style={{ width: `${max > 0 ? Math.max(2, (100 * l.total) / max) : 0}%` }}
                          aria-hidden="true"
                        />
                      </td>
                      {pv.periods.map((p) => (
                        <td key={p} className="py-1.5 pr-3 text-right tabular-nums">
                          {l.byPeriod[p] ? formatBRL(l.byPeriod[p]) : '–'}
                        </td>
                      ))}
                      <td className="py-1.5 text-right tabular-nums font-medium">
                        {formatBRL(l.total)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3">Total</td>
                    {pv.periods.map((p) => (
                      <td key={p} className="py-2 pr-3 text-right tabular-nums">
                        {formatBRL(pv.totalsByPeriod[p] ?? 0)}
                      </td>
                    ))}
                    <td className="py-2 text-right tabular-nums">{formatBRL(pv.grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
              {pv.lines.length > 25 && (
                <button
                  type="button"
                  className="text-xs text-primary underline mt-2"
                  onClick={() => setAll(!all)}
                >
                  {all ? 'Mostrar só as 25 maiores' : `Mostrar todas (${pv.lines.length})`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
