'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  ArrowRight,
  AlertTriangle,
  Zap,
  TrendingUp,
  Minus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchWatchlist,
  fetchWatchlistPriceSummaries,
  type WatchlistItem,
} from '@/lib/services/dbService';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

type AnomalySeverity = 'critical' | 'high' | 'medium' | 'low';
type AnomalyStatus = 'open' | 'reviewed' | 'confirmed' | 'dismissed';

interface AnomalyInfo {
  severity: AnomalySeverity;
  anomaly_status: AnomalyStatus;
  pct_deviation: number;
}

interface EnrichedItem extends WatchlistItem {
  current_price: number | null;
  latestAnomaly: AnomalyInfo | null;
}

const SEVERITY_CONFIG: Record<
  AnomalySeverity,
  { icon: React.ReactNode; badge: string; label: string }
> = {
  critical: {
    icon: <Zap size={11} />,
    badge: 'bg-danger/10 text-danger border border-danger/20',
    label: 'Crítica',
  },
  high: {
    icon: <AlertTriangle size={11} />,
    badge: 'bg-orange-500/10 text-orange-500 border border-orange-500/20',
    label: 'Alta',
  },
  medium: {
    icon: <TrendingUp size={11} />,
    badge: 'bg-warning/10 text-warning border border-warning/20',
    label: 'Média',
  },
  low: {
    icon: <Minus size={11} />,
    badge: 'bg-muted text-muted-foreground border border-border',
    label: 'Baixa',
  },
};

const STATUS_CONFIG: Record<AnomalyStatus, { icon: React.ReactNode }> = {
  open: { icon: <AlertCircle size={10} className="text-danger" /> },
  reviewed: { icon: <AlertCircle size={10} className="text-primary" /> },
  confirmed: { icon: <CheckCircle2 size={10} className="text-success" /> },
  dismissed: { icon: <Minus size={10} className="text-muted-foreground" /> },
};

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function WatchlistWidget() {
  const { user } = useAuth();
  const [items, setItems] = useState<EnrichedItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    async function load() {
      try {
        const supabase = createClient();
        const watchlist = await fetchWatchlist();
        if (!watchlist || watchlist.length === 0) {
          setItems([]);
          setLoading(false);
          return;
        }

        const top = watchlist.slice(0, 6);
        const productIds = top.map((w) => w.product_id);

        // Preço atual = média das redes com preço válido (em estoque, recente); null = sem preço atual
        const summaries = await fetchWatchlistPriceSummaries(productIds);

        // Fetch latest anomaly per product (open/reviewed only for relevance)
        const { data: anomalies } = await supabase
          .from('anomaly_detections')
          .select('product_id, severity, anomaly_status, pct_deviation, detected_at')
          .neq('detection_method', 'demo_seed')
          .in('product_id', productIds)
          .in('anomaly_status', ['open', 'reviewed', 'confirmed'])
          .order('detected_at', { ascending: false });

        // Build lookup maps

        const anomalyMap: Record<string, AnomalyInfo> = {};
        (anomalies ?? []).forEach(
          (a: {
            product_id: string;
            severity: AnomalySeverity;
            anomaly_status: AnomalyStatus;
            pct_deviation: number;
          }) => {
            if (!anomalyMap[a.product_id]) {
              anomalyMap[a.product_id] = {
                severity: a.severity,
                anomaly_status: a.anomaly_status,
                pct_deviation: a.pct_deviation,
              };
            }
          }
        );

        const enriched: EnrichedItem[] = top.map((w) => ({
          ...w,
          current_price: summaries[w.product_id]?.avg_price ?? null,
          latestAnomaly: anomalyMap[w.product_id] ?? null,
        }));

        setItems(enriched);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [user]);

  if (!user) return null;

  return (
    <div className="card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Bookmark size={16} className="text-primary" />
          <h2 className="section-header">Lista de Observação</h2>
          {items.length > 0 && <span className="badge-info text-xs">{items.length}</span>}
        </div>
        <Link
          href="/monitorar-produtos"
          className="flex items-center gap-1 text-xs text-primary hover:underline font-medium"
        >
          Ver todos
          <ArrowRight size={12} />
        </Link>
      </div>

      <div className="divide-y divide-border">
        {loading ? (
          <div className="px-5 py-4 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between animate-pulse">
                <div className="h-3 bg-muted rounded w-2/5" />
                <div className="h-3 bg-muted rounded w-16" />
                <div className="h-5 bg-muted rounded w-14" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <Bookmark size={24} className="text-muted-foreground mx-auto mb-2 opacity-40" />
            <p className="text-xs text-muted-foreground">
              Nenhum produto salvo.{' '}
              <Link href="/busca" className="text-primary hover:underline">
                Buscar produtos
              </Link>
            </p>
          </div>
        ) : (
          items.map((item) => {
            const anomaly = item.latestAnomaly;
            const sevCfg = anomaly ? SEVERITY_CONFIG[anomaly.severity] : null;
            const staCfg = anomaly ? STATUS_CONFIG[anomaly.anomaly_status] : null;

            return (
              <div
                key={item.id}
                className="px-5 py-3 flex items-center gap-3 hover:bg-muted/30 transition-colors duration-150"
              >
                {/* Product name + category */}
                <div className="flex-1 min-w-0">
                  <Link
                    href={`/product-price-detail?id=${item.product_id}`}
                    className="text-sm font-medium text-foreground hover:text-primary transition-colors duration-150 truncate block"
                  >
                    {item.product_name}
                  </Link>
                  {item.product_category && (
                    <p className="text-xs text-muted-foreground truncate">
                      {item.product_category}
                    </p>
                  )}
                </div>

                {/* Current price */}
                <div className="shrink-0 text-right">
                  {item.current_price != null ? (
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      {fmt(item.current_price)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>

                {/* Anomaly badge */}
                <div className="shrink-0 w-24 flex justify-end">
                  {anomaly && sevCfg && staCfg ? (
                    <Link
                      href="/anomalias"
                      title={`${sevCfg.label} · ${anomaly.pct_deviation > 0 ? '+' : ''}${anomaly.pct_deviation.toFixed(1)}%`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sevCfg.badge}`}
                    >
                      {staCfg.icon}
                      {sevCfg.icon}
                      <span>{sevCfg.label}</span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs text-muted-foreground bg-muted border border-border">
                      <CheckCircle2 size={10} />
                      Normal
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {items.length > 0 && (
        <div className="px-5 py-3 border-t border-border bg-muted/30">
          <Link
            href="/monitorar-produtos"
            className="flex items-center justify-center gap-1.5 text-xs text-primary font-medium hover:underline"
          >
            <Bookmark size={12} />
            Gerenciar lista completa
          </Link>
        </div>
      )}
    </div>
  );
}
