'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { formatSignedPct } from '@/lib/formatPct';
import {
  Zap,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface PriceSpikeAlertsProps {
  selectedStates: string[];
  refreshKey?: number;
}

interface SpikeAlert {
  id: string;
  product_name: string;
  chain_name: string;
  state: string;
  current_price: number;
  previous_price: number;
  pct_change: number;
  detected_at: string;
  severity: 'low' | 'medium' | 'high';
}

interface AnomalyRow {
  id: string;
  detected_at: string;
  current_price: number | string;
  baseline_price: number | string;
  pct_deviation: number | string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  products: { name: string } | { name: string }[] | null;
  supermarket_chains:
    | { name: string; state: string | null }
    | { name: string; state: string | null }[]
    | null;
}

function firstOf<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const SEVERITY_CONFIG = {
  high: {
    label: 'Alta',
    bg: 'bg-destructive/10 text-destructive border-destructive/20',
    dot: 'bg-destructive',
  },
  medium: { label: 'Média', bg: 'bg-warning/10 text-warning border-warning/20', dot: 'bg-warning' },
  low: { label: 'Baixa', bg: 'bg-primary/10 text-primary border-primary/20', dot: 'bg-primary' },
};

export default function PriceSpikeAlerts({ selectedStates, refreshKey }: PriceSpikeAlertsProps) {
  const [spikes, setSpikes] = useState<SpikeAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('anomaly_detections')
        .select(
          'id, detected_at, current_price, baseline_price, pct_deviation, severity, products(name), supermarket_chains(name, state)'
        )
        .neq('detection_method', 'demo_seed')
        .order('detected_at', { ascending: false })
        .limit(200);

      if (error) throw new Error(error.message);

      const rows = (data ?? []) as unknown as AnomalyRow[];
      const mapped: SpikeAlert[] = rows
        .map((d) => {
          const product = firstOf(d.products);
          const chain = firstOf(d.supermarket_chains);
          const pct = Number(d.pct_deviation ?? 0);
          const sev: SpikeAlert['severity'] =
            d.severity === 'high' || d.severity === 'critical'
              ? 'high'
              : d.severity === 'medium'
                ? 'medium'
                : 'low';
          return {
            id: String(d.id),
            product_name: product?.name ?? 'Produto removido',
            chain_name: chain?.name ?? 'Rede removida',
            state: chain?.state ?? '—',
            current_price: Number(d.current_price ?? 0),
            previous_price: Number(d.baseline_price ?? 0),
            pct_change: parseFloat(pct.toFixed(1)),
            detected_at: String(d.detected_at),
            severity: sev,
          };
        })
        .filter((s) => selectedStates.length === 0 || selectedStates.includes(s.state))
        .slice(0, 30);

      setSpikes(mapped);
    } catch (e: unknown) {
      setSpikes([]);
      setLoadError(e instanceof Error ? e.message : 'Erro ao carregar anomalias de preço.');
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }, [selectedStates]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const filtered = filter === 'all' ? spikes : spikes.filter((s) => s.severity === filter);
  const highCount = spikes.filter((s) => s.severity === 'high').length;
  const medCount = spikes.filter((s) => s.severity === 'medium').length;
  const lowCount = spikes.filter((s) => s.severity === 'low').length;

  function formatTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diffH = Math.round((now.getTime() - d.getTime()) / 3600000);
    if (diffH < 1) return 'Agora há pouco';
    if (diffH < 24) return `${diffH}h atrás`;
    return `${Math.floor(diffH / 24)}d atrás`;
  }

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-destructive/10 text-destructive">
            <Zap size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Alertas de Pico de Preço</h3>
            <p className="text-xs text-muted-foreground">
              Variações abruptas detectadas nos estados selecionados
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            title="Atualizar"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            aria-expanded={expanded}
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Summary badges */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            key: 'all',
            label: `Todos (${spikes.length})`,
            cls: 'bg-muted text-foreground border-border',
          },
          { key: 'high', label: `Alta (${highCount})`, cls: SEVERITY_CONFIG.high.bg },
          { key: 'medium', label: `Média (${medCount})`, cls: SEVERITY_CONFIG.medium.bg },
          { key: 'low', label: `Baixa (${lowCount})`, cls: SEVERITY_CONFIG.low.bg },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key as typeof filter)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${f.cls} ${filter === f.key ? 'ring-2 ring-primary/30' : 'opacity-70 hover:opacity-100'}`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground self-center">
          Atualizado:{' '}
          {lastRefresh.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>

      {expanded && (
        <>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <AlertTriangle size={28} className="text-destructive mb-2" />
              <p className="text-sm font-medium text-foreground">Erro ao carregar picos de preço</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 size={28} className="text-success mb-2" />
              <p className="text-sm font-medium text-foreground">Nenhum pico detectado</p>
              <p className="text-xs text-muted-foreground mt-1">
                Não há variações abruptas nos estados selecionados
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {filtered.map((spike) => {
                const sev = SEVERITY_CONFIG[spike.severity];
                return (
                  <div
                    key={spike.id}
                    className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card hover:bg-muted/40 transition-colors"
                  >
                    <div className={`w-2 h-2 rounded-full shrink-0 ${sev.dot}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {spike.product_name}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {spike.state}
                        </span>
                        <span className="text-xs text-muted-foreground truncate">
                          {spike.chain_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="text-xs text-muted-foreground">
                          R$ {spike.previous_price.toFixed(2)} → R$ {spike.current_price.toFixed(2)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatTime(spike.detected_at)}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${sev.bg}`}
                      >
                        <TrendingUp size={10} />
                        {formatSignedPct(Number(spike.pct_change))}
                      </span>
                      <span className={`text-xs px-1.5 py-0.5 rounded border ${sev.bg}`}>
                        {sev.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer note */}
          <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50 border border-border">
            <AlertTriangle size={13} className="text-warning shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Picos reais registrados na tabela de anomalias (desvio de preço em relação ao
              preço-base). Alertas de severidade <strong>Alta</strong> (≥20%) são enviados por email
              automaticamente.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
