'use client';

import React, { useEffect, useState, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Link from 'next/link';
import {
  Bookmark,
  Trash2,
  TrendingUp,
  TrendingDown,
  Minus,
  ExternalLink,
  Package,
  RefreshCw,
  ChevronRight,
  Bell,
  BellOff,
  BellRing,
  Check,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  fetchWatchlist,
  removeFromWatchlist,
  updateWatchlistAlert,
  dismissWatchlistAlert,
  checkAndFlagWatchlistAlerts,
  fetchWatchlistPriceSummaries,
  type WatchlistItem,
} from '@/lib/services/dbService';
import { createClient } from '@/lib/supabase/client';
import {
  parseAlertInput,
  validateAlertThresholds,
  type WatchlistPriceSummary,
} from '@/lib/watchlistPrices';
import {
  buildFullProductName,
  buildPriceContext,
  getPriceContextBadgeProps,
} from '@/lib/priceContext';

type ProductPriceSummary = WatchlistPriceSummary;

interface AlertEditState {
  productId: string;
  minVal: string;
  maxVal: string;
}

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [priceSummaries, setPriceSummaries] = useState<Record<string, ProductPriceSummary>>({});
  // produtos que a leitura pública não devolve mais (arquivados/descontinuados)
  const [discontinued, setDiscontinued] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const [alertEdit, setAlertEdit] = useState<AlertEditState | null>(null);
  const [savingAlert, setSavingAlert] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  const loadWatchlist = useCallback(async () => {
    setLoading(true);
    const data = await fetchWatchlist();
    setItems(data ?? []);

    if (data && data.length > 0) {
      const supabase = createClient();
      const productIds = data.map((d) => d.product_id);
      const { data: products } = await supabase.from('products').select('id').in('id', productIds);
      setDiscontinued(new Set(productIds.filter((id) => !products?.some((p) => p.id === id))));

      // todas as redes com preço válido (em estoque, recente, > 0): o alerta olha todas, não só as 5 mais baratas
      const summaries = await fetchWatchlistPriceSummaries(productIds);
      setPriceSummaries(summaries);

      // Check and flag alerts against current prices
      const chainPricesMap: Record<string, { chain_name: string; price: number }[]> = {};
      for (const pid of productIds) {
        chainPricesMap[pid] = summaries[pid]?.chain_prices ?? [];
      }
      const newlyTriggered = await checkAndFlagWatchlistAlerts(chainPricesMap);
      if (newlyTriggered > 0) {
        // Reload to get updated alert_triggered flags
        const refreshed = await fetchWatchlist();
        if (refreshed) setItems(refreshed);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  async function handleRemove(productId: string) {
    setRemoving(productId);
    await removeFromWatchlist(productId);
    setItems((prev) => prev.filter((i) => i.product_id !== productId));
    setRemoving(null);
  }

  function openAlertEdit(item: WatchlistItem) {
    setAlertError(null);
    setAlertEdit({
      productId: item.product_id,
      minVal: item.alert_min != null ? String(item.alert_min) : '',
      maxVal: item.alert_max != null ? String(item.alert_max) : '',
    });
  }

  async function saveAlert() {
    if (!alertEdit) return;
    const minNum = parseAlertInput(alertEdit.minVal);
    const maxNum = parseAlertInput(alertEdit.maxVal);
    const invalid = validateAlertThresholds(minNum, maxNum);
    if (invalid) {
      setAlertError(invalid);
      return;
    }
    setAlertError(null);
    setSavingAlert(alertEdit.productId);
    const ok = await updateWatchlistAlert(alertEdit.productId, minNum, maxNum);
    if (ok) {
      setItems((prev) =>
        prev.map((i) =>
          i.product_id === alertEdit.productId
            ? { ...i, alert_min: minNum, alert_max: maxNum, alert_triggered: false }
            : i
        )
      );
      setAlertEdit(null);
    } else {
      setAlertError('Não foi possível salvar o alerta. Tente novamente.');
    }
    setSavingAlert(null);
  }

  async function handleDismiss(productId: string) {
    setDismissing(productId);
    await dismissWatchlistAlert(productId);
    setItems((prev) =>
      prev.map((i) =>
        i.product_id === productId
          ? {
              ...i,
              alert_triggered: false,
              alert_triggered_chain: null,
              alert_triggered_price: null,
            }
          : i
      )
    );
    setDismissing(null);
  }

  function formatPrice(v: number | null) {
    if (v == null) return '—';
    return `R$ ${v.toFixed(2).replace('.', ',')}`;
  }

  function ChangeIndicator({ change }: { change: number | null }) {
    if (change == null) return <span className="text-muted-foreground text-xs">—</span>;
    if (change > 0)
      return (
        <span className="flex items-center gap-1 text-danger text-xs font-semibold tabular-nums">
          <TrendingUp size={12} />+{change.toFixed(1)}%
        </span>
      );
    if (change < 0)
      return (
        <span className="flex items-center gap-1 text-success text-xs font-semibold tabular-nums">
          <TrendingDown size={12} />
          {change.toFixed(1)}%
        </span>
      );
    return (
      <span className="flex items-center gap-1 text-muted-foreground text-xs font-semibold">
        <Minus size={12} />
        0%
      </span>
    );
  }

  const triggeredCount = items.filter((i) => i.alert_triggered).length;

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-4">
            <Link href="/" className="hover:text-primary transition-colors duration-150">
              Painel
            </Link>
            <ChevronRight size={12} />
            <span className="text-foreground font-medium">Minha Lista de Observação</span>
          </div>

          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h1 className="page-title flex items-center gap-2">
                <Bookmark size={22} className="text-primary" />
                Lista de Observação
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Acompanhe preços e configure alertas de mín/máx por produto
              </p>
            </div>
            <button onClick={loadWatchlist} className="btn-ghost shrink-0" title="Atualizar">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>
          </div>

          {/* Triggered alerts banner */}
          {triggeredCount > 0 && (
            <div className="mb-5 flex items-center gap-3 px-4 py-3 rounded-lg bg-warning/10 border border-warning/30 text-warning-foreground">
              <BellRing size={16} className="text-warning shrink-0" />
              <p className="text-sm font-medium text-foreground">
                {triggeredCount === 1
                  ? '1 alerta de preço foi disparado'
                  : `${triggeredCount} alertas de preço foram disparados`}{' '}
                — verifique os cards abaixo.
              </p>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="card p-5 animate-pulse">
                  <div className="h-4 bg-muted rounded w-2/3 mb-3" />
                  <div className="h-3 bg-muted rounded w-1/3 mb-4" />
                  <div className="space-y-2">
                    {[1, 2, 3].map((j) => (
                      <div key={j} className="h-3 bg-muted rounded w-full" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <Bookmark size={28} className="text-primary" />
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-2">
                Nenhum produto na lista
              </h2>
              <p className="text-sm text-muted-foreground max-w-xs mb-6">
                Adicione produtos à sua lista de observação para acompanhar variações de preço por
                rede.
              </p>
              <Link href="/busca" className="btn-primary">
                <Package size={14} />
                Buscar Produtos
              </Link>
            </div>
          ) : (
            <>
              {/* Summary strip */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                <div className="card px-4 py-3">
                  <p className="text-xs text-muted-foreground metric-label">Produtos</p>
                  <p className="text-2xl font-bold tabular-nums text-foreground">{items.length}</p>
                </div>
                <div className="card px-4 py-3">
                  <p className="text-xs text-muted-foreground metric-label">Em alta esta semana</p>
                  <p className="text-2xl font-bold tabular-nums text-danger">
                    {Object.values(priceSummaries).filter((s) => (s.weekly_change ?? 0) > 0).length}
                  </p>
                </div>
                <div className="card px-4 py-3">
                  <p className="text-xs text-muted-foreground metric-label">Em queda esta semana</p>
                  <p className="text-2xl font-bold tabular-nums text-success">
                    {Object.values(priceSummaries).filter((s) => (s.weekly_change ?? 0) < 0).length}
                  </p>
                </div>
                <div className="card px-4 py-3">
                  <p className="text-xs text-muted-foreground metric-label">Alertas ativos</p>
                  <p
                    className={`text-2xl font-bold tabular-nums ${triggeredCount > 0 ? 'text-warning' : 'text-muted-foreground'}`}
                  >
                    {triggeredCount > 0
                      ? triggeredCount
                      : items.filter((i) => i.alert_min != null || i.alert_max != null).length}
                  </p>
                </div>
              </div>

              {/* Product cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {items.map((item) => {
                  const summary = priceSummaries[item.product_id];
                  const chains = summary?.chain_prices ?? [];
                  const minPrice = summary?.min_price ?? null;
                  const maxPrice = summary?.max_price ?? null;
                  const isEditing = alertEdit?.productId === item.product_id;
                  const hasAlert = item.alert_min != null || item.alert_max != null;

                  return (
                    <div
                      key={item.id}
                      className={`card flex flex-col transition-all duration-200 ${
                        item.alert_triggered
                          ? 'ring-2 ring-warning/60 shadow-lg shadow-warning/10'
                          : ''
                      }`}
                    >
                      {/* Triggered alert banner */}
                      {item.alert_triggered && (
                        <div className="px-4 py-2 bg-warning/10 border-b border-warning/20 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <AlertTriangle size={13} className="text-warning shrink-0" />
                            <span className="text-xs font-semibold text-warning truncate">
                              Alerta disparado
                              {item.alert_triggered_chain && ` — ${item.alert_triggered_chain}`}
                              {item.alert_triggered_price != null &&
                                `: ${formatPrice(item.alert_triggered_price)}`}
                            </span>
                          </div>
                          <button
                            onClick={() => handleDismiss(item.product_id)}
                            disabled={dismissing === item.product_id}
                            className="text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 flex items-center gap-1 disabled:opacity-50"
                            title="Dispensar alerta"
                          >
                            <X size={11} />
                            Dispensar
                          </button>
                        </div>
                      )}

                      {/* Card header */}
                      <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3
                              className="font-semibold text-foreground text-sm leading-tight truncate"
                              title={buildFullProductName({ name: item.product_name })}
                            >
                              {buildFullProductName({ name: item.product_name })}
                            </h3>
                            <ChangeIndicator change={summary?.weekly_change ?? null} />
                            {discontinued.has(item.product_id) && (
                              <span className="text-xs rounded-full px-2 py-0.5 bg-muted text-muted-foreground">
                                Produto descontinuado
                              </span>
                            )}
                          </div>
                          {item.product_category && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {item.product_category}
                            </p>
                          )}
                          {/* Price context: avg across chains */}
                          {chains.length > 1 &&
                            (() => {
                              const ctx = buildPriceContext(null, chains.length);
                              const badge = getPriceContextBadgeProps({
                                ...ctx,
                                type: 'brand_avg',
                                inlineLabel: `Média em ${chains.length} redes`,
                                tooltip: `Preço médio coletado em ${chains.length} redes`,
                              });
                              return badge ? (
                                <span
                                  className={badge.className}
                                  title={`Preço médio coletado em ${chains.length} redes`}
                                >
                                  {badge.text}
                                </span>
                              ) : null;
                            })()}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => (isEditing ? setAlertEdit(null) : openAlertEdit(item))}
                            className={`p-1.5 rounded-md transition-all duration-150 ${
                              hasAlert
                                ? 'text-primary bg-primary/10 hover:bg-primary/20'
                                : 'text-muted-foreground hover:text-primary hover:bg-primary/10'
                            }`}
                            title={
                              hasAlert ? 'Editar alerta de preço' : 'Configurar alerta de preço'
                            }
                          >
                            {hasAlert ? <Bell size={13} /> : <BellOff size={13} />}
                          </button>
                          <Link
                            href={`/product-price-detail?id=${item.product_id}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all duration-150"
                            title="Ver detalhes"
                          >
                            <ExternalLink size={13} />
                          </Link>
                          <button
                            onClick={() => handleRemove(item.product_id)}
                            disabled={removing === item.product_id}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-danger hover:bg-danger/10 transition-all duration-150 disabled:opacity-50"
                            title="Remover da lista"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Alert config panel (inline) */}
                      {isEditing && (
                        <div className="px-5 py-3 border-b border-border bg-muted/30">
                          <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                            <Bell size={11} className="text-primary" />
                            Configurar Alerta de Preço
                          </p>
                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <div>
                              <label
                                htmlFor="watchlist-preco-minimo-r"
                                className="text-xs text-muted-foreground block mb-1"
                              >
                                Preço mínimo (R$)
                              </label>
                              <input
                                id="watchlist-preco-minimo-r"
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="ex: 4,50"
                                value={alertEdit.minVal}
                                onChange={(e) =>
                                  setAlertEdit((prev) =>
                                    prev ? { ...prev, minVal: e.target.value } : prev
                                  )
                                }
                                className="w-full text-xs px-2.5 py-1.5 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Alerta quando preço ≤ este valor
                              </p>
                            </div>
                            <div>
                              <label
                                htmlFor="watchlist-preco-maximo-r"
                                className="text-xs text-muted-foreground block mb-1"
                              >
                                Preço máximo (R$)
                              </label>
                              <input
                                id="watchlist-preco-maximo-r"
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="ex: 8,90"
                                value={alertEdit.maxVal}
                                onChange={(e) =>
                                  setAlertEdit((prev) =>
                                    prev ? { ...prev, maxVal: e.target.value } : prev
                                  )
                                }
                                className="w-full text-xs px-2.5 py-1.5 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Alerta quando preço ≥ este valor
                              </p>
                            </div>
                          </div>
                          {alertError && (
                            <p role="alert" className="text-xs text-danger mb-2">
                              {alertError}
                            </p>
                          )}
                          <div className="flex items-center gap-2">
                            <button
                              onClick={saveAlert}
                              disabled={savingAlert === item.product_id}
                              className="btn-primary text-xs py-1 px-3 h-7 disabled:opacity-50"
                            >
                              <Check size={11} />
                              {savingAlert === item.product_id ? 'Salvando…' : 'Salvar'}
                            </button>
                            <button
                              onClick={() => setAlertEdit(null)}
                              className="btn-ghost text-xs py-1 px-3 h-7"
                            >
                              <X size={11} />
                              Cancelar
                            </button>
                            {hasAlert && (
                              <button
                                onClick={async () => {
                                  setSavingAlert(item.product_id);
                                  const removed = await updateWatchlistAlert(
                                    item.product_id,
                                    null,
                                    null
                                  );
                                  if (removed) {
                                    setItems((prev) =>
                                      prev.map((i) =>
                                        i.product_id === item.product_id
                                          ? {
                                              ...i,
                                              alert_min: null,
                                              alert_max: null,
                                              alert_triggered: false,
                                            }
                                          : i
                                      )
                                    );
                                    setAlertEdit(null);
                                  } else {
                                    setAlertError(
                                      'Não foi possível remover o alerta. Tente novamente.'
                                    );
                                  }
                                  setSavingAlert(null);
                                }}
                                disabled={savingAlert === item.product_id}
                                className="btn-ghost text-xs py-1 px-3 h-7 text-danger hover:bg-danger/10 ml-auto disabled:opacity-50"
                              >
                                Remover alerta
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Active alert summary (when not editing) */}
                      {!isEditing && hasAlert && (
                        <div className="px-5 py-2 border-b border-border bg-primary/5 flex items-center gap-3 flex-wrap">
                          <Bell size={11} className="text-primary shrink-0" />
                          {item.alert_min != null && (
                            <span className="text-xs text-success font-medium tabular-nums">
                              Mín: {formatPrice(item.alert_min)}
                            </span>
                          )}
                          {item.alert_min != null && item.alert_max != null && (
                            <span className="text-xs text-muted-foreground">·</span>
                          )}
                          {item.alert_max != null && (
                            <span className="text-xs text-danger font-medium tabular-nums">
                              Máx: {formatPrice(item.alert_max)}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Price summary */}
                      <div className="px-5 py-3 border-b border-border flex items-center gap-4">
                        <div>
                          <p className="text-xs text-muted-foreground metric-label">
                            Média entre {summary?.chain_count ?? 0} rede
                            {(summary?.chain_count ?? 0) === 1 ? '' : 's'}
                          </p>
                          <p className="text-lg font-bold tabular-nums text-foreground">
                            {formatPrice(summary?.avg_price ?? null)}
                          </p>
                        </div>
                        {minPrice != null && (
                          <>
                            <div className="w-px h-8 bg-border" />
                            <div>
                              <p className="text-xs text-muted-foreground metric-label">Menor</p>
                              <p className="text-base font-bold tabular-nums text-success">
                                {formatPrice(minPrice)}
                              </p>
                            </div>
                            <div className="w-px h-8 bg-border" />
                            <div>
                              <p className="text-xs text-muted-foreground metric-label">Maior</p>
                              <p className="text-base font-bold tabular-nums text-danger">
                                {formatPrice(maxPrice)}
                              </p>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Chain prices */}
                      <div className="px-5 py-3 flex-1">
                        {chains.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic">
                            Sem preço atual: nenhuma rede com este produto em estoque nos últimos 14
                            dias.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {chains.slice(0, 5).map((c) => {
                              const isCheapest =
                                minPrice !== null && c.price === minPrice && chains.length > 1;
                              const isExpensive =
                                maxPrice !== null && c.price === maxPrice && chains.length > 1;
                              return (
                                <div
                                  key={c.chain_name}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <div
                                      className="w-2 h-2 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: c.color ?? '#6B7280' }}
                                    />
                                    <span className="text-xs text-muted-foreground truncate">
                                      {c.chain_name}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span
                                      className={`text-xs font-semibold tabular-nums ${
                                        isCheapest
                                          ? 'text-success'
                                          : isExpensive
                                            ? 'text-danger'
                                            : 'text-foreground'
                                      }`}
                                      title={`${buildFullProductName({ name: item.product_name })} — ${c.chain_name}: R$ ${c.price.toFixed(2)}`}
                                    >
                                      {formatPrice(c.price)}
                                    </span>
                                    {isCheapest && (
                                      <span className="text-[9px] text-success font-bold">↓</span>
                                    )}
                                    {isExpensive && (
                                      <span className="text-[9px] text-danger font-bold">↑</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            {chains.length > 5 && (
                              <p className="text-[10px] text-muted-foreground pt-1">
                                + {chains.length - 5} rede{chains.length - 5 === 1 ? '' : 's'} mais
                                cara{chains.length - 5 === 1 ? '' : 's'} (a maior está em “Maior”
                                acima)
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Footer */}
                      <div className="px-5 py-2.5 border-t border-border bg-muted/30 flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Adicionado em{' '}
                          {new Date(item.added_at).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                          })}
                        </span>
                        {item.product_ean && (
                          <span className="text-xs font-mono text-muted-foreground">
                            EAN {item.product_ean}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
