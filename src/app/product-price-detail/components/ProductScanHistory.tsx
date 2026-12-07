'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, AlertTriangle, TrendingUp, TrendingDown } from 'lucide-react';
import { fetchProductScanHistory, type ProductScanHistoryEntry } from '@/lib/services/dbService';

export default function ProductScanHistory() {
  const searchParams = useSearchParams();
  const productId = searchParams.get('id') ?? 'arroz-tipo1-5kg';

  const [history, setHistory] = useState<ProductScanHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchProductScanHistory(productId, 10)
      .then((data) => {
        setHistory(data ?? []);
        setLoading(false);
      })
      .catch((e) => {
        console.error('[ProductScanHistory] load failed:', e);
        setLoading(false);
      });
  }, [productId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-5 flex flex-col gap-4"
      >
        <div className="h-5 w-40 bg-muted animate-pulse rounded" />
        <div className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="card p-5 flex flex-col gap-4">
        <div>
          <h2 className="section-header">Histórico de Varreduras</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Últimas varreduras deste produto</p>
        </div>
        <div className="flex items-center justify-center h-24 text-muted-foreground text-sm">
          Nenhuma varredura registrada para este produto.
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5 flex flex-col gap-4">
      <div>
        <h2 className="section-header">Histórico de Varreduras</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Últimas {history.length} varreduras deste produto
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {history.map((scan, idx) => {
          const _isFirst = idx === 0;
          const isUp = scan.change != null && scan.change > 0;
          const isDown = scan.change != null && scan.change < 0;
          return (
            <div key={scan.id} className="relative flex gap-3">
              {idx < history.length - 1 && (
                <div className="absolute left-3 top-7 bottom-0 w-px bg-border" />
              )}
              <div className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center z-10 mt-0.5">
                {scan.status === 'completed' ? (
                  <CheckCircle2 size={16} className="text-success" />
                ) : (
                  <AlertTriangle size={16} className="text-warning" />
                )}
              </div>
              <div className="flex-1 min-w-0 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground tabular-nums">
                      {scan.date}
                    </span>
                    {scan.time !== '—' && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {scan.time}
                      </span>
                    )}
                  </div>
                  {scan.change != null && (
                    <div
                      className={`flex items-center gap-1 text-xs font-bold tabular-nums ${
                        isUp ? 'text-danger' : isDown ? 'text-success' : 'text-muted-foreground'
                      }`}
                    >
                      {isUp ? <TrendingUp size={12} /> : isDown ? <TrendingDown size={12} /> : null}
                      {isUp ? '+' : ''}
                      {scan.change.toFixed(1)}%
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-sm font-bold tabular-nums text-foreground">
                    R$ {scan.avgPrice.toFixed(2).replace('.', ',')}
                  </span>
                  {scan.prevAvg != null && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      anterior: R$ {scan.prevAvg.toFixed(2).replace('.', ',')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-xs text-muted-foreground">
                    {scan.chainsFound} redes ·{' '}
                    <span className="font-medium text-foreground">
                      {scan.priceChanges} mudanças
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-3">
        <p className="text-xs text-muted-foreground text-center">
          Mostrando as últimas {history.length} varreduras
        </p>
      </div>
    </div>
  );
}
