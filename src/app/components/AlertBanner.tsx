'use client';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, X, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { fetchTopAlerts, type TopAlertInfo } from '@/lib/services/dbService';
import { buildFullProductName } from '@/lib/priceContext';

export default function AlertBanner() {
  const [dismissed, setDismissed] = useState(false);
  const [alertInfo, setAlertInfo] = useState<TopAlertInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTopAlerts()
      .then((data) => {
        setAlertInfo(data);
        setLoading(false);
      })
      .catch(() => {
        setAlertInfo(null);
        setLoading(false);
      });
  }, []);

  if (loading || dismissed) return null;
  if (!alertInfo || alertInfo.count === 0) return null;

  const preview = alertInfo.items
    .filter((i) => i.change_pct != null)
    .slice(0, 4)
    .map((i) => {
      const fullName = buildFullProductName({ name: i.product_name });
      return `${fullName}${i.change_pct != null ? ` ${i.change_pct > 0 ? '+' : ''}${i.change_pct.toFixed(1)}%` : ''}`;
    })
    .join(' · ');

  const remaining = alertInfo.count - Math.min(alertInfo.items.length, 4);

  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-danger/5 border border-danger/20 mb-5 fade-in">
      <div className="w-8 h-8 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0">
        <AlertTriangle size={16} className="text-danger" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-danger">
          {alertInfo.count}{' '}
          {alertInfo.count === 1 ? 'produto com alerta de preço' : 'produtos com alertas de preço'}
        </p>
        {preview && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {preview}
            {remaining > 0 ? ` · e mais ${remaining}` : ''}
          </p>
        )}
      </div>
      <Link
        href="/alertas-disparados"
        className="flex items-center gap-1 text-xs font-semibold text-danger hover:underline flex-shrink-0"
      >
        Ver todos
        <ArrowRight size={12} />
      </Link>
      <button
        onClick={() => setDismissed(true)}
        className="p-1 rounded-md hover:bg-danger/10 transition-colors duration-150 flex-shrink-0 ml-1"
        aria-label="Dispensar alerta"
      >
        <X size={14} className="text-danger/60" />
      </button>
    </div>
  );
}
