'use client';

import React, { useEffect, useState } from 'react';
import { Clock, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface ChainFreshness {
  id: string;
  name: string;
  shortName: string;
  color: string;
  lastScan: Date | null;
  hoursAgo: number | null;
  status: 'fresh' | 'stale' | 'critical' | 'unknown';
  productsScanned: number;
  enabled: boolean;
}

interface DataFreshnessGridProps {
  selectedChain: string | null;
  onChainSelect: (chain: string | null) => void;
}

function freshnessStatus(hoursAgo: number | null): ChainFreshness['status'] {
  if (hoursAgo === null) return 'unknown';
  if (hoursAgo <= 48) return 'fresh';
  if (hoursAgo <= 168) return 'stale';
  return 'critical';
}

function freshnessLabel(hoursAgo: number | null): string {
  if (hoursAgo === null) return 'Nunca';
  if (hoursAgo < 1) return '< 1h';
  if (hoursAgo < 24) return `${Math.floor(hoursAgo)}h atrás`;
  const days = Math.floor(hoursAgo / 24);
  return `${days}d atrás`;
}

const STATUS_CONFIG = {
  fresh: {
    icon: <CheckCircle2 size={12} />,
    label: 'Atualizado',
    color: 'text-success',
    bg: 'bg-success/10',
    border: 'border-success/20',
  },
  stale: {
    icon: <AlertTriangle size={12} />,
    label: 'Desatualizado',
    color: 'text-warning',
    bg: 'bg-warning/10',
    border: 'border-warning/20',
  },
  critical: {
    icon: <XCircle size={12} />,
    label: 'Crítico',
    color: 'text-danger',
    bg: 'bg-danger/10',
    border: 'border-danger/20',
  },
  unknown: {
    icon: <Clock size={12} />,
    label: 'Desconhecido',
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    border: 'border-border',
  },
};

export default function DataFreshnessGrid({
  selectedChain,
  onChainSelect,
}: DataFreshnessGridProps) {
  const [chains, setChains] = useState<ChainFreshness[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const supabase = createClient();

        const { data: chainsData, error: chainsErr } = await supabase
          .from('supermarket_chains')
          .select('id, name, short_name, color, enabled, last_scan, stores')
          .order('stores', { ascending: false });
        if (chainsErr) throw new Error(chainsErr.message);

        // Latest successful scan per chain (real scan results only)
        const { data: results, error: resultsErr } = await supabase
          .from('scan_chain_results')
          .select('chain_id, finished_at, result_status, prices_saved')
          .in('result_status', ['success', 'warning'])
          .order('finished_at', { ascending: false })
          .limit(5000);
        if (resultsErr) throw new Error(resultsErr.message);

        const lastResultByChain: Record<string, string> = {};
        for (const r of results ?? []) {
          if (r.finished_at && !lastResultByChain[r.chain_id] && Number(r.prices_saved ?? 0) > 0) {
            lastResultByChain[r.chain_id] = r.finished_at as string;
          }
        }

        // Distinct products per chain from chain_prices (paginated)
        const productsByChain: Record<string, Set<string>> = {};
        const lastPriceByChain: Record<string, string> = {};
        const pageSize = 1000;
        for (let from = 0; from < 20000; from += pageSize) {
          const { data: page, error: pageErr } = await supabase
            .from('chain_prices')
            .select('chain_id, product_id, scanned_at')
            .eq('in_stock', true)
            .range(from, from + pageSize - 1);
          if (pageErr) throw new Error(pageErr.message);
          for (const cp of page ?? []) {
            if (!productsByChain[cp.chain_id]) productsByChain[cp.chain_id] = new Set();
            productsByChain[cp.chain_id].add(cp.product_id);
            if (
              cp.scanned_at &&
              (!lastPriceByChain[cp.chain_id] || cp.scanned_at > lastPriceByChain[cp.chain_id])
            ) {
              lastPriceByChain[cp.chain_id] = cp.scanned_at as string;
            }
          }
          if (!page || page.length < pageSize) break;
        }

        const result: ChainFreshness[] = (chainsData ?? []).map((c) => {
          const candidates = [lastResultByChain[c.id], lastPriceByChain[c.id], c.last_scan].filter(
            Boolean
          ) as string[];
          const latestIso = candidates.length > 0 ? candidates.sort().reverse()[0] : null;
          const lastScan = latestIso ? new Date(latestIso) : null;
          const hoursAgo = lastScan ? (Date.now() - lastScan.getTime()) / 3600000 : null;
          return {
            id: c.id,
            name: c.name,
            shortName: c.short_name || c.name,
            color: c.color || '#6b7280',
            lastScan,
            hoursAgo,
            status: freshnessStatus(hoursAgo),
            productsScanned: productsByChain[c.id]?.size ?? 0,
            enabled: c.enabled ?? true,
          };
        });
        setChains(result);
      } catch (e: unknown) {
        setChains([]);
        setLoadError(e instanceof Error ? e.message : 'Erro ao carregar frescor dos dados.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const summary = {
    fresh: chains.filter((c) => c.status === 'fresh').length,
    stale: chains.filter((c) => c.status === 'stale').length,
    critical: chains.filter((c) => c.status === 'critical').length,
    unknown: chains.filter((c) => c.status === 'unknown').length,
  };

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-bold text-foreground">Frescor dos Dados por Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Tempo desde a última varredura bem-sucedida
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="flex items-center gap-1 text-success">
            <CheckCircle2 size={10} />
            {summary.fresh}
          </span>
          <span className="flex items-center gap-1 text-warning">
            <AlertTriangle size={10} />
            {summary.stale}
          </span>
          <span className="flex items-center gap-1 text-danger">
            <XCircle size={10} />
            {summary.critical}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="animate-pulse rounded-xl border border-border p-3 space-y-2">
              <div className="h-3 bg-muted rounded w-2/3" />
              <div className="h-5 bg-muted rounded w-1/2" />
              <div className="h-2 bg-muted rounded w-full" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <XCircle size={24} className="text-danger mb-2" />
          <p className="text-sm font-medium text-foreground">Erro ao carregar frescor dos dados</p>
          <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
        </div>
      ) : chains.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-8">Nenhuma rede cadastrada.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {chains.map((c) => {
            const cfg = STATUS_CONFIG[c.status];
            const isSelected = selectedChain === c.name;
            return (
              <button
                key={c.id}
                onClick={() => onChainSelect(isSelected ? null : c.name)}
                className={`text-left rounded-xl border p-3 transition-all hover:shadow-sm ${cfg.border} ${cfg.bg} ${
                  isSelected ? 'ring-2 ring-primary ring-offset-1' : ''
                } ${!c.enabled ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-foreground truncate">{c.shortName}</span>
                  <span className={`${cfg.color}`}>{cfg.icon}</span>
                </div>
                <p className={`text-base font-bold tabular-nums ${cfg.color}`}>
                  {freshnessLabel(c.hoursAgo)}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {c.productsScanned.toLocaleString('pt-BR')} produtos
                </p>
                <div className="mt-2">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}
                  >
                    {cfg.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
