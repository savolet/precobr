'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

export interface RegionalPriceEvent {
  chainId?: string;
  chainName?: string;
  productName?: string;
  state?: string;
  oldPrice?: number;
  newPrice?: number;
  pctChange?: number;
  triggeredBy: 'chain_prices' | 'threshold_alerts' | 'scan_runs';
  at: Date;
}

export interface RegionalAlertFiredEvent {
  alertId?: string;
  label?: string;
  state?: string;
  thresholdValue?: number;
  actualValue?: number;
  at: Date;
}

/**
 * Subscribes to live price changes from regional chain scans via Supabase Realtime.
 *
 * - Listens to INSERT/UPDATE on `chain_prices` (new scan data arriving)
 * - Listens to INSERT on `threshold_alerts` (alert rules firing)
 * - Listens to UPDATE on `scan_runs` (scan completion)
 *
 * Returns:
 *   - `refreshKey`       — increments on every relevant change (use as dependency)
 *   - `lastPriceEvent`   — most recent price change event details
 *   - `lastAlertFired`   — most recent threshold alert that fired
 *   - `liveEventCount`   — total events received since mount
 *   - `isConnected`      — whether the realtime channel is active
 *   - `manualRefresh`    — force a refresh without a DB event
 */
export function useRealtimeRegionalPrices(selectedStates: string[] = []) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastPriceEvent, setLastPriceEvent] = useState<RegionalPriceEvent | null>(null);
  const [lastAlertFired, setLastAlertFired] = useState<RegionalAlertFiredEvent | null>(null);
  const [liveEventCount, setLiveEventCount] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const statesRef = useRef(selectedStates);

  // Keep statesRef in sync without re-subscribing
  useEffect(() => {
    statesRef.current = selectedStates;
  }, [selectedStates]);

  const triggerRefresh = useCallback((event: RegionalPriceEvent) => {
    setRefreshKey((k) => k + 1);
    setLiveEventCount((c) => c + 1);
    setLastPriceEvent(event);
  }, []);

  const manualRefresh = useCallback(() => {
    triggerRefresh({ triggeredBy: 'scan_runs', at: new Date() });
  }, [triggerRefresh]);

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`regional-prices-realtime-${Math.random().toString(36).slice(2, 8)}`)

      // ── New chain price record inserted (scan pushed new data) ──────────────
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chain_prices' },
        (payload) => {
          const row = payload.new as {
            chain_id?: string;
            product_name?: string;
            state?: string;
            price?: number;
          };

          // Only propagate if the event is relevant to selected states (or no filter)
          const states = statesRef.current;
          if (states.length > 0 && row.state && !states.includes(row.state)) return;

          triggerRefresh({
            chainId: row.chain_id,
            productName: row.product_name,
            state: row.state,
            newPrice: row.price,
            triggeredBy: 'chain_prices',
            at: new Date(),
          });
        }
      )

      // ── Chain price updated (price correction / re-scan) ────────────────────
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chain_prices' },
        (payload) => {
          const oldRow = payload.old as { price?: number; state?: string };
          const newRow = payload.new as {
            chain_id?: string;
            product_name?: string;
            state?: string;
            price?: number;
          };

          const states = statesRef.current;
          if (states.length > 0 && newRow.state && !states.includes(newRow.state)) return;

          const oldPrice = oldRow.price ?? 0;
          const newPrice = newRow.price ?? 0;
          const pctChange = oldPrice > 0 ? ((newPrice - oldPrice) / oldPrice) * 100 : 0;

          triggerRefresh({
            chainId: newRow.chain_id,
            productName: newRow.product_name,
            state: newRow.state,
            oldPrice,
            newPrice,
            pctChange,
            triggeredBy: 'chain_prices',
            at: new Date(),
          });
        }
      )

      // ── Threshold alert fired (alert rule matched a price change) ───────────
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'threshold_alerts' },
        (payload) => {
          const row = payload.new as {
            id?: string;
            threshold_id?: string;
            actual_value?: number;
            threshold_value?: number;
          };

          setLastAlertFired({
            alertId: row.threshold_id,
            actualValue: row.actual_value,
            thresholdValue: row.threshold_value,
            at: new Date(),
          });

          // Also bump refreshKey so alert rules panel reloads
          setRefreshKey((k) => k + 1);
          setLiveEventCount((c) => c + 1);
        }
      )

      // ── Scan run completed (regional scan finished, new prices available) ───
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scan_runs' },
        (payload) => {
          const row = payload.new as { run_status?: string };
          if (row.run_status === 'completed' || row.run_status === 'partial') {
            triggerRefresh({ triggeredBy: 'scan_runs', at: new Date() });
          }
        }
      )

      .subscribe((status, err) => {
        if (status === 'SUBSCRIBED') {
          setIsConnected(true);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setIsConnected(false);
          if (err) console.warn('[useRealtimeRegionalPrices] channel error:', err);
        }
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      setIsConnected(false);
    };
  }, [triggerRefresh]);

  return {
    refreshKey,
    lastPriceEvent,
    lastAlertFired,
    liveEventCount,
    isConnected,
    manualRefresh,
  };
}
