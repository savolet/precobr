'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, LineChart as LineChartIcon, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRole } from '@/hooks/useRole';
import {
  accumulatedPct,
  CONFIDENCE_LABEL,
  GRANULARITY_LABEL,
  isPeriodOpen,
  repeatSalesFromRows,
  toPoints,
  type Granularity,
  type IndexPoint,
  type IndexRow,
  type PairRow,
  type Source,
} from '@/lib/inflation/indexView';

interface ChainOption {
  id: string;
  name: string;
}

const GRANULARITIES = Object.keys(GRANULARITY_LABEL) as Granularity[];

const fmtIdx = (v: number | null) => (v === null ? '—' : v.toFixed(2).replace('.', ','));
const fmtPct = (v: number | null) =>
  v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`;
const fmtDate = (iso: string, g: Granularity) => {
  const [y, m, d] = iso.split('-');
  if (g === 'year') return y;
  if (g === 'month' || g === 'quarter' || g === 'semester') return `${m}/${y}`;
  return `${d}/${m}/${y.slice(2)}`;
};

const CONF_STYLE: Record<string, string> = {
  base: 'bg-muted text-muted-foreground',
  alta: 'bg-green-500/15 text-green-600',
  media: 'bg-amber-500/15 text-amber-600',
  insuficiente: 'bg-red-500/10 text-red-500',
};

export default function InflacaoPorRedePage() {
  const { hasRole } = useRole();
  const isAdmin = hasRole('admin');

  const [chainsColeta, setChainsColeta] = useState<ChainOption[]>([]);
  const [chainsNfe, setChainsNfe] = useState<ChainOption[]>([]);
  const [chain, setChain] = useState('');
  const [source, setSource] = useState<Source>('coleta');
  const [granularity, setGranularity] = useState<Granularity>('week');
  const [points, setPoints] = useState<IndexPoint[]>([]);
  const [repeat, setRepeat] = useState<
    { bucket: string; index: number | null; se: number | null }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Só a resposta da consulta MAIS RECENTE vale: trocar fonte/rede/janela dispara consultas em sequência e uma antiga pode chegar por último.
  const requestId = useRef(0);

  // Coleta: redes ativas no cadastro. Notas (admin): redes do mapa CNPJ→rede, inclusive as desativadas na varredura
  // (Tauste, Coop), porque o preço vem da nota e não do site.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const supabase = createClient();
        const [c, m] = await Promise.all([
          supabase.from('supermarket_chains').select('id, name').eq('enabled', true).order('name'),
          supabase.from('nfe_rede_map').select('cnpj_root, rede_nome, chain_id').order('rede_nome'),
        ]);
        if (c.error) throw new Error(c.error.message);
        if (!alive) return;
        setChainsColeta((c.data ?? []) as ChainOption[]);
        setChainsNfe(
          (
            (m.data ?? []) as { cnpj_root: string; rede_nome: string; chain_id: string | null }[]
          ).map((r) => ({
            id: r.chain_id ?? `nfe:${r.cnpj_root}`,
            name: r.rede_nome,
          }))
        );
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Falha ao carregar as redes');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const chains = source === 'nfe' ? chainsNfe : chainsColeta;
  // Ao trocar a fonte (ou carregar a lista), garante uma rede válida para ela.
  useEffect(() => {
    if (chains.length === 0) return;
    if (!chains.some((c) => c.id === chain)) {
      setChain(
        source === 'nfe'
          ? (chains.find((x) => x.id === 'chain-tauste') ?? chains[0]).id
          : (chains.find((x) => x.id === 'chain-muffato') ?? chains[0]).id
      );
    }
  }, [chains, chain, source]);

  // Notas só para admin: se o papel mudar, volta para a coleta.
  useEffect(() => {
    if (!isAdmin && source === 'nfe') setSource('coleta');
  }, [isAdmin, source]);

  // Notas não têm série diária/semanal confiável; para coleta o servidor aceita todas.
  const allowed = useMemo(
    () =>
      source === 'nfe'
        ? GRANULARITIES.filter((g) => ['month', 'quarter', 'semester', 'year'].includes(g))
        : GRANULARITIES,
    [source]
  );
  useEffect(() => {
    if (!allowed.includes(granularity)) setGranularity(allowed[0]);
  }, [allowed, granularity]);

  const load = useCallback(async () => {
    // não consulta com uma rede que não pertence à fonte escolhida (a lista ainda está sendo ajustada)
    if (!chain || !(source === 'nfe' ? chainsNfe : chainsColeta).some((c) => c.id === chain))
      return;
    const myId = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const minComp = source === 'nfe' ? 3 : 10;
      const { data, error: e } = await supabase.rpc('price_index', {
        p_source: source,
        p_chain: chain,
        p_granularity: granularity,
        p_from: null,
        p_to: null,
        p_min_comparables: minComp,
      });
      if (e) throw new Error(e.message);
      if (myId !== requestId.current) return;
      setPoints(toPoints((data ?? []) as IndexRow[], granularity === 'day' ? 7 : 0));

      // Vendas repetidas: só admin e só para notas (função de pares é restrita a admin no servidor).
      if (isAdmin && source === 'nfe') {
        const pairs = await supabase.rpc('price_series_pairs', {
          p_source: source,
          p_chain: chain,
          p_granularity: granularity,
          p_from: null,
          p_to: null,
        });
        if (pairs.error) throw new Error(pairs.error.message);
        if (myId !== requestId.current) return;
        const { periods, results } = repeatSalesFromRows((pairs.data ?? []) as PairRow[], {
          minPairs: 3,
        });
        setRepeat(
          periods.map((p, i) => ({ bucket: p, index: results[i].index, se: results[i].se }))
        );
      } else {
        setRepeat([]);
      }
    } catch (err) {
      if (myId !== requestId.current) return;
      setPoints([]);
      setRepeat([]);
      setError(err instanceof Error ? err.message : 'Falha ao calcular o índice');
    } finally {
      if (myId === requestId.current) setLoading(false);
    }
  }, [chain, source, granularity, isAdmin, chainsColeta, chainsNfe]);

  useEffect(() => {
    void load();
  }, [load]);

  const chartData = useMemo(() => {
    const rep = new Map(repeat.map((r) => [r.bucket, r.index]));
    const keys = Array.from(
      new Set([...points.map((p) => p.bucket), ...repeat.map((r) => r.bucket)])
    ).sort();
    const byBucket = new Map(points.map((p) => [p.bucket, p]));
    return keys.map((b) => ({
      label: fmtDate(b, granularity),
      indice: byBucket.get(b)?.index ?? null,
      media7: byBucket.get(b)?.ma ?? null,
      repetidas: rep.get(b) ?? null,
    }));
  }, [points, repeat, granularity]);

  const acc = accumulatedPct(points);
  const validPoints = points.filter((p) => p.index !== null).length;
  // período em andamento: usa só os dias já coletados (compara com o período anterior completo)
  const today = new Date().toISOString().slice(0, 10);
  const lastPoint = points[points.length - 1];
  const lastOpen = !!lastPoint && isPeriodOpen(lastPoint.bucket, granularity, today);
  const chainName = chains.find((c) => c.id === chain)?.name ?? '';

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-primary/10 text-primary">
                <LineChartIcon size={20} aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">Inflação por Rede</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Índice de preços do mesmo produto ao longo do tempo, por rede (base 100 no
                  primeiro período).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="btn-secondary inline-flex items-center gap-2 text-sm"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              Atualizar
            </button>
          </header>

          <div className="card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="inf-rede" className="metric-label mb-1 block">
                Rede
              </label>
              <select
                id="inf-rede"
                value={chain}
                onChange={(e) => setChain(e.target.value)}
                className="input-base"
              >
                {chains.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="inf-fonte" className="metric-label mb-1 block">
                Fonte dos preços
              </label>
              <select
                id="inf-fonte"
                value={source}
                onChange={(e) => setSource(e.target.value as Source)}
                className="input-base"
              >
                <option value="coleta">Coleta nos sites das redes</option>
                {isAdmin && <option value="nfe">Notas fiscais (admin)</option>}
              </select>
            </div>
            <div>
              <label htmlFor="inf-janela" className="metric-label mb-1 block">
                Janela
              </label>
              <select
                id="inf-janela"
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as Granularity)}
                className="input-base"
              >
                {allowed.map((g) => (
                  <option key={g} value={g}>
                    {GRANULARITY_LABEL[g]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <Info size={14} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            <p>
              É o índice da <strong>cesta de produtos que o PreçoBR observa nesta rede</strong>,
              comparando o mesmo produto entre períodos; <strong>não é a inflação do Brasil</strong>
              . Períodos com poucos produtos comparáveis aparecem como &quot;dados
              insuficientes&quot; em vez de um número. O primeiro período pode começar antes da
              primeira coleta e o último pode estar em andamento: nos dois casos o índice usa só os
              dias com preço.
              {source === 'coleta' &&
                ' Preços da coleta vêm do site da rede (região padrão do site), não necessariamente do preço da loja.'}
              {source === 'nfe' &&
                ' Preços de notas fiscais: poucas compras por mês; o estimador de vendas repetidas liga meses sem produtos em comum.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card p-4">
              <p className="metric-label">Variação acumulada</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">{fmtPct(acc)}</p>
              <p className="text-xs text-muted-foreground">
                {chainName}, janela {GRANULARITY_LABEL[granularity].toLowerCase()}
                {acc !== null && lastOpen ? ' (inclui o período em andamento)' : ''}
              </p>
            </div>
            <div className="card p-4">
              <p className="metric-label">Períodos com índice</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {validPoints}{' '}
                <span className="text-sm font-normal text-muted-foreground">
                  de {points.length}
                </span>
              </p>
            </div>
            <div className="card p-4">
              <p className="metric-label">Último índice</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {validPoints < 2
                  ? '—'
                  : fmtIdx([...points].reverse().find((p) => p.index !== null)?.index ?? null)}
              </p>
              {validPoints < 2 && (
                <p className="text-xs text-muted-foreground">
                  Dados insuficientes: só há o período-base (100).
                </p>
              )}
            </div>
          </div>

          <section className="card p-4" aria-labelledby="inf-grafico">
            <h2 id="inf-grafico" className="text-sm font-semibold text-foreground mb-3">
              Índice ao longo do tempo
            </h2>
            {loading ? (
              <p className="text-sm text-muted-foreground py-16 text-center">Calculando…</p>
            ) : validPoints < 2 && repeat.filter((r) => r.index !== null).length < 2 ? (
              <p className="text-sm text-muted-foreground py-16 text-center">
                Dados insuficientes para esta rede, fonte e janela. Tente uma janela maior ou outra
                rede.
              </p>
            ) : (
              <div
                className="h-72"
                role="img"
                aria-label={`Gráfico do índice de preços da rede ${chainName}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    accessibilityLayer
                    data={chartData}
                    margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e5e7eb)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} width={48} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="indice"
                      name="Índice (base 100)"
                      stroke="#2563eb"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                    {granularity === 'day' && (
                      <Line
                        type="monotone"
                        dataKey="media7"
                        name="Média móvel de 7 dias"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                    )}
                    {repeat.length > 0 && (
                      <Line
                        type="monotone"
                        dataKey="repetidas"
                        name="Vendas repetidas (admin)"
                        stroke="#16a34a"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        connectNulls={false}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="card p-4" aria-labelledby="inf-tabela">
            <h2 id="inf-tabela" className="text-sm font-semibold text-foreground mb-3">
              Detalhe por período
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Índice, variação e confiança por período</caption>
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Período
                    </th>
                    <th scope="col" className="py-2 px-3 font-medium text-right">
                      Índice
                    </th>
                    <th scope="col" className="py-2 px-3 font-medium text-right">
                      Variação do período
                    </th>
                    {granularity === 'day' && (
                      <th scope="col" className="py-2 px-3 font-medium text-right">
                        Média 7 dias
                      </th>
                    )}
                    <th scope="col" className="py-2 px-3 font-medium text-right">
                      Produtos comparáveis
                    </th>
                    <th scope="col" className="py-2 pl-3 font-medium">
                      Confiança
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p) => (
                    <tr key={p.bucket} className="border-b border-border/60">
                      <th scope="row" className="py-2 pr-4 text-left font-medium text-foreground">
                        {fmtDate(p.bucket, granularity)}
                        {isPeriodOpen(p.bucket, granularity, today) && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            (em andamento)
                          </span>
                        )}
                      </th>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtIdx(p.index)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtPct(p.stepPct)}</td>
                      {granularity === 'day' && (
                        <td className="py-2 px-3 text-right tabular-nums">{fmtIdx(p.ma)}</td>
                      )}
                      <td className="py-2 px-3 text-right tabular-nums">{p.nComparables ?? '—'}</td>
                      <td className="py-2 pl-3">
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-full ${CONF_STYLE[p.confidence] ?? ''}`}
                        >
                          {CONFIDENCE_LABEL[p.confidence] ?? p.confidence}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {points.length === 0 && !loading && (
                    <tr>
                      <td
                        colSpan={granularity === 'day' ? 6 : 5}
                        className="py-8 text-center text-sm text-muted-foreground"
                      >
                        Sem observações para esta combinação.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </AppLayout>
  );
}
