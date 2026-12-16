'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

interface ChainRow {
  chain_id: string;
  nome: string;
  pares: number;
  pct: number | null;
  entra_no_nacional: boolean;
  nacional_sem_a_rede: number | null;
  alcance: string | null;
  estados: string[] | null;
}

interface Comparison {
  janela_dias: number;
  ate: string;
  atual: { pct: number | null; pares: number | null; dias_medios: number | null };
  robusto: {
    pct: number | null;
    redes: number | null;
    pares: number | null;
    dias_medios: number | null;
  };
  redes: ChainRow[];
  aviso_concentracao: boolean;
}

const PERIODS = [7, 14, 30] as const;

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  const s = v.toFixed(2).replace('.', ',');
  return `${v > 0 ? '+' : ''}${s}%`;
}

export default function MetodologiaPage() {
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<Comparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      const { data: res, error: err } = await supabase.rpc('get_inflation_comparison', {
        p_days: days,
      });
      if (cancelled) return;
      if (err) {
        setError('Não foi possível carregar a comparação agora.');
        setData(null);
      } else {
        setData(res as Comparison);
      }
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [days]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <h1 className="text-xl font-bold">Metodologia do índice de preços</h1>
          <Link href="/tendencias-publicas" className="text-sm text-primary hover:underline">
            Tendências públicas
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">O que medimos</h2>
          <p className="text-sm text-muted-foreground">
            A variação de preços de supermercado a partir de preços reais coletados nos sites das
            redes. Cada número compara{' '}
            <strong>o mesmo produto, identificado pelo código de barras, na mesma rede</strong> em
            dois momentos. Produto que não aparece nos dois momentos não entra na conta.
          </p>
          <p className="text-sm text-muted-foreground">
            Isto <strong>não é o IPCA</strong>. O IPCA do IBGE usa preços coletados em lojas físicas
            e pesos de consumo das famílias. Aqui os pesos ainda são simples (cada rede conta igual)
            e a amostra é de preços de lojas online, por isso o índice é um retrato do que as redes
            cobram nos sites, e não o custo de vida.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Como o cálculo funciona</h2>
          <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1">
            <li>
              Para cada rede, cada produto com preço atual e preço-base (início do período) forma um
              par.
            </li>
            <li>Variações acima de 50% são descartadas como suspeitas de erro de coleta.</li>
            <li>
              Dentro de cada rede, tiramos 10% das maiores altas e 10% das maiores quedas (média
              aparada) e fazemos a média geométrica das variações.
            </li>
            <li>
              O índice nacional é a média das redes com pelo menos 100 pares, com peso igual por
              rede.
            </li>
          </ol>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Comparação dos dois métodos</h2>
          <div className="flex gap-2" role="group" aria-label="Período">
            {PERIODS.map((p) => (
              <button
                key={p}
                onClick={() => setDays(p)}
                className={`px-3 py-1 rounded-md text-sm border ${
                  days === p ? 'bg-primary text-primary-foreground' : 'bg-card border-border'
                }`}
              >
                {p} dias
              </button>
            ))}
          </div>

          {loading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}

          {data && !loading && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">
                    Método anterior (média simples dos pares)
                  </p>
                  <p className="text-2xl font-bold tabular-nums">{fmtPct(data.atual.pct)}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.atual.pares ?? 0} pares · intervalo médio {data.atual.dias_medios ?? '—'}{' '}
                    dias
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">
                    Método robusto (aparado, peso igual por rede) — o publicado
                  </p>
                  <p className="text-2xl font-bold tabular-nums">{fmtPct(data.robusto.pct)}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.robusto.pares ?? 0} pares em {data.robusto.redes ?? 0} redes · intervalo
                    médio {data.robusto.dias_medios ?? '—'} dias
                  </p>
                </div>
              </div>

              {data.aviso_concentracao && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <strong>Atenção:</strong> uma rede sozinha move o índice nacional em 0,3 ponto
                  percentual ou mais neste período. Veja a coluna “Nacional sem a rede” abaixo.
                  Promoções fortes numa rede entram no índice porque são preços reais pagos pelos
                  clientes, mas podem ser temporárias.
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="py-2 pr-3">Rede</th>
                      <th className="py-2 pr-3 text-right">Pares</th>
                      <th className="py-2 pr-3 text-right">Variação</th>
                      <th className="py-2 pr-3 text-right">Nacional sem a rede</th>
                      <th className="py-2">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.redes.map((r) => (
                      <tr key={r.chain_id} className="border-b border-border/50">
                        <td className="py-2 pr-3">{r.nome}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.pares}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{fmtPct(r.pct)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {fmtPct(r.nacional_sem_a_rede)}
                        </td>
                        <td className="py-2 text-xs text-muted-foreground">
                          {r.entra_no_nacional
                            ? 'Entra no nacional'
                            : 'Poucos pares: fora do nacional'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">
                Dados até {new Date(data.ate).toLocaleString('pt-BR')}. Rede com menos de 100 pares
                não entra no índice nacional (aparece na tabela) e número com menos de 10 pares não
                é publicado como índice.
              </p>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Quebra de série e limites</h2>
          <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
            <li>
              A partir de <strong>15/12/2026</strong> as telas passaram a usar o catálogo real
              (cerca de 1.800 itens com código de barras verdadeiro, no lugar de 530 cadastrados por
              nome). O histórico real do catálogo vai de 02/12/2026 em diante, então o intervalo
              anterior a essa data tem amostra diferente e não deve ser comparado diretamente.
            </li>
            <li>
              O histórico ainda é curto (semanas). Variações mensais e anuais têm cobertura parcial
              e são marcadas como tal.
            </li>
            <li>
              Redes com menos de 100 pares ficam fora do índice nacional; mostramos a cobertura de
              cada uma.
            </li>
            <li>Ainda não há pesos de consumo por categoria (POF/IBGE) neste índice.</li>
            <li>
              Desde <strong>16/12/2026</strong> a série semanal e os indicadores do painel (semanal,
              mensal e anual) usam o método robusto. O método anterior (média simples) fica nesta
              página só para comparação. As semanas de 02/11 a 23/11 foram retiradas: o histórico
              delas tinha cerca de 520 itens e os valores publicados não eram reproduzíveis. Elas
              aparecem como dados insuficientes.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
