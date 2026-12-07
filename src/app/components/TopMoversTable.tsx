'use client';

import { csvChange } from '@/lib/formatChange';
import { ariaSort } from '@/lib/a11y';
import React, { useState, useEffect } from 'react';
import { csvCell } from '@/lib/csv';
import Link from 'next/link';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Download,
} from 'lucide-react';
import { fetchLatestScanRunProducts } from '@/lib/services/dbService';
import type { LatestScanRunInfo } from '@/lib/services/dbService';
import {
  buildFullProductName,
  buildPriceContext,
  getPriceContextBadgeProps,
} from '@/lib/priceContext';

interface Product {
  id: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  subcategory?: string | null;
  ean?: string | null;
  avg_price?: number | null;
  min_price?: number | null;
  max_price?: number | null;
  weekly_change?: number | null;
  monthly_change?: number | null;
  yearly_change?: number | null;
  price_spread?: number | null;
  product_status?: string | null;
  chains_count?: number | null;
  cheapest_chain?: string | null;
  most_expensive_chain?: string | null;
}

type SortKey =
  | 'name'
  | 'avg_price'
  | 'weekly_change'
  | 'monthly_change'
  | 'yearly_change'
  | 'price_spread';
type SortDir = 'asc' | 'desc';

function StatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'flagged')
    return (
      <span className="badge-danger flex items-center gap-1">
        <AlertTriangle size={10} />
        Alerta
      </span>
    );
  if (status === 'new')
    return (
      <span className="badge-info flex items-center gap-1">
        <Sparkles size={10} />
        Novo
      </span>
    );
  if (status === 'archived') return <span className="badge-neutral">Arquivado</span>;
  return <span className="badge-success">Ativo</span>;
}

function ChangeCell({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) {
    return <span className="text-sm text-muted-foreground">—</span>; // not measurable: never shown as 0
  }
  const v = value;
  const isPos = v > 0;
  const isNeg = v < 0;
  return (
    <div
      className={`flex items-center gap-1 tabular-nums font-semibold text-sm ${isPos ? 'text-danger' : isNeg ? 'text-success' : 'text-muted-foreground'}`}
    >
      {isPos ? <ArrowUp size={12} /> : isNeg ? <ArrowDown size={12} /> : null}
      {isPos ? '+' : ''}
      {v.toFixed(1)}%
    </div>
  );
}

export default function TopMoversTable({
  refreshKey,
  region,
}: {
  refreshKey?: number;
  region?: string | null;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [runInfo, setRunInfo] = useState<LatestScanRunInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('weekly_change');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  useEffect(() => {
    setLoading(true);
    fetchLatestScanRunProducts(500)
      .then((result) => {
        setProducts((result?.products as Product[]) ?? []);
        setRunInfo(result?.run ?? null);
        setLoading(false);
      })
      .catch(() => {
        setProducts([]);
        setRunInfo(null);
        setLoading(false);
      });
  }, [refreshKey, region]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const filtered = products
    .filter(
      (p) =>
        (p.name ?? '').toLowerCase().includes(search.toLowerCase()) ||
        (p.brand ?? '').toLowerCase().includes(search.toLowerCase()) ||
        (p.category ?? '').toLowerCase().includes(search.toLowerCase()) ||
        (p.ean ?? '').includes(search)
    )
    .sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const na = (va as number | null) ?? 0;
      const nb = (vb as number | null) ?? 0;
      return sortDir === 'asc' ? na - nb : nb - na;
    });

  function downloadCSV() {
    const headers = [
      'Produto',
      'Marca',
      'Categoria',
      'Subcategoria',
      'EAN',
      'Preço Médio (R$)',
      'Mín (R$)',
      'Máx (R$)',
      'Variação Semanal (%)',
      'Variação Mensal (%)',
      'Variação Anual (%)',
      'Spread (%)',
      'Status',
    ];
    const rows = filtered.map((p) => [
      p.name ?? '',
      p.brand ?? '',
      p.category ?? '',
      p.subcategory ?? '',
      p.ean ?? '',
      (p.avg_price ?? 0).toFixed(2),
      (p.min_price ?? 0).toFixed(2),
      (p.max_price ?? 0).toFixed(2),
      (p.weekly_change ?? 0).toFixed(2),
      csvChange(p.monthly_change),
      csvChange(p.yearly_change),
      (p.price_spread ?? 0).toFixed(2),
      p.product_status ?? 'active',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `${csvCell(c)}`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maiores-variacoes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <ArrowUpDown size={12} className="text-muted-foreground/50" />;
    return sortDir === 'asc' ? (
      <ArrowUp size={12} className="text-primary" />
    ) : (
      <ArrowDown size={12} className="text-primary" />
    );
  }

  function ThBtn({ col, children }: { col: SortKey; children: React.ReactNode }) {
    return (
      <button
        onClick={() => handleSort(col)}
        className="flex items-center gap-1 hover:text-foreground transition-colors duration-100 group/th"
      >
        {children}
        <SortIcon col={col} />
      </button>
    );
  }

  return (
    <div className="card flex flex-col">
      <div className="flex items-center justify-between gap-3 p-5 border-b border-border">
        <div>
          <h2 className="section-header">Maiores Variações de Preço</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {loading
              ? 'Carregando...'
              : runInfo
                ? `${filtered.length} produtos · última varredura ${runInfo.runDate}${runInfo.runTime ? ` ${runInfo.runTime.slice(0, 5)}` : ''} · ${runInfo.chainsWithData} redes`
                : `${filtered.length} produtos · ordenado por variação semanal`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!loading && filtered.length > 0 && (
            <button
              onClick={downloadCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-all duration-150"
              title="Baixar tabela como CSV"
            >
              <Download size={13} />
              CSV
            </button>
          )}
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-label="Buscar produto, marca, EAN"
              type="text"
              placeholder="Buscar produto, marca, EAN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-base pl-8 w-64"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto scrollbar-thin">
        {loading ? (
          <div className="p-8 flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 bg-muted animate-pulse rounded-lg" />
            ))}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'name', sortDir === 'asc')}
                  className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="name">Produto</ThBtn>
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  Categoria
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  EAN
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'avg_price', sortDir === 'asc')}
                  className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="avg_price">Média R$</ThBtn>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'weekly_change', sortDir === 'asc')}
                  className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="weekly_change">Semanal</ThBtn>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'monthly_change', sortDir === 'asc')}
                  className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="monthly_change">Mensal</ThBtn>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'yearly_change', sortDir === 'asc')}
                  className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="yearly_change">Anual</ThBtn>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'price_spread', sortDir === 'asc')}
                  className="text-right px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  <ThBtn col="price_spread">Spread</ThBtn>
                </th>
                <th
                  scope="col"
                  className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                >
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-muted-foreground text-sm">
                    {search
                      ? `Nenhum produto encontrado para "${search}"`
                      : 'Nenhum preço salvo por varredura ainda. Execute uma varredura para popular os dados.'}
                  </td>
                </tr>
              ) : (
                filtered.map((product) => (
                  <tr
                    key={product.id}
                    className="table-row-hover border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3">
                      <div>
                        <p
                          className="font-semibold text-foreground text-sm leading-tight max-w-[220px] truncate"
                          title={buildFullProductName({
                            name: product.name,
                            brand: product.brand,
                            unit: undefined,
                          })}
                        >
                          {buildFullProductName({
                            name: product.name,
                            brand: product.brand,
                            unit: undefined,
                          })}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {product.brand ?? '—'}
                        </p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="text-sm text-foreground">{product.category ?? '—'}</p>
                        <p className="text-xs text-muted-foreground">{product.subcategory ?? ''}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-mono text-muted-foreground tabular-nums">
                        {product.ean ?? '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-col items-end gap-0.5">
                        <span className="font-bold tabular-nums text-foreground">
                          R$ {(product.avg_price ?? 0).toFixed(2)}
                        </span>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {(product.min_price ?? 0).toFixed(2)} –{' '}
                          {(product.max_price ?? 0).toFixed(2)}
                        </div>
                        {product.chains_count != null && (
                          <div
                            className="text-xs text-muted-foreground"
                            title={`Mais barato: ${product.cheapest_chain ?? '—'} · Mais caro: ${product.most_expensive_chain ?? '—'}`}
                          >
                            {product.chains_count} {product.chains_count === 1 ? 'rede' : 'redes'}
                            {product.cheapest_chain ? ` · menor: ${product.cheapest_chain}` : ''}
                          </div>
                        )}
                        {(() => {
                          const ctx = buildPriceContext(product.brand, 1);
                          const badge = getPriceContextBadgeProps(ctx);
                          return badge ? (
                            <span className={badge.className} title={ctx.tooltip}>
                              {badge.text}
                            </span>
                          ) : null;
                        })()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChangeCell value={product.weekly_change} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChangeCell value={product.monthly_change} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChangeCell value={product.yearly_change} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                        {(product.price_spread ?? 0).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={product.product_status} />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href="/product-price-detail"
                        className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all duration-150 inline-flex"
                        title="Ver detalhes do produto"
                      >
                        <ExternalLink size={14} />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-5 py-3 border-t border-border">
        <p className="text-xs text-muted-foreground">
          Mostrando <span className="font-semibold text-foreground">{filtered.length}</span>{' '}
          produtos
        </p>
      </div>
    </div>
  );
}
