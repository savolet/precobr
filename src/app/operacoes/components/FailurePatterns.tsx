'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Wifi, Clock, ShieldAlert, Bug, Server } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';

interface FailurePattern {
  type: string;
  icon: React.ReactNode;
  count: number;
  pct: number;
  color: string;
  bg: string;
  description: string;
}

interface FailurePatternsProps {
  timeRange: '7d' | '30d' | '90d';
  selectedChain: string | null;
}

const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

// Labels for the failure_kind values written by the scan functions (scan_chain_results.failure_kind).
const KIND_META: Record<string, Omit<FailurePattern, 'count' | 'pct'>> = {
  blocked: {
    type: 'Bloqueio da loja',
    icon: <ShieldAlert size={14} />,
    color: 'text-orange-500',
    bg: 'bg-orange-500/10',
    description: 'A loja bloqueou o acesso automatizado (HTTP 403/429)',
  },
  budget: {
    type: 'Tempo do lote esgotado',
    icon: <Clock size={14} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
    description: 'Rede parcialmente processada: o limite de tempo do lote acabou',
  },
  no_match: {
    type: 'Sem correspondência',
    icon: <Bug size={14} />,
    color: 'text-warning',
    bg: 'bg-warning/10',
    description: 'Nenhum produto do catálogo foi encontrado na loja',
  },
  not_configured: {
    type: 'Rede sem catálogo público',
    icon: <Server size={14} />,
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    description: 'Catálogo online não configurado ou não encontrado (HTTP 404)',
  },
  network: {
    type: 'Falha de rede',
    icon: <Wifi size={14} />,
    color: 'text-danger',
    bg: 'bg-danger/10',
    description: 'Conexão, DNS ou erro 5xx da loja',
  },
  timeout: {
    type: 'Timeout',
    icon: <Clock size={14} />,
    color: 'text-danger',
    bg: 'bg-danger/10',
    description: 'A requisição expirou antes de completar',
  },
  save_error: {
    type: 'Erro ao salvar',
    icon: <Server size={14} />,
    color: 'text-danger',
    bg: 'bg-danger/10',
    description: 'Os preços foram lidos, mas houve erro ao gravar no banco',
  },
  other: {
    type: 'Outros',
    icon: <AlertTriangle size={14} />,
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    description: 'Falhas sem categoria registrada',
  },
};

export default function FailurePatterns({ timeRange, selectedChain }: FailurePatternsProps) {
  const [patterns, setPatterns] = useState<FailurePattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const days = RANGE_DAYS[timeRange];
      const since = new Date(Date.now() - days * 86400000).toISOString();

      // Resolve the selected chain (the filter carries the display name) to its id.
      let chainId: string | null = null;
      if (selectedChain) {
        const { data: chains } = await supabase
          .from('supermarket_chains')
          .select('id, name, short_name');
        const match = (chains ?? []).find(
          (c) => c.short_name === selectedChain || c.name === selectedChain
        );
        chainId = match?.id ?? null;
      }

      // Real failure categories: one row per chain per scan in scan_chain_results (failure_kind is set by the scan function).
      let rows: { failure_kind: string | null }[] = [];
      try {
        rows = await fetchAllRows<{ failure_kind: string | null }>((from, to) => {
          let q = supabase
            .from('scan_chain_results')
            .select('failure_kind')
            .neq('result_status', 'success')
            .gte('created_at', since)
            .order('id', { ascending: true })
            .range(from, to);
          if (chainId) q = q.eq('chain_id', chainId);
          return q;
        });
      } catch (err) {
        console.error('[FailurePatterns] failed to load scan_chain_results:', err);
        setPatterns([]);
        setTotal(0);
        setLoading(false);
        return;
      }

      const counts = new Map<string, number>();
      for (const r of rows) {
        const key = r.failure_kind && KIND_META[r.failure_kind] ? r.failure_kind : 'other';
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const totalFailures = rows.length;

      const built: FailurePattern[] = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => {
          const meta = KIND_META[key] ?? KIND_META.other;
          return {
            type: meta.type,
            icon: meta.icon,
            count,
            pct: totalFailures > 0 ? Math.round((count / totalFailures) * 100) : 0,
            color: meta.color,
            bg: meta.bg,
            description: meta.description,
          };
        });

      setTotal(totalFailures);
      setPatterns(built);
      setLoading(false);
    }
    load();
  }, [timeRange, selectedChain]);

  return (
    <div className="card p-5 h-full">
      <div className="mb-4">
        <h2 className="text-sm font-bold text-foreground">Padrões de Falha</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {selectedChain ? `Filtrado: ${selectedChain}` : 'Todas as redes'} · {total} erros no
          período
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="animate-pulse flex gap-3 items-center">
              <div className="w-7 h-7 rounded-lg bg-muted flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-muted rounded w-3/4" />
                <div className="h-2 bg-muted rounded w-full" />
              </div>
              <div className="h-4 bg-muted rounded w-8" />
            </div>
          ))}
        </div>
      ) : patterns.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
          <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center">
            <AlertTriangle size={18} className="text-success" />
          </div>
          <p className="text-sm font-medium text-foreground">Nenhuma falha detectada</p>
          <p className="text-xs text-muted-foreground">
            Todas as varreduras no período foram concluídas com sucesso.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {patterns.map((p) => (
            <div key={p.type} className="group">
              <div className="flex items-center gap-2.5 mb-1">
                <div
                  className={`w-7 h-7 rounded-lg ${p.bg} flex items-center justify-center ${p.color} flex-shrink-0`}
                >
                  {p.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground truncate">{p.type}</span>
                    <span className={`text-xs font-bold tabular-nums flex-shrink-0 ${p.color}`}>
                      {p.pct}%
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{p.description}</p>
                </div>
              </div>
              <div className="ml-9 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    p.color === 'text-danger'
                      ? 'bg-danger'
                      : p.color === 'text-warning'
                        ? 'bg-warning'
                        : p.color === 'text-orange-500'
                          ? 'bg-orange-500'
                          : p.color === 'text-primary'
                            ? 'bg-primary'
                            : 'bg-muted-foreground/40'
                  }`}
                  style={{ width: `${p.pct}%` }}
                />
              </div>
              <p className="ml-9 text-xs text-muted-foreground mt-0.5 tabular-nums">
                {p.count} ocorrências
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
