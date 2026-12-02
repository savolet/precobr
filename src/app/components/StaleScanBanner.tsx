'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, AlertOctagon } from 'lucide-react';
import { fetchLastSuccessfulScan, type LastSuccessfulScan } from '@/lib/services/dbService';
import Icon from '@/components/ui/AppIcon';

const STALE_AFTER_DAYS = 8;

/**
 * Warns when no successful scan happened in more than 8 days (or ever).
 * Warning color for 8-14 days, danger color beyond that / when no scan ever succeeded.
 */
export default function StaleScanBanner({ refreshKey }: { refreshKey?: number }) {
  const [info, setInfo] = useState<LastSuccessfulScan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLastSuccessfulScan()
      .then((data) => {
        if (cancelled) return;
        setInfo(data);
        setNowMs(Date.now());
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!loaded || !info || nowMs === null) return null;

  const lastMs = info.lastSuccessAt ? Date.parse(info.lastSuccessAt) : null;
  const days = lastMs === null ? null : Math.floor((nowMs - lastMs) / 86_400_000);
  if (days !== null && days <= STALE_AFTER_DAYS) return null;

  const danger = days === null || days > 14;
  const Icon = danger ? AlertOctagon : AlertTriangle;
  const tone = danger
    ? 'bg-danger/5 border-danger/30 text-danger'
    : 'bg-warning/5 border-warning/30 text-warning';
  const lastRunNote =
    info.lastRunStatus && info.lastRunStatus !== 'completed' && info.lastRunStatus !== 'partial'
      ? ` Última tentativa: ${info.lastRunStatus}${info.lastRunReason ? ` — ${info.lastRunReason}` : ''}.`
      : '';

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-xl border mb-5 ${tone}`} role="alert">
      <Icon size={16} className="mt-0.5 flex-shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-semibold">
          {days === null
            ? 'Nenhuma varredura bem-sucedida registrada'
            : `Última varredura há ${days} dias`}
        </p>
        <p className="text-xs text-foreground/70 mt-0.5">
          Os indicadores de inflação só refletem preços reais coletados; sem varreduras recentes
          eles ficam desatualizados.{lastRunNote}
        </p>
      </div>
    </div>
  );
}
