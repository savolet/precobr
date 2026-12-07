'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { BellRing, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { fetchThresholdAlerts, dismissThresholdAlert } from '@/lib/services/dbService';

interface ThresholdAlert {
  id: string;
  product_name: string;
  chain_name: string | null;
  old_price: number | null;
  new_price: number;
  change_pct: number | null;
  change_brl: number | null;
  threshold_type: string;
  threshold_value: number;
  dismissed: boolean;
  triggered_at: string;
}

export default function NotificationsBell() {
  const [alerts, setAlerts] = useState<ThresholdAlert[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      try {
        const data = await fetchThresholdAlerts(false);
        if (data) {
          setAlerts((data as ThresholdAlert[]).filter((a) => !a.dismissed));
        }
      } catch (err) {
        console.error('[NotificationsBell] failed to load alerts:', err);
      } finally {
        setLoaded(true);
      }
    }
    load();
    // Poll every 60s, but not while the tab is hidden (saves requests), and refresh when it becomes visible again.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  async function handleDismiss(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    await dismissThresholdAlert(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }

  const count = alerts.length;

  return (
    <div className="relative" ref={panelRef}>
      <button
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        aria-label="Alertas de preço"
      >
        <BellRing size={18} />
        {loaded && count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-danger text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-danger" />
              <span className="text-sm font-semibold text-foreground">Alertas de Preço</span>
              {count > 0 && (
                <span className="text-xs bg-danger/10 text-danger px-1.5 py-0.5 rounded-full font-semibold">
                  {count}
                </span>
              )}
            </div>
            <button
              onClick={() => setOpen(false)}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={14} />
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto scrollbar-thin">
            {alerts.length === 0 ? (
              <div className="p-6 text-center">
                <CheckCircle2 size={24} className="text-success mx-auto mb-2 opacity-60" />
                <p className="text-xs text-muted-foreground">Nenhum alerta pendente</p>
              </div>
            ) : (
              alerts.slice(0, 10).map((a) => (
                <div
                  key={a.id}
                  className="flex items-start gap-3 px-4 py-3 border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                >
                  <div className="w-7 h-7 rounded-lg bg-danger/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <AlertTriangle size={13} className="text-danger" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {a.product_name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {a.old_price !== null && (
                        <span className="text-xs text-muted-foreground">
                          R$ {Number(a.old_price).toFixed(2)} →
                        </span>
                      )}
                      <span className="text-xs text-danger font-semibold">
                        R$ {Number(a.new_price).toFixed(2)}
                      </span>
                      {a.change_pct !== null && (
                        <span className="text-xs bg-danger/10 text-danger px-1.5 py-0.5 rounded-full">
                          +{Number(a.change_pct).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {a.chain_name && (
                      <p className="text-xs text-muted-foreground mt-0.5">{a.chain_name}</p>
                    )}
                  </div>
                  <button
                    onClick={(e) => handleDismiss(a.id, e)}
                    className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 mt-0.5"
                    title="Dispensar"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-border bg-muted/30">
            <Link
              href="/alertas-preco"
              onClick={() => setOpen(false)}
              className="text-xs text-primary hover:underline font-medium"
            >
              Ver todos os alertas e configurações →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
