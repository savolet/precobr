'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

export interface ScanEvent {
  scanRunId?: string;
  priceChanges?: number;
  newProducts?: number;
  productsFound?: number;
  avgInflation?: number;
  runStatus?: string;
  triggeredBy: 'scan_run' | 'inflation_metrics' | 'chain_prices' | 'products';
  at: Date;
}

const POLL_INTERVAL_MS = 20000;

/**
 * Keeps screens in sync with scan results.
 *
 * Fast path: Supabase Realtime on scan_runs / inflation_metrics / chain_prices / products.
 * Fallback: a light poll of the latest scan_runs row (every 20s and whenever the tab becomes
 * visible again) so screens still refresh when Realtime is not enabled for the tables.
 *
 * Returns `refreshKey` (increments whenever new data arrives), `lastScanAt` and `lastScanEvent`.
 */
export function useRealtimeScanRefresh() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastScanAt, setLastScanAt] = useState<Date | null>(null);
  const [lastScanEvent, setLastScanEvent] = useState<ScanEvent | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const signatureRef = useRef<string | null>(null);

  const triggerRefresh = useCallback((event: ScanEvent) => {
    setRefreshKey((k) => k + 1);
    setLastScanAt(event.at);
    setLastScanEvent(event);
  }, []);

  const manualRefresh = useCallback(() => {
    // Bypass the 20s poll/debounce: bump refreshKey right away so all widgets re-fetch.
    signatureRef.current = null;
    triggerRefresh({ triggeredBy: 'scan_run', at: new Date() });
  }, [triggerRefresh]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    // Debounce bursts (a scan writes hundreds of chain_prices rows)
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const queueRefresh = (event: ScanEvent) => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        if (!cancelled) triggerRefresh(event);
      }, 1200);
    };

    const channel = supabase
      .channel(`scan-refresh-channel-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scan_runs' },
        (payload) => {
          const row = payload.new as {
            id?: string;
            price_changes?: number;
            new_products?: number;
            products_found?: number;
            avg_inflation?: number;
            run_status?: string;
          };
          queueRefresh({
            scanRunId: row.id,
            priceChanges: row.price_changes,
            newProducts: row.new_products,
            productsFound: row.products_found,
            avgInflation: row.avg_inflation,
            runStatus: row.run_status,
            triggeredBy: 'scan_run',
            at: new Date(),
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scan_runs' },
        (payload) => {
          const row = payload.new as {
            id?: string;
            price_changes?: number;
            new_products?: number;
            products_found?: number;
            avg_inflation?: number;
            run_status?: string;
          };
          if (
            row.run_status === 'completed' ||
            row.run_status === 'partial' ||
            row.run_status === 'failed'
          ) {
            queueRefresh({
              scanRunId: row.id,
              priceChanges: row.price_changes,
              newProducts: row.new_products,
              productsFound: row.products_found,
              avgInflation: row.avg_inflation,
              runStatus: row.run_status,
              triggeredBy: 'scan_run',
              at: new Date(),
            });
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inflation_metrics' }, () => {
        queueRefresh({ triggeredBy: 'inflation_metrics', at: new Date() });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chain_prices' }, () => {
        queueRefresh({ triggeredBy: 'chain_prices', at: new Date() });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'products' }, () => {
        queueRefresh({ triggeredBy: 'products', at: new Date() });
      })
      .subscribe((status, err) => {
        if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && err) {
          console.warn('Realtime channel error (non-fatal):', err);
        }
      });

    channelRef.current = channel;

    // Polling fallback: compares a signature of the latest scan state
    const poll = async () => {
      try {
        const [runRes, priceRes] = await Promise.all([
          supabase
            .from('scan_runs')
            .select('id, run_status, products_found, price_changes, avg_inflation')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('chain_prices')
            .select('scanned_at')
            .order('scanned_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (cancelled) return;
        const run = runRes.data as {
          id: string;
          run_status: string;
          products_found: number;
          price_changes: number;
          avg_inflation: number | null;
        } | null;
        const lastPrice = (priceRes.data as { scanned_at: string } | null)?.scanned_at ?? '';
        const signature = `${run?.id ?? ''}|${run?.run_status ?? ''}|${run?.products_found ?? ''}|${lastPrice}`;
        if (signatureRef.current === null) {
          signatureRef.current = signature;
          return;
        }
        if (signature !== signatureRef.current) {
          signatureRef.current = signature;
          triggerRefresh({
            scanRunId: run?.id,
            priceChanges: run?.price_changes,
            productsFound: run?.products_found,
            avgInflation: run?.avg_inflation ?? undefined,
            runStatus: run?.run_status,
            triggeredBy: 'scan_run',
            at: new Date(),
          });
        }
      } catch {
        /* polling is best-effort */
      }
    };

    void poll();
    // Fired by globalScan.ts once the 10 chunks finished and inflation_metrics was refreshed
    const onScanFinished = () => {
      signatureRef.current = null;
      if (debounce) clearTimeout(debounce);
      if (!cancelled) triggerRefresh({ triggeredBy: 'inflation_metrics', at: new Date() });
    };
    window.addEventListener('precobr:scan-finished', onScanFinished);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void poll();
    }, POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      if (debounce) clearTimeout(debounce);
      clearInterval(interval);
      window.removeEventListener('precobr:scan-finished', onScanFinished);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [triggerRefresh]);

  return { refreshKey, lastScanAt, lastScanEvent, manualRefresh };
}
