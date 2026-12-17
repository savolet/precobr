'use client';

import React, { useMemo, useState } from 'react';
import { ariaSort } from '@/lib/a11y';
import { EconomicStrata, StrataBasket } from './ibgeData';
import { ChevronDown, ChevronUp, ArrowUpDown } from 'lucide-react';

interface BasketComparisonTableProps {
  strata: EconomicStrata[];
  baskets: StrataBasket[];
  selectedStrata: string;
  selectedQuarter: string;
}

type SortKey = 'name' | 'category' | 'precobrPrice' | 'ibgePrice' | 'divergencePct';

export default function BasketComparisonTable({
  strata,
  baskets,
  selectedStrata,
  selectedQuarter,
}: BasketComparisonTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('divergencePct');
  const [sortAsc, setSortAsc] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeStrataTab, setActiveStrataTab] = useState<string>('');

  const firstId = strata?.[0]?.id ?? '';
  const effectiveStrata = selectedStrata === 'all' ? activeStrataTab || firstId : selectedStrata;
  const basket = useMemo(
    () => baskets.find((b) => b.strataId === effectiveStrata) ?? null,
    [baskets, effectiveStrata]
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set((basket?.items ?? []).map((i) => i.category)));
    return cats.sort();
  }, [basket]);

  const sortedItems = useMemo(() => {
    const base = basket?.items ?? [];
    const items =
      categoryFilter === 'all' ? base : base.filter((i) => i.category === categoryFilter);
    return [...items].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string')
        return sortAsc ? va.localeCompare(vb as string) : (vb as string).localeCompare(va);
      return sortAsc ? (va as number) - (vb as number) : (vb as number) - (va as number);
    });
  }, [basket, sortKey, sortAsc, categoryFilter]);

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <ArrowUpDown size={11} className="text-muted-foreground/50" />;
    return sortAsc ? (
      <ChevronUp size={11} className="text-primary" />
    ) : (
      <ChevronDown size={11} className="text-primary" />
    );
  }

  const strataInfo = strata.find((s) => s.id === effectiveStrata);

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="section-header">Tabela Comparativa por Item</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Preço PrecoBR (média entre redes do menor preço do item em cada rede) vs. referência
              IBGE/IPCA · {basket?.items.length ?? 0} itens · {selectedQuarter}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Categoria:</span>
            <button
              aria-pressed={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                aria-pressed={categoryFilter === cat}
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {selectedStrata === 'all' && (
          <div className="flex gap-1.5 mt-3 flex-wrap">
            {strata.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  setActiveStrataTab(s.id);
                  setCategoryFilter('all');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all border ${
                  effectiveStrata === s.id
                    ? 'text-white border-transparent'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
                style={
                  effectiveStrata === s.id ? { backgroundColor: s.color, borderColor: s.color } : {}
                }
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!basket || basket.items.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-muted-foreground">
          Nenhum item com preço coletado para este estrato. Execute uma varredura da cesta básica
          para preencher os preços PrecoBR.
        </div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'name', sortAsc)}
                  className="text-left px-5 py-3 font-medium text-muted-foreground whitespace-nowrap"
                >
                  <button
                    onClick={() => handleSort('name')}
                    className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                  >
                    Item <SortIcon col="name" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'category', sortAsc)}
                  className="text-left px-3 py-3 font-medium text-muted-foreground whitespace-nowrap hidden md:table-cell"
                >
                  <button
                    onClick={() => handleSort('category')}
                    className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                  >
                    Categoria <SortIcon col="category" />
                  </button>
                </th>
                <th
                  scope="col"
                  className="text-right px-3 py-3 font-medium text-muted-foreground whitespace-nowrap"
                >
                  Peso IBGE
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'precobrPrice', sortAsc)}
                  className="text-right px-3 py-3 font-medium whitespace-nowrap"
                  style={{ color: strataInfo?.color }}
                >
                  <button
                    onClick={() => handleSort('precobrPrice')}
                    className="flex items-center gap-1.5 ml-auto hover:text-foreground transition-colors"
                  >
                    PrecoBR <SortIcon col="precobrPrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'ibgePrice', sortAsc)}
                  className="text-right px-3 py-3 font-medium text-muted-foreground whitespace-nowrap"
                >
                  <button
                    onClick={() => handleSort('ibgePrice')}
                    className="flex items-center gap-1.5 ml-auto hover:text-foreground transition-colors"
                  >
                    IBGE/IPCA <SortIcon col="ibgePrice" />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort(sortKey === 'divergencePct', sortAsc)}
                  className="text-right px-5 py-3 font-medium text-muted-foreground whitespace-nowrap"
                >
                  <button
                    onClick={() => handleSort('divergencePct')}
                    className="flex items-center gap-1.5 ml-auto hover:text-foreground transition-colors"
                  >
                    Divergência <SortIcon col="divergencePct" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map((item, idx) => {
                const hasRef = item.ibgePrice !== null && item.divergencePct !== null;
                const diff = hasRef ? item.precobrPrice - (item.ibgePrice as number) : 0;
                const pct = item.divergencePct ?? 0;
                const isHighDiv = pct > 12;
                return (
                  <tr
                    key={`${item.itemId}-${idx}`}
                    className={`border-b border-border/50 ${idx % 2 === 0 ? '' : 'bg-muted/20'} hover:bg-muted/40 transition-colors`}
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-foreground">{item.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.unit} · {item.chainsCount} {item.chainsCount === 1 ? 'rede' : 'redes'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground hidden md:table-cell">
                      <span className="px-2 py-0.5 bg-muted rounded-full">{item.category}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {item.ibgeWeight.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <span className="font-semibold text-foreground">
                        R$ {item.precobrPrice.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {hasRef ? (
                        <span className="text-muted-foreground">
                          R$ {(item.ibgePrice as number).toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">sem referência</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {hasRef ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span
                            className={`text-xs font-bold ${pct < 0 ? 'text-success' : isHighDiv ? 'text-danger' : 'text-warning'}`}
                          >
                            {pct >= 0 ? '+' : ''}
                            {pct.toFixed(2)}%
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {diff >= 0 ? '+' : '-'}R$ {Math.abs(diff).toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/40">
                <td className="px-5 py-3 font-bold text-foreground" colSpan={3}>
                  Total (itens com referência) — {strataInfo?.label}
                </td>
                <td className="px-3 py-3 text-right tabular-nums font-bold text-foreground">
                  R$ {basket.totalPrecobr.toFixed(2)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums font-bold text-muted-foreground">
                  R$ {basket.totalIbge.toFixed(2)}
                </td>
                <td className="px-5 py-3 text-right">
                  {basket.divergencePct !== null ? (
                    <div className="flex flex-col items-end gap-0.5">
                      <span
                        className={`text-sm font-bold ${basket.divergencePct >= 0 ? 'text-danger' : 'text-success'}`}
                      >
                        {basket.divergencePct >= 0 ? '+' : ''}
                        {basket.divergencePct.toFixed(2)}%
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {(basket.divergenceR$ ?? 0) >= 0 ? '+' : '-'}R${' '}
                        {Math.abs(basket.divergenceR$ ?? 0).toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {selectedStrata === 'all' && (
        <div className="px-5 py-4 border-t border-border bg-muted/20">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
            Resumo — Todos os Estratos · {selectedQuarter}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {baskets.map((b) => {
              const s = strata.find((st) => st.id === b.strataId);
              return (
                <div
                  key={b.strataId}
                  className="flex flex-col gap-0.5 p-3 rounded-lg bg-card border border-border"
                >
                  <span className="text-xs font-bold" style={{ color: s?.color }}>
                    {s?.label ?? b.strataId}
                  </span>
                  {b.divergencePct === null ? (
                    <span className="text-xs text-muted-foreground">Sem referência IBGE</span>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-foreground tabular-nums">
                        R$ {b.totalPrecobr.toFixed(2)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        IBGE: R$ {b.totalIbge.toFixed(2)}
                      </span>
                      <span
                        className={`text-xs font-semibold ${b.divergencePct >= 0 ? 'text-danger' : 'text-success'}`}
                      >
                        {b.divergencePct >= 0 ? '+' : ''}
                        {b.divergencePct.toFixed(2)}%
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
