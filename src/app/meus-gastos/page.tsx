'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, RefreshCw, ShoppingBasket } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatBRL } from '@/lib/formatBRL';
import {
  categoryInflation,
  pivotMonthly,
  type CategoryRow,
  type MonthlyRow,
} from '@/lib/inflation/spendingView';
import { parseSegmentParam, segmentLabel, sortSegments, type Segment } from '@/lib/segments';
import AceiteFarmacia from './AceiteFarmacia';
import ItensParaClassificar from './ItensParaClassificar';
import LancamentosPixDinheiro from './LancamentosPixDinheiro';
import MapaApurado from './MapaApurado';

interface SegmentRow {
  segmento: string;
  nome: string;
  ordem: number;
  n_notas: number;
}

interface PairRow {
  category: string;
  period_from: string;
  period_to: string;
  ln_ratio: number | string;
}

const PALETTE = [
  '#2563eb',
  '#16a34a',
  '#f59e0b',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesLabel = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1] ?? iso.slice(5, 7);
const fmtPct = (v: number | null) =>
  v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`;

function MeusGastosContent() {
  const thisYear = new Date().getFullYear();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const segParam = searchParams.get('segmento');
  const [year, setYear] = useState(thisYear);
  const [mapKey, setMapKey] = useState(0);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [segmentsLoaded, setSegmentsLoaded] = useState(false);
  const [monthly, setMonthly] = useState<MonthlyRow[]>([]);
  const [cats, setCats] = useState<CategoryRow[]>([]);
  const [pairs, setPairs] = useState<PairRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const segReq = useRef(0);
  const loadReq = useRef(0);

  const segmento = useMemo(
    () =>
      parseSegmentParam(
        segParam,
        segments.map((s) => s.id)
      ),
    [segParam, segments]
  );
  const noSegments = segmentsLoaded && segments.length === 0;

  const loadSegments = useCallback(async () => {
    const id = ++segReq.current;
    setSegmentsLoaded(false);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc('my_segments', { p_year: year });
      if (id !== segReq.current) return;
      if (err) throw new Error(err.message);
      const rows = (data ?? []) as SegmentRow[];
      setSegments(
        sortSegments(
          rows.map((r) => ({ id: r.segmento, nome: r.nome, ordem: r.ordem, sensivel: false }))
        )
      );
    } catch (e) {
      if (id !== segReq.current) return;
      setSegments([]);
      setError(e instanceof Error ? e.message : 'Falha ao carregar os segmentos');
    }
    if (id === segReq.current) setSegmentsLoaded(true);
  }, [year]);

  useEffect(() => {
    void loadSegments();
  }, [loadSegments]);

  const load = useCallback(async () => {
    const id = ++loadReq.current;
    if (!segmentsLoaded || noSegments) {
      setMonthly([]);
      setCats([]);
      setPairs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [a, b, c] = await Promise.all([
        supabase.rpc('my_spending_monthly', { p_year: year, p_segmento: segmento }),
        supabase.rpc('my_spending_by_category', { p_year: year, p_segmento: segmento }),
        supabase.rpc('my_price_pairs', { p_year: year, p_segmento: segmento }),
      ]);
      const err = a.error ?? b.error ?? c.error;
      if (id !== loadReq.current) return;
      if (err) throw new Error(err.message);
      setMonthly((a.data ?? []) as MonthlyRow[]);
      setCats((b.data ?? []) as CategoryRow[]);
      setPairs((c.data ?? []) as PairRow[]);
    } catch (e) {
      if (id !== loadReq.current) return;
      setMonthly([]);
      setCats([]);
      setPairs([]);
      setError(e instanceof Error ? e.message : 'Falha ao carregar os gastos');
    }
    if (id === loadReq.current) setLoading(false);
  }, [year, segmento, segmentsLoaded, noSegments]);

  useEffect(() => {
    void load();
  }, [load]);

  const pivot = useMemo(() => pivotMonthly(monthly), [monthly]);
  // mínimo de 10 comparações por categoria: com 3 ou 4 o número é ruído (visto em produção: Limpeza, Outros)
  const inflation = useMemo(() => categoryInflation(cats, pairs, 10), [cats, pairs]);
  const chartData = useMemo(
    () =>
      pivot.months.map((m) => ({
        mes: mesLabel(m),
        ...Object.fromEntries(pivot.redes.map((r) => [r, pivot.gasto[m][r] ?? 0])),
      })),
    [pivot]
  );
  const totalExtra = inflation.reduce((s, c) => s + (c.extraReais ?? 0), 0);
  const years = [thisYear, thisYear - 1, thisYear - 2];
  const empty = segmentsLoaded && !loading && monthly.length === 0;
  const label = segmentLabel(segmento, segments);
  const onSegmentChange = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('segmento', id);
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-primary/10 text-primary">
                <ShoppingBasket size={20} aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">
                  Meus Gastos
                  {segmentsLoaded ? ` — ${segments.length > 0 ? label : 'Supermercado'}` : ''}
                </h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Quanto você gastou em cada rede, com que frequência e em quais categorias, a
                  partir das notas que você importou.
                </p>
              </div>
            </div>
            <div className="flex items-end gap-2">
              {segmentsLoaded && (
                <div>
                  <label htmlFor="gastos-segmento" className="metric-label mb-1 block">
                    Segmento
                  </label>
                  <select
                    id="gastos-segmento"
                    aria-label="Segmento"
                    value={segments.length > 0 ? segmento : ''}
                    disabled={segments.length === 0}
                    onChange={(e) => onSegmentChange(e.target.value)}
                    className="input-base"
                  >
                    {segments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="gastos-ano" className="metric-label mb-1 block">
                  Ano
                </label>
                <select
                  id="gastos-ano"
                  value={year}
                  onChange={(e) => {
                    setSegmentsLoaded(false);
                    setYear(Number(e.target.value));
                  }}
                  className="input-base"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void loadSegments()}
                disabled={loading}
                className="btn-secondary inline-flex items-center gap-2 text-sm"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
                Atualizar
              </button>
            </div>
          </header>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <Info size={14} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            <p>
              <strong>Só você vê estes dados</strong>: são calculados apenas com as notas importadas
              na sua conta, e o CPF da nota nunca é gravado. O gasto do mês é o total pago em cada
              nota; o gasto por categoria soma os itens e pode ficar um pouco acima do pago quando a
              nota tem desconto no total. Notas lidas de PDF não trazem a classificação fiscal (NCM)
              e são classificadas pelo nome do produto.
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

          {segmentsLoaded && !noSegments && segmento === 'farmacia' && (
            <AceiteFarmacia
              onChanged={() => {
                void load();
                setMapKey((k) => k + 1);
              }}
            />
          )}

          {segmentsLoaded && !noSegments && (
            <ItensParaClassificar
              year={year}
              segmento={segmento}
              onChanged={() => {
                void load();
                setMapKey((k) => k + 1);
              }}
            />
          )}

          {segmentsLoaded && !noSegments && segmento === 'supermercado' && (
            <LancamentosPixDinheiro year={year} onChanged={() => setMapKey((k) => k + 1)} />
          )}

          {segmentsLoaded && !noSegments && <MapaApurado year={year} refreshKey={mapKey} />}

          {empty && !error && (
            <div className="card p-8 text-center text-sm text-muted-foreground">
              {noSegments ? 'Nenhuma nota neste ano. ' : `Nenhuma nota importada em ${year}. `}
              Importe suas notas em <strong>Importar NF-e</strong> para ver seus gastos.
            </div>
          )}

          {segmentsLoaded && !empty && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="card p-4">
                  <p className="metric-label">Gasto no ano</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums">
                    {formatBRL(pivot.totalYear)}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="metric-label">Compras (notas)</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums">
                    {pivot.comprasYear}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="metric-label">Média por compra</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums">
                    {pivot.comprasYear > 0 ? formatBRL(pivot.totalYear / pivot.comprasYear) : '—'}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="metric-label">Efeito estimado da inflação</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums">
                    {totalExtra > 0 ? formatBRL(totalExtra) : '—'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    só nas categorias com dados suficientes
                  </p>
                </div>
              </div>

              <section className="card p-4" aria-labelledby="gastos-mensal">
                <h2 id="gastos-mensal" className="text-sm font-semibold text-foreground mb-3">
                  Gasto mensal por rede
                </h2>
                <div
                  className="h-72"
                  role="img"
                  aria-label="Gráfico de barras do gasto mensal por rede"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      accessibilityLayer
                      data={chartData}
                      margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e5e7eb)" />
                      <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} width={56} />
                      <Tooltip formatter={(v: number) => formatBRL(v)} />
                      <Legend />
                      {pivot.redes.map((r, i) => (
                        <Bar key={r} dataKey={r} stackId="a" fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Gasto e número de compras por mês e rede</caption>
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pr-4 font-medium">
                          Mês
                        </th>
                        {pivot.redes.map((r) => (
                          <th key={r} scope="col" className="py-2 px-3 font-medium text-right">
                            {r}
                          </th>
                        ))}
                        <th scope="col" className="py-2 pl-3 font-medium text-right">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pivot.months.map((m) => (
                        <tr key={m} className="border-b border-border/60">
                          <th
                            scope="row"
                            className="py-2 pr-4 text-left font-medium text-foreground"
                          >
                            {mesLabel(m)}
                          </th>
                          {pivot.redes.map((r) => (
                            <td key={r} className="py-2 px-3 text-right tabular-nums">
                              {pivot.gasto[m][r] ? (
                                <>
                                  {formatBRL(pivot.gasto[m][r])}
                                  <span className="block text-[11px] text-muted-foreground">
                                    {pivot.compras[m][r]}{' '}
                                    {pivot.compras[m][r] === 1 ? 'compra' : 'compras'}
                                  </span>
                                </>
                              ) : (
                                <span className="text-muted-foreground" aria-label="sem compra">
                                  —
                                </span>
                              )}
                            </td>
                          ))}
                          <td className="py-2 pl-3 text-right tabular-nums font-semibold">
                            {formatBRL(pivot.totalByMonth[m])}
                            <span className="block text-[11px] font-normal text-muted-foreground">
                              {pivot.comprasByMonth[m]}{' '}
                              {pivot.comprasByMonth[m] === 1 ? 'compra' : 'compras'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card p-4" aria-labelledby="gastos-categoria">
                <h2 id="gastos-categoria" className="text-sm font-semibold text-foreground mb-3">
                  Gasto anual por categoria e inflação de cada uma
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">
                      Gasto, participação e inflação por categoria de produto
                    </caption>
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pr-4 font-medium">
                          Categoria
                        </th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">
                          Gasto no ano
                        </th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">
                          Participação
                        </th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">
                          Inflação no período
                        </th>
                        <th scope="col" className="py-2 pl-3 font-medium text-right">
                          Efeito em R$
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {inflation.map((c) => (
                        <tr key={c.category} className="border-b border-border/60">
                          <th
                            scope="row"
                            className="py-2 pr-4 text-left font-medium text-foreground"
                          >
                            {c.category}
                          </th>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {formatBRL(c.gasto)}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {c.share.toFixed(1).replace('.', ',')}%
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {c.pct === null ? (
                              <span className="text-xs text-muted-foreground">
                                dados insuficientes
                              </span>
                            ) : (
                              <>
                                {fmtPct(c.pct)}
                                <span className="block text-[11px] text-muted-foreground">
                                  {c.nPairs} comparações · confiança{' '}
                                  {c.confidence === 'alta' ? 'alta' : 'média'}
                                </span>
                              </>
                            )}
                          </td>
                          <td className="py-2 pl-3 text-right tabular-nums">
                            {c.extraReais === null ? '—' : formatBRL(c.extraReais)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  A inflação de cada categoria compara o <strong>mesmo produto</strong> em meses
                  diferentes nas suas notas (índice de vendas repetidas). Categoria com poucas
                  comparações aparece como &quot;dados insuficientes&quot;. O efeito em R$ é uma
                  estimativa de quanto a mais você pagou por causa da variação de preço dos mesmos
                  produtos, não uma medida oficial.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}

export default function MeusGastosPage() {
  return (
    <Suspense fallback={null}>
      <MeusGastosContent />
    </Suspense>
  );
}
