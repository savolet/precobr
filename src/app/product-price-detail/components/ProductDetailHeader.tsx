'use client';

import React, { useState, useEffect } from 'react';
import { csvCell } from '@/lib/csv';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Bookmark,
  Share2,
  Download,
  Bell,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  addToWatchlist,
  removeFromWatchlist,
  isInWatchlist,
  fetchProductById,
  fetchChainPricesForProduct,
  fetchProductPriceHistory,
  type ProductDetail,
} from '@/lib/services/dbService';
import { useAuth } from '@/contexts/AuthContext';
import { trackEngagement } from '@/lib/featureEngagement';

export default function ProductDetailHeader() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';
  const region = searchParams.get('region') ?? null;

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [minPrice, setMinPrice] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [cheapestChainName, setCheapestChainName] = useState<string | null>(null);
  const [mostExpensiveChainName, setMostExpensiveChainName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [watchlisted, setWatchlisted] = useState(false);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [alertSet, _setAlertSet] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchProductById(productId), fetchChainPricesForProduct(productId, region)])
      .then(([prod, chainPrices]) => {
        setProduct(prod);
        if (chainPrices && chainPrices.length > 0) {
          const prices = chainPrices.map((r) => r.price);
          const min = Math.min(...prices);
          const max = Math.max(...prices);
          setMinPrice(min);
          setMaxPrice(max);
          setCheapestChainName(chainPrices.find((r) => r.price === min)?.chainName ?? null);
          setMostExpensiveChainName(chainPrices.find((r) => r.price === max)?.chainName ?? null);
        } else if (prod) {
          setMinPrice(prod.min_price);
          setMaxPrice(prod.max_price);
          setCheapestChainName(prod.cheapest_chain);
          setMostExpensiveChainName(prod.most_expensive_chain);
        }
        setLoading(false);
      })
      .catch((e) => {
        console.error('[ProductDetailHeader] load failed:', e);
        setLoading(false);
      });
  }, [productId, region]);

  useEffect(() => {
    if (!user) return;
    isInWatchlist(productId)?.then(setWatchlisted);
  }, [user, productId]);

  const handleWatchlist = async () => {
    if (!user) {
      toast?.error('Faça login para salvar produtos na lista de observação');
      return;
    }
    setWatchlistLoading(true);
    if (watchlisted) {
      await removeFromWatchlist(productId);
      setWatchlisted(false);
      toast?.success('Removido da lista de observação');
    } else {
      await addToWatchlist({
        product_id: productId,
        product_name: product?.name ?? productId,
        product_category: product?.category ?? null,
        product_ean: product?.ean ?? null,
      });
      setWatchlisted(true);
      toast?.success('Adicionado à lista de observação');
      trackEngagement('/product-price-detail', 'feature_click', 'watchlist_add', {
        product_id: productId,
        product_name: product?.name ?? productId,
      });
    }
    setWatchlistLoading(false);
  };

  // No per-product alert backend exists yet: say so instead of pretending an alert was created.
  const handleAlert = () => {
    toast?.info(
      'Alertas por produto ainda não estão disponíveis. Use "Salvar na lista de observação".'
    );
  };

  // Real export: weekly average price per chain for the last 52 weeks, as CSV (opens in Excel).
  const handleExport = async () => {
    try {
      const points = await fetchProductPriceHistory(productId, 52);
      if (!points || points.length === 0) {
        toast?.error('Sem histórico de preços para exportar');
        return;
      }
      const headers = Array.from(new Set(points.flatMap((p) => Object.keys(p))));
      const cell = csvCell;
      const lines = [
        headers.map(cell).join(';'),
        ...points.map((p) => headers.map((h) => cell(p[h])).join(';')),
      ];
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `precobr_historico_${productId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast?.success('Histórico de preços exportado (CSV)');
    } catch (e) {
      console.error('[ProductDetailHeader] export failed:', e);
      toast?.error('Não foi possível exportar o histórico');
    }
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast?.success('Link copiado para a área de transferência');
    } catch {
      toast?.error('Não foi possível copiar o link');
    }
  };

  const avgPrice = product?.avg_price ?? null;
  const spread =
    minPrice != null && maxPrice != null && minPrice > 0
      ? ((maxPrice - minPrice) / minPrice) * 100
      : (product?.price_spread ?? null);
  const spreadBrl = minPrice != null && maxPrice != null ? maxPrice - minPrice : null;

  const productName = product?.name ?? productId;
  const productCategory = product?.category ?? '—';
  const productBrand = product?.brand ?? null;
  const productEan = product?.ean ?? null;
  const discoveredAt = product?.discovered_at
    ? new Date(product.discovered_at).toLocaleDateString('pt-BR')
    : null;

  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Carregando" className="animate-pulse">
        <div className="h-4 w-48 bg-muted rounded mb-4" />
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-xl bg-muted flex-shrink-0" />
          <div className="flex-1">
            <div className="h-7 w-64 bg-muted rounded mb-2" />
            <div className="h-4 w-96 bg-muted rounded mb-3" />
            <div className="flex gap-4">
              <div className="h-12 w-28 bg-muted rounded" />
              <div className="h-12 w-28 bg-muted rounded" />
              <div className="h-12 w-28 bg-muted rounded" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-4">
        <Link href="/" className="hover:text-primary transition-colors duration-150">
          Painel
        </Link>
        <ChevronRight size={12} />
        <span className="hover:text-primary transition-colors duration-150 cursor-pointer">
          {productCategory}
        </span>
        <ChevronRight size={12} />
        <span className="text-foreground font-medium">{productName}</span>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        {/* Left: product identity */}
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
            <span className="text-2xl">🛒</span>
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="page-title">{productName}</h1>
              {product?.product_status === 'flagged' && (
                <span className="badge-danger flex items-center gap-1">
                  <AlertTriangle size={10} />
                  Alerta de Preço
                </span>
              )}
              {product?.product_status === 'new' && (
                <span className="badge-info flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-semibold">
                  Auto-descoberto
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 mt-2 flex-wrap">
              {productBrand && (
                <>
                  <span className="text-sm text-muted-foreground">
                    <span className="font-semibold text-foreground">{productBrand}</span>
                  </span>
                  <span className="text-muted-foreground">·</span>
                </>
              )}
              <span className="text-sm text-muted-foreground">
                {productCategory}
                {product?.subcategory ? ` · ${product.subcategory}` : ''}
              </span>
              {productEan && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-sm font-mono text-muted-foreground tabular-nums">
                    EAN {productEan}
                  </span>
                </>
              )}
              {discoveredAt && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-sm text-muted-foreground">
                    Rastreado desde{' '}
                    <span className="font-semibold text-foreground">{discoveredAt}</span>
                  </span>
                </>
              )}
            </div>

            {/* Price summary */}
            <div className="flex items-center gap-4 mt-3 flex-wrap">
              {avgPrice != null && (
                <div>
                  <p className="text-xs text-muted-foreground metric-label">
                    Média {region && region !== 'Nacional' ? region : 'nacional'}
                  </p>
                  <p className="text-3xl font-bold tabular-nums text-foreground">
                    R$ {avgPrice.toFixed(2).replace('.', ',')}
                  </p>
                </div>
              )}
              {minPrice != null && (
                <>
                  <div className="w-px h-10 bg-border" />
                  <div>
                    <p className="text-xs text-muted-foreground metric-label">Menor preço</p>
                    <p className="text-lg font-bold tabular-nums text-success">
                      R$ {minPrice.toFixed(2).replace('.', ',')}
                    </p>
                    {cheapestChainName && (
                      <p className="text-xs text-muted-foreground">{cheapestChainName}</p>
                    )}
                  </div>
                </>
              )}
              {maxPrice != null && (
                <>
                  <div className="w-px h-10 bg-border" />
                  <div>
                    <p className="text-xs text-muted-foreground metric-label">Maior preço</p>
                    <p className="text-lg font-bold tabular-nums text-danger">
                      R$ {maxPrice.toFixed(2).replace('.', ',')}
                    </p>
                    {mostExpensiveChainName && (
                      <p className="text-xs text-muted-foreground">{mostExpensiveChainName}</p>
                    )}
                  </div>
                </>
              )}
              {spread != null && (
                <>
                  <div className="w-px h-10 bg-border" />
                  <div>
                    <p className="text-xs text-muted-foreground metric-label">Spread</p>
                    <p className="text-lg font-bold tabular-nums text-warning">
                      {spread.toFixed(1)}%
                    </p>
                    {spreadBrl != null && (
                      <p className="text-xs text-muted-foreground">
                        R$ {spreadBrl.toFixed(2).replace('.', ',')} de diferença
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <Link href="/" className="btn-ghost">
            <ChevronLeft size={14} />
            Voltar
          </Link>
          <button
            onClick={handleWatchlist}
            disabled={watchlistLoading}
            className={`p-2 rounded-lg border transition-all duration-150 disabled:opacity-60 ${
              watchlisted
                ? 'bg-primary/10 border-primary/30 text-primary'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
            title={watchlisted ? 'Remover da lista de observação' : 'Salvar na lista de observação'}
          >
            <Bookmark size={16} fill={watchlisted ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={handleAlert}
            className={`p-2 rounded-lg border transition-all duration-150 ${
              alertSet
                ? 'bg-primary/10 border-primary/30 text-primary'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
            title="Alertas por produto: em breve"
          >
            <Bell size={16} fill={alertSet ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={handleExport}
            className="btn-secondary"
            title="Exportar histórico de preços (CSV, abre no Excel)"
          >
            <Download size={14} />
            Exportar
          </button>
          <button
            onClick={handleShare}
            className="btn-ghost"
            title="Compartilhar link deste produto"
          >
            <Share2 size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
