'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice from '@/components/DataNotice';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { formatBRL } from '@/lib/formatBRL';
import {
  compareWholesale,
  isWholesaleName,
  summarizeByChain,
  type PriceRow,
} from '@/lib/wholesaleCoverage';
import { Store, Download, RefreshCw, Info } from 'lucide-react';

interface Chain {
  id: string;
  name: string;
  enabled: boolean;
}
interface Product {
  id: string;
  name: string;
  category: string | null;
}

const MAX_AGE_DAYS = 14;

export default function CoberturaAtacadoPage() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chains, setChains] = useState<Chain[]>([]);
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [products, setProducts] = useState<Record<string, Product>>({});
  const [chainFilter, setChainFilter] = useState('todos');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: ch, error: chErr } = await supabase
        .from('supermarket_chains')
        .select('id, name, enabled')
        .order('name');
      if (chErr) throw new Error(chErr.message);
      setChains((ch ?? []) as Chain[]);

      const rows = await fetchAllRows<PriceRow>((from, to) =>
        supabase
          .from('chain_prices')
          .select('product_id, chain_id, price, in_stock, scanned_at')
          .order('id')
          .range(from, to)
      );
      setPrices(rows);

      const wholesaleIds = new Set(
        ((ch ?? []) as Chain[]).filter((c) => isWholesaleName(c.name)).map((c) => c.id)
      );
      const ids = Array.from(
        new Set(rows.filter((r) => wholesaleIds.has(r.chain_id)).map((r) => r.product_id))
      );
      const map: Record<string, Product> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const { data: ps, error: pErr } = await supabase
          .from('products')
          .select('id, name, category')
          .in('id', ids.slice(i, i + 100));
        if (pErr) throw new Error(pErr.message);
        (ps ?? []).forEach((p) => (map[p.id] = p as Product));
      }
      setProducts(map);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const wholesale = useMemo(() => chains.filter((c) => isWholesaleName(c.name)), [chains]);
  const wholesaleIds = useMemo(() => new Set(wholesale.map((c) => c.id)), [wholesale]);
  const chainName = useMemo(
    () => Object.fromEntries(chains.map((c) => [c.id, c.name])) as Record<string, string>,
    [chains]
  );

  const comparison = useMemo(
    () => compareWholesale(prices, wholesaleIds, { maxAgeDays: MAX_AGE_DAYS }),
    [prices, wholesaleIds]
  );
  const summary = useMemo(
    () =>
      summarizeByChain(
        comparison,
        wholesale.map((c) => c.id)
      ),
    [comparison, wholesale]
  );

  const coverage = useMemo(() => {
    const cutoff = Date.now() - MAX_AGE_DAYS * 86_400_000;
    return wholesale.map((c) => {
      const mine = prices.filter((p) => p.chain_id === c.id);
      const recent = mine.filter(
        (p) => p.in_stock && p.price > 0 && new Date(p.scanned_at).getTime() >= cutoff
      );
      const last = mine.reduce((m, p) => (p.scanned_at > m ? p.scanned_at : m), '');
      const s = summary.find((x) => x.chain_id === c.id);
      return {
        chain: c,
        total: mine.length,
        recent: recent.length,
        last,
        comparable: s?.products ?? 0,
        meanDiffPct: s?.meanDiffPct ?? null,
      };
    });
  }, [wholesale, prices, summary]);

  const withPrices = coverage.filter((c) => c.recent > 0).length;
  const enabledCount = wholesale.filter((c) => c.enabled).length;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return comparison
      .filter((c) => chainFilter === 'todos' || c.chain_id === chainFilter)
      .filter((c) => !q || (products[c.product_id]?.name ?? '').toLowerCase().includes(q))
      .sort((a, b) => a.diffPct - b.diffPct);
  }, [comparison, chainFilter, search, products]);

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      [
        'Produto',
        'Categoria',
        'Rede de atacado',
        'Preço atacado',
        'Média varejo',
        'Redes de varejo',
        'Diferença %',
      ]
        .map(esc)
        .join(';'),
      ...rows.map((r) =>
        [
          products[r.product_id]?.name ?? '',
          products[r.product_id]?.category ?? '',
          chainName[r.chain_id] ?? '',
          r.wholesalePrice.toFixed(2).replace('.', ','),
          r.retailMean.toFixed(2).replace('.', ','),
          r.retailChains,
          r.diffPct.toFixed(1).replace('.', ','),
        ]
          .map(esc)
          .join(';')
      ),
    ];
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cobertura-atacado.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <AppLayout>
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Store size={22} className="text-primary" />
              <h1 className="page-title">Cobertura de Atacado</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Quais redes de atacado temos preços coletados e como esses preços se comparam ao
              varejo, produto a produto
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground hover:text-foreground text-sm transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>
            <button
              onClick={exportCsv}
              disabled={rows.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              <Download size={14} />
              Exportar CSV
            </button>
          </div>
        </div>

        {error && (
          <DataNotice tone="stale" title="Não foi possível carregar os dados">
            {error}
          </DataNotice>
        )}

        {!loading && !error && wholesale.length > 0 && (
          <DataNotice
            tone="partial"
            title={`Cobertura parcial: ${withPrices} de ${wholesale.length} redes de atacado têm preços recentes`}
          >
            {enabledCount} das {wholesale.length} redes de atacado cadastradas estão habilitadas,
            mas só as que aparecem com preços na tabela abaixo foram coletadas nos últimos{' '}
            {MAX_AGE_DAYS} dias. As demais ficam sem comparação até haver coleta; nenhum valor é
            estimado.
          </DataNotice>
        )}

        <section className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">Cobertura por rede</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left border-b border-border">
                  <th className="py-2 pr-4">Rede</th>
                  <th className="py-2 pr-4">Situação</th>
                  <th className="py-2 pr-4 text-right">Preços recentes</th>
                  <th className="py-2 pr-4 text-right">Produtos comparáveis</th>
                  <th className="py-2 pr-4 text-right">Diferença média vs. varejo</th>
                  <th className="py-2 text-right">Última coleta</th>
                </tr>
              </thead>
              <tbody>
                {coverage.map((c) => (
                  <tr key={c.chain.id} className="border-b border-border/50">
                    <td className="py-2 pr-4 font-medium text-foreground">{c.chain.name}</td>
                    <td className="py-2 pr-4 text-xs">
                      {c.recent > 0
                        ? 'Com preços'
                        : c.chain.enabled
                          ? 'Habilitada, sem preços coletados'
                          : 'Desabilitada'}
                    </td>
                    <td className="py-2 pr-4 text-right">{c.recent}</td>
                    <td className="py-2 pr-4 text-right">{c.comparable}</td>
                    <td className="py-2 pr-4 text-right font-semibold">
                      {c.meanDiffPct === null
                        ? 'dados insuficientes'
                        : `${c.meanDiffPct > 0 ? '+' : ''}${c.meanDiffPct.toFixed(1).replace('.', ',')}%`}
                    </td>
                    <td className="py-2 text-right text-xs text-muted-foreground">
                      {c.last ? new Date(c.last).toLocaleDateString('pt-BR') : '—'}
                    </td>
                  </tr>
                ))}
                {!loading && coverage.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-muted-foreground">
                      Nenhuma rede de atacado cadastrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
            <Info size={14} className="mt-0.5 flex-shrink-0" />
            Diferença negativa = o atacado está mais barato que a média do mesmo produto no varejo.
            É o preço de prateleira do mesmo item (não de fardo ou caixa); só entram produtos
            vendidos em 3 ou mais redes de varejo, em estoque e com preço lido nos últimos{' '}
            {MAX_AGE_DAYS} dias.
          </p>
        </section>

        <section className="bg-card border border-border rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-foreground">
              Produtos comparados ({rows.length})
            </h2>
            <div className="flex items-center gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar produto"
                aria-label="Buscar produto"
                className="px-3 py-1.5 rounded-lg border border-border bg-background text-sm"
              />
              <select
                value={chainFilter}
                onChange={(e) => setChainFilter(e.target.value)}
                aria-label="Filtrar por rede de atacado"
                className="px-3 py-1.5 rounded-lg border border-border bg-background text-sm"
              >
                <option value="todos">Todas as redes</option>
                {coverage
                  .filter((c) => c.comparable > 0)
                  .map((c) => (
                    <option key={c.chain.id} value={c.chain.id}>
                      {c.chain.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left border-b border-border">
                  <th className="py-2 pr-4">Produto</th>
                  <th className="py-2 pr-4">Rede</th>
                  <th className="py-2 pr-4 text-right">Atacado</th>
                  <th className="py-2 pr-4 text-right">Média do varejo</th>
                  <th className="py-2 text-right">Diferença</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 200).map((r) => (
                  <tr key={`${r.product_id}-${r.chain_id}`} className="border-b border-border/50">
                    <td className="py-2 pr-4 text-foreground">
                      {products[r.product_id]?.name ?? 'Produto'}
                    </td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground">
                      {chainName[r.chain_id]}
                    </td>
                    <td className="py-2 pr-4 text-right">{formatBRL(r.wholesalePrice)}</td>
                    <td className="py-2 pr-4 text-right">
                      {formatBRL(r.retailMean)}
                      <span className="text-[10px] text-muted-foreground"> ({r.retailChains})</span>
                    </td>
                    <td
                      className={`py-2 text-right font-semibold ${r.diffPct < 0 ? 'text-green-600' : 'text-red-600'}`}
                    >
                      {r.diffPct > 0 ? '+' : ''}
                      {r.diffPct.toFixed(1).replace('.', ',')}%
                    </td>
                  </tr>
                ))}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                      Dados insuficientes: nenhum produto de atacado com 3 ou mais redes de varejo
                      para comparar nos filtros atuais.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {rows.length > 200 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Mostrando os 200 primeiros de {rows.length}; o CSV exporta todos.
            </p>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
