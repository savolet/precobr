'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { TrendingUp, RefreshCw, Check, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRole } from '@/hooks/useRole';

interface ComparisonRow {
  ibge_code: string;
  ibge_name: string;
  mapping_status: string;
  ibge_variation_pct: number | null;
  ibge_weight_pct: number | null;
  our_variation_pct: number | null;
  pairs: number;
  chains: number;
  items: number;
  avg_span_days: number | null;
  status: 'ok' | 'janela_parcial' | 'sem_dados_suficientes' | 'sem_dado_ibge';
}

interface MapRow {
  ibge_code: string;
  ibge_name: string;
  status: 'proposed' | 'confirmed' | 'rejected';
}

const STATUS_LABEL: Record<ComparisonRow['status'], { text: string; cls: string }> = {
  ok: { text: 'Mês completo', cls: 'bg-success/10 text-success' },
  janela_parcial: { text: 'Janela parcial', cls: 'bg-warning/10 text-warning' },
  sem_dados_suficientes: { text: 'Sem dados suficientes', cls: 'bg-muted text-muted-foreground' },
  sem_dado_ibge: { text: 'IBGE ainda não publicou', cls: 'bg-muted text-muted-foreground' },
};

const MONTHS_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

function monthLabel(iso: string): string {
  const [y, m] = iso.split('-');
  return `${MONTHS_PT[Number(m) - 1] ?? m}/${y}`;
}

function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `${n > 0 ? '+' : ''}${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export default function VariacaoIpcaSection() {
  const { hasRole } = useRole();
  const isAdmin = hasRole('admin');

  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState<string | null>(null);
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [maps, setMaps] = useState<MapRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState<string | null>(null);

  const load = useCallback(async (selected: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [monthsQ, mapsQ] = await Promise.all([
        supabase
          .from('ibge_ipca_monthly')
          .select('month')
          .eq('item_code', '0')
          .order('month', { ascending: false }),
        supabase.from('ibge_item_map').select('ibge_code, ibge_name, status').order('ibge_name'),
      ]);
      if (monthsQ.error) throw new Error(monthsQ.error.message);
      if (mapsQ.error) throw new Error(mapsQ.error.message);

      const available = ((monthsQ.data as { month: string }[] | null) ?? []).map((r) => r.month);
      setMonths(available);
      setMaps((mapsQ.data as MapRow[] | null) ?? []);

      const current = selected && available.includes(selected) ? selected : (available[0] ?? null);
      setMonth(current);
      if (!current) {
        setRows([]);
        return;
      }
      const cmp = await supabase.rpc('get_ibge_variation_comparison', { p_month: current });
      if (cmp.error) throw new Error(cmp.error.message);
      setRows((cmp.data as ComparisonRow[] | null) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar a comparação com o IPCA.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(null);
  }, [load]);

  async function setMapStatus(code: string, status: MapRow['status']) {
    setSavingCode(code);
    setError(null);
    const supabase = createClient();
    const { error: upErr } = await supabase
      .from('ibge_item_map')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('ibge_code', code);
    setSavingCode(null);
    if (upErr) {
      setError(`Não foi possível salvar o mapeamento: ${upErr.message}`);
      return;
    }
    await load(month);
  }

  const confirmedCount = maps.filter((m) => m.status === 'confirmed').length;

  return (
    <section
      className="rounded-xl border border-border bg-card p-5"
      aria-labelledby="variacao-ipca-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
            <TrendingUp size={18} className="text-primary" />
          </div>
          <div>
            <h2 id="variacao-ipca-title" className="text-base font-bold text-foreground">
              Variação mensal vs IPCA
            </h2>
            <p className="text-xs text-muted-foreground">
              Variação de preço do mesmo item, na mesma rede, comparada à variação do IPCA por
              subitem (IBGE, tabela 7060)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {months.length > 0 && (
            <select
              aria-label="Mês de referência"
              value={month ?? ''}
              onChange={(e) => load(e.target.value)}
              className="text-xs border border-border rounded-lg bg-background px-2 py-1.5"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => load(month)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger mb-3">
          {error}
        </p>
      )}

      {!loading && months.length === 0 && !error && (
        <p className="text-xs text-muted-foreground">
          Ainda não há dados do IPCA no banco. A sincronização roda entre os dias 11 e 20 de cada
          mês.
        </p>
      )}

      {months.length > 0 && confirmedCount === 0 && !loading && (
        <p className="text-xs text-muted-foreground mb-3">
          Nenhum item foi confirmado ainda.{' '}
          {isAdmin
            ? 'Confirme os mapeamentos abaixo para ver a comparação.'
            : 'Um administrador precisa confirmar os mapeamentos.'}
        </p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground border-b border-border">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Subitem IPCA
                </th>
                <th scope="col" className="py-2 pr-3 font-medium text-right">
                  Peso
                </th>
                <th scope="col" className="py-2 pr-3 font-medium text-right">
                  IPCA
                </th>
                <th scope="col" className="py-2 pr-3 font-medium text-right">
                  PreçoBR
                </th>
                <th scope="col" className="py-2 pr-3 font-medium text-right">
                  Pares / redes
                </th>
                <th scope="col" className="py-2 pr-3 font-medium text-right">
                  Janela
                </th>
                <th scope="col" className="py-2 font-medium">
                  Cobertura
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const badge = STATUS_LABEL[r.status];
                return (
                  <tr key={r.ibge_code} className="border-b border-border/60">
                    <td className="py-2 pr-3 text-foreground">{r.ibge_name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {r.ibge_weight_pct === null
                        ? '—'
                        : `${r.ibge_weight_pct.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}%`}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums font-medium text-foreground">
                      {fmtPct(r.ibge_variation_pct)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums font-medium text-foreground">
                      {fmtPct(r.our_variation_pct)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {r.pairs} / {r.chains}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {r.avg_span_days === null
                        ? '—'
                        : `${r.avg_span_days.toLocaleString('pt-BR')} d`}
                    </td>
                    <td className="py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${badge.cls}`}
                      >
                        {badge.text}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-[11px] text-muted-foreground">
        O IPCA mede um mês de referência completo com especificações próprias de produto; o PreçoBR
        usa só leituras do mesmo item (EAN) na mesma rede, com no mínimo 20 pares de 3 redes.
        &quot;Janela parcial&quot; significa que o intervalo observado é menor que 25 dias. O
        mapeamento é feito pelo nome do produto, não pela especificação do IBGE.
      </p>

      {isAdmin && maps.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-xs font-semibold text-foreground">
            Mapeamento de itens ({confirmedCount} de {maps.length} confirmados)
          </summary>
          <ul className="mt-2 space-y-1.5">
            {maps.map((m) => (
              <li key={m.ibge_code} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-foreground">
                  {m.ibge_name} <span className="text-muted-foreground">· {m.ibge_code}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-muted-foreground mr-1">
                    {m.status === 'confirmed'
                      ? 'confirmado'
                      : m.status === 'rejected'
                        ? 'rejeitado'
                        : 'proposto'}
                  </span>
                  <button
                    type="button"
                    disabled={savingCode === m.ibge_code || m.status === 'confirmed'}
                    onClick={() => setMapStatus(m.ibge_code, 'confirmed')}
                    aria-label={`Confirmar ${m.ibge_name}`}
                    className="p-1 rounded border border-border hover:bg-muted disabled:opacity-40"
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={savingCode === m.ibge_code || m.status === 'rejected'}
                    onClick={() => setMapStatus(m.ibge_code, 'rejected')}
                    aria-label={`Rejeitar ${m.ibge_name}`}
                    className="p-1 rounded border border-border hover:bg-muted disabled:opacity-40"
                  >
                    <X size={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
