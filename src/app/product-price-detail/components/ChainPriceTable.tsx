'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowUp,
  ArrowDown,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Info,
  MapPin,
} from 'lucide-react';
import { fetchChainPricesForProduct, type ChainPriceRow } from '@/lib/services/dbService';
import { buildPriceContext, getPriceContextBadgeProps } from '@/lib/priceContext';
import { createClient } from '@/lib/supabase/client';

// ── Brazilian states for filter ───────────────────────────────────────────────
const STATES = [
  { code: 'AC', name: 'Acre' },
  { code: 'AL', name: 'Alagoas' },
  { code: 'AP', name: 'Amapá' },
  { code: 'AM', name: 'Amazonas' },
  { code: 'BA', name: 'Bahia' },
  { code: 'CE', name: 'Ceará' },
  { code: 'DF', name: 'Distrito Federal' },
  { code: 'ES', name: 'Espírito Santo' },
  { code: 'GO', name: 'Goiás' },
  { code: 'MA', name: 'Maranhão' },
  { code: 'MT', name: 'Mato Grosso' },
  { code: 'MS', name: 'Mato Grosso do Sul' },
  { code: 'MG', name: 'Minas Gerais' },
  { code: 'PA', name: 'Pará' },
  { code: 'PB', name: 'Paraíba' },
  { code: 'PR', name: 'Paraná' },
  { code: 'PE', name: 'Pernambuco' },
  { code: 'PI', name: 'Piauí' },
  { code: 'RJ', name: 'Rio de Janeiro' },
  { code: 'RN', name: 'Rio Grande do Norte' },
  { code: 'RS', name: 'Rio Grande do Sul' },
  { code: 'RO', name: 'Rondônia' },
  { code: 'RR', name: 'Roraima' },
  { code: 'SC', name: 'Santa Catarina' },
  { code: 'SP', name: 'São Paulo' },
  { code: 'SE', name: 'Sergipe' },
  { code: 'TO', name: 'Tocantins' },
];

export default function ChainPriceTable() {
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';
  const productBrand = searchParams.get('brand') ?? null;
  const region = searchParams.get('region') ?? null;

  const [rows, setRows] = useState<ChainPriceRow[]>([]);
  const [chainStateMap, setChainStateMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [sortByPrice, setSortByPrice] = useState(true);
  const [selectedState, setSelectedState] = useState<string>('all');

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchChainPricesForProduct(productId, region),
      createClient().from('supermarket_chains').select('id, state').eq('enabled', true),
    ])
      .then(([data, chainsRes]) => {
        setRows(data ?? []);
        const stateMap: Record<string, string> = {};
        for (const c of chainsRes.data ?? []) {
          if (c.state) stateMap[c.id] = c.state;
        }
        setChainStateMap(stateMap);
        setLoading(false);
      })
      .catch((e) => {
        console.error('[ChainPriceTable] load failed:', e);
        setLoading(false);
      });
  }, [productId, region]);

  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Carregando" className="card p-5">
        <div className="h-5 w-40 bg-muted animate-pulse rounded mb-4" />
        <div className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="card p-5">
        <h2 className="section-header mb-3">Preços por Rede</h2>
        <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
          Nenhum dado de preço disponível para este produto.
        </div>
      </div>
    );
  }

  // Get available states from the actual chains that have prices
  const availableStates = Array.from(
    new Set(rows.map((r) => chainStateMap[r.chainId]).filter(Boolean))
  ).sort() as string[];

  // Filter rows by selected state
  const filteredRows =
    selectedState === 'all' ? rows : rows.filter((r) => chainStateMap[r.chainId] === selectedState);

  const prices = filteredRows.map((r) => r.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
  const avgPrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;

  const sorted = [...filteredRows].sort((a, b) =>
    sortByPrice ? a.price - b.price : a.chainName.localeCompare(b.chainName)
  );

  const latestScan = rows[0]?.lastSeen ?? '—';

  // Build price context: same brand across multiple chains
  const priceCtx = buildPriceContext(productBrand, filteredRows.length);
  const ctxBadge = getPriceContextBadgeProps(priceCtx);

  return (
    <div className="card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="section-header">Preços por Rede</h2>
            {ctxBadge && (
              <span className={ctxBadge.className} title={priceCtx.tooltip}>
                {ctxBadge.text}
              </span>
            )}
            {filteredRows.length > 1 && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 cursor-help"
                title={priceCtx.tooltip}
              >
                <Info size={9} />
                {productBrand
                  ? `Média ${productBrand} em ${filteredRows.length} redes`
                  : `${filteredRows.length} redes`}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Varredura de {latestScan} · Spread: R$ {(maxPrice - minPrice).toFixed(2)} (
            {maxPrice > 0 ? (((maxPrice - minPrice) / minPrice) * 100).toFixed(1) : '0'}%)
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* State filter */}
          {availableStates.length > 0 && (
            <div className="flex items-center gap-1.5">
              <MapPin size={13} className="text-muted-foreground" />
              <select
                aria-label="Filtrar por estado"
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="text-xs border border-border bg-card text-foreground rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="all">Todos os estados ({rows.length})</option>
                {availableStates.map((code) => {
                  const stateName = STATES.find((s) => s.code === code)?.name ?? code;
                  const count = rows.filter((r) => chainStateMap[r.chainId] === code).length;
                  return (
                    <option key={code} value={code}>
                      {code} — {stateName} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          )}
          {/* Sort toggle */}
          <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
            <button
              aria-pressed={sortByPrice}
              onClick={() => setSortByPrice(true)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-150 ${
                sortByPrice
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Por preço
            </button>
            <button
              aria-pressed={!sortByPrice}
              onClick={() => setSortByPrice(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-150 ${
                !sortByPrice
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Por nome
            </button>
          </div>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
          Nenhuma rede encontrada para o estado selecionado.
        </div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th
                  scope="col"
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Rede
                </th>
                {selectedState === 'all' && availableStates.length > 1 && (
                  <th
                    scope="col"
                    className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                  >
                    Estado
                  </th>
                )}
                <th
                  scope="col"
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Preço Atual
                </th>
                <th
                  scope="col"
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  vs Média
                </th>
                <th
                  scope="col"
                  className="text-right px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Variação Sem.
                </th>
                <th
                  scope="col"
                  className="text-center px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Em Estoque
                </th>
                <th
                  scope="col"
                  className="text-left px-5 py-3 text-xs font-medium text-muted-foreground tracking-wide"
                >
                  Última Varredura
                </th>
                <th scope="col" className="px-5 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((cp) => {
                const isCheapest = cp.price === minPrice;
                const isMostExpensive = cp.price === maxPrice;
                const vsAvg = avgPrice > 0 ? ((cp.price - avgPrice) / avgPrice) * 100 : 0;
                const chainState = chainStateMap[cp.chainId];

                return (
                  <tr
                    key={cp.chainId}
                    className={`table-row-hover border-b border-border last:border-0 ${
                      isCheapest ? 'bg-success/5' : isMostExpensive ? 'bg-danger/5' : ''
                    }`}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: cp.color }}
                        />
                        <div>
                          <p className="font-semibold text-foreground">{cp.chainName}</p>
                          <p className="text-xs text-muted-foreground">
                            {cp.stores.toLocaleString('pt-BR')} lojas
                          </p>
                        </div>
                        {isCheapest && (
                          <span className="badge-success text-xs ml-1">Menor Preço</span>
                        )}
                        {isMostExpensive && (
                          <span className="badge-danger text-xs ml-1">Maior Preço</span>
                        )}
                      </div>
                    </td>
                    {selectedState === 'all' && availableStates.length > 1 && (
                      <td className="px-5 py-3">
                        {chainState ? (
                          <span className="inline-flex items-center gap-1 text-xs font-mono bg-muted px-2 py-0.5 rounded-md text-foreground">
                            {chainState}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-5 py-3 text-right">
                      <div className="flex flex-col items-end gap-0.5">
                        <span
                          className={`text-base font-bold tabular-nums ${
                            isCheapest
                              ? 'text-success'
                              : isMostExpensive
                                ? 'text-danger'
                                : 'text-foreground'
                          }`}
                        >
                          R$ {cp.price.toFixed(2)}
                        </span>
                        {productBrand && (
                          <span className="text-[10px] text-muted-foreground">{productBrand}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div
                        className={`flex items-center justify-end gap-1 text-sm font-semibold tabular-nums ${
                          vsAvg > 0 ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {vsAvg > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                        {vsAvg > 0 ? '+' : ''}
                        {vsAvg.toFixed(1)}%
                      </div>
                      <p className="text-xs text-muted-foreground text-right tabular-nums">
                        {vsAvg > 0 ? '+' : ''}R$ {Math.abs(cp.price - avgPrice).toFixed(2)}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {cp.priceChange != null ? (
                        <div
                          className={`flex items-center justify-end gap-1 text-sm font-semibold tabular-nums ${
                            cp.priceChange > 0
                              ? 'text-danger'
                              : cp.priceChange < 0
                                ? 'text-success'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {cp.priceChange > 0 ? (
                            <ArrowUp size={12} />
                          ) : cp.priceChange < 0 ? (
                            <ArrowDown size={12} />
                          ) : null}
                          {cp.priceChange > 0 ? '+' : ''}
                          {cp.priceChange.toFixed(1)}%
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-center">
                      {cp.inStock ? (
                        <CheckCircle2 size={16} className="text-success mx-auto" />
                      ) : (
                        <XCircle size={16} className="text-danger mx-auto" />
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {cp.lastSeen}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {cp.url ? (
                        <a
                          href={cp.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all duration-150 inline-flex"
                          title={`Ver produto no site do ${cp.chainName}`}
                        >
                          <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span className="w-7 inline-block" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Price spread visual */}
      <div className="px-5 py-4 border-t border-border bg-muted/30">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            Distribuição de Preços
          </p>
          {filteredRows.length > 1 && productBrand && (
            <p className="text-xs text-primary font-medium">
              Média {productBrand} em {filteredRows.length} redes: R$ {avgPrice.toFixed(2)}
            </p>
          )}
        </div>
        <div className="relative h-3 bg-muted rounded-full overflow-hidden">
          {sorted.map((cp) => {
            const range = maxPrice - minPrice;
            const pct = range > 0 ? ((cp.price - minPrice) / range) * 100 : 50;
            return (
              <div
                key={`bar-${cp.chainId}`}
                className="absolute top-0 w-2 h-full rounded-sm opacity-80"
                style={{
                  left: `calc(${pct}% - 4px)`,
                  backgroundColor: cp.color,
                }}
                title={`${cp.chainName}: R$ ${cp.price.toFixed(2)}`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className="text-xs text-success font-semibold tabular-nums">
            R$ {minPrice.toFixed(2)} ({sorted[0]?.chainName ?? '—'})
          </span>
          <span className="text-xs text-muted-foreground">
            Spread R$ {(maxPrice - minPrice).toFixed(2)}
          </span>
          <span className="text-xs text-danger font-semibold tabular-nums">
            R$ {maxPrice.toFixed(2)} ({sorted[sorted.length - 1]?.chainName ?? '—'})
          </span>
        </div>
      </div>
    </div>
  );
}
