'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Package, Tag, Barcode, Calendar, RefreshCw, Hash } from 'lucide-react';
import { fetchProductById, type ProductDetail } from '@/lib/services/dbService';

export default function ProductCatalogInfo() {
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchProductById(productId)
      .then((data) => {
        setProduct(data);
        setLoading(false);
      })
      .catch((e) => {
        console.error('[ProductCatalogInfo] load failed:', e);
        setLoading(false);
      });
  }, [productId]);

  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Carregando" className="card p-5">
        <div className="h-5 w-40 bg-muted animate-pulse rounded mb-4" />
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="card p-5">
        <h2 className="section-header mb-4">Informações do Produto</h2>
        <p className="text-sm text-muted-foreground">Produto não encontrado.</p>
      </div>
    );
  }

  const discoveredAt = product.discovered_at
    ? new Date(product.discovered_at).toLocaleDateString('pt-BR')
    : '—';
  const lastUpdated = product.last_updated
    ? `${new Date(product.last_updated).toLocaleDateString('pt-BR')} às ${new Date(product.last_updated).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : '—';

  const catalogFields = [
    { id: 'cf-name', icon: <Package size={14} />, label: 'Nome Completo', value: product.name },
    { id: 'cf-brand', icon: <Tag size={14} />, label: 'Marca', value: product.brand ?? '—' },
    { id: 'cf-ean', icon: <Barcode size={14} />, label: 'EAN / GTIN', value: product.ean ?? '—' },
    {
      id: 'cf-category',
      icon: <Hash size={14} />,
      label: 'Categoria',
      value: [product.category, product.subcategory].filter(Boolean).join(' › ') || '—',
    },
    { id: 'cf-unit', icon: <Package size={14} />, label: 'Unidade', value: product.unit ?? '—' },
    {
      id: 'cf-discovered',
      icon: <Calendar size={14} />,
      label: 'Descoberto em',
      value: discoveredAt,
    },
    {
      id: 'cf-scans',
      icon: <RefreshCw size={14} />,
      label: product.id.startsWith('cat-') ? 'Dias com preço coletado' : 'Total de varreduras',
      value: product.id.startsWith('cat-')
        ? `${product.scan_count.toLocaleString('pt-BR')} dias`
        : `${product.scan_count.toLocaleString('pt-BR')} varreduras`,
    },
    {
      id: 'cf-lastscan',
      icon: <RefreshCw size={14} />,
      label: 'Última atualização',
      value: lastUpdated,
    },
  ];

  return (
    <div className="card p-5">
      <h2 className="section-header mb-4">Informações do Produto</h2>

      <div className="flex flex-col gap-3">
        {catalogFields.map((field) => (
          <div key={field.id} className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-md bg-muted flex items-center justify-center flex-shrink-0 mt-0.5 text-muted-foreground">
              {field.icon}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{field.label}</p>
              <p className="text-sm font-semibold text-foreground mt-0.5 break-all">
                {field.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {product.product_status === 'new' && (
        <div className="mt-4 p-3 rounded-lg bg-info/5 border border-info/20">
          <p className="text-xs font-semibold text-info">Produto auto-descoberto</p>
          <p className="text-xs text-muted-foreground mt-1">
            Este produto foi identificado automaticamente durante a varredura e adicionado ao
            catálogo sem intervenção manual.
          </p>
        </div>
      )}

      {product.category && (
        <div className="mt-3 p-3 rounded-lg bg-warning/5 border border-warning/20">
          <p className="text-xs font-semibold text-warning">Contexto da categoria</p>
          <p className="text-xs text-muted-foreground mt-1">
            Categoria: <span className="font-semibold text-foreground">{product.category}</span>
            {product.monthly_change != null && (
              <>
                {' '}
                · Variação mensal:{' '}
                <span
                  className={`font-semibold ${Number(product.monthly_change) > 0 ? 'text-warning' : 'text-success'}`}
                >
                  {Number(product.monthly_change) >= 0 ? '+' : ''}
                  {Number(product.monthly_change).toFixed(1)}%
                </span>
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
