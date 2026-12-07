'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TrendingUp, AlertTriangle, CheckCircle, Wallet, RefreshCw } from 'lucide-react';
import { SALARIO_MINIMO } from '@/lib/constants';

interface Snapshot {
  avg_total_cost: number;
  min_total_cost: number;
  max_total_cost: number;
  pct_of_salary: number;
  salary_value: number;
  cheapest_chain_id: string | null;
  snapshot_month: string;
}

interface Props {
  basketId: string;
  salaryTier: number;
  basketType: string;
}

function getStatus(pct: number) {
  if (pct >= 60)
    return { label: 'Crítico', color: 'text-danger', bg: 'bg-danger/10', icon: AlertTriangle };
  if (pct >= 40)
    return { label: 'Elevado', color: 'text-warning', bg: 'bg-warning/10', icon: TrendingUp };
  if (pct >= 25) return { label: 'Moderado', color: 'text-info', bg: 'bg-info/10', icon: Wallet };
  return { label: 'Confortável', color: 'text-success', bg: 'bg-success/10', icon: CheckCircle };
}

export default function BasketCostSummary({ basketId, salaryTier, basketType }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      try {
        const { data, error: err } = await supabase
          .from('salary_basket_monthly_snapshots')
          .select(
            'avg_total_cost, min_total_cost, max_total_cost, pct_of_salary, salary_value, cheapest_chain_id, snapshot_month'
          )
          .eq('basket_id', basketId)
          .order('snapshot_month', { ascending: false })
          .limit(1)
          .single();

        if (err && err.code !== 'PGRST116') throw new Error(err.message);
        setSnapshot(data ?? null);
      } catch (e: unknown) {
        // Mensagem técnica do banco só no console; o usuário vê texto em português.
        console.error('[BasketCostSummary]', e);
        setError('Não foi possível carregar os dados agora. Tente atualizar a página.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [basketId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-5 animate-pulse space-y-3"
      >
        <div className="h-5 bg-muted rounded w-2/3" />
        <div className="h-12 bg-muted rounded" />
        <div className="h-4 bg-muted rounded w-full" />
        <div className="h-4 bg-muted rounded w-3/4" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="card p-5 flex items-center gap-3 text-danger">
        <RefreshCw size={16} />
        <span className="text-sm">{error}</span>
      </div>
    );
  }

  const salary = SALARIO_MINIMO * salaryTier;
  const extPct = basketType === 'cesta' ? 0 : parseInt(basketType.replace('cesta-', ''), 10);
  const multiplier = 1 + extPct / 100;

  // Fallback computed values if no snapshot yet
  const avgCost = snapshot?.avg_total_cost ?? 0;
  const minCost = snapshot?.min_total_cost ?? 0;
  const maxCost = snapshot?.max_total_cost ?? 0;
  const pctSalary = snapshot?.pct_of_salary ?? (avgCost > 0 ? (avgCost / salary) * 100 : 0);
  const remaining = salary - avgCost;

  const status = getStatus(pctSalary);
  const StatusIcon = status.icon;

  const monthLabel = snapshot?.snapshot_month
    ? new Date(snapshot.snapshot_month + 'T12:00:00').toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
      })
    : 'Sem dados';

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
            <Wallet size={15} className="text-accent" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Resumo de Custo</h2>
            <p className="text-xs text-muted-foreground">{monthLabel}</p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Main cost */}
        <div className={`rounded-xl p-4 ${status.bg}`}>
          <div className="flex items-center gap-2 mb-1">
            <StatusIcon size={14} className={status.color} />
            <span className={`text-xs font-semibold ${status.color}`}>{status.label}</span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-foreground">
            {avgCost > 0 ? `R$ ${avgCost.toFixed(2)}` : '—'}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">custo médio da cesta</div>
        </div>

        {/* Salary breakdown */}
        <div className="space-y-2.5">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Salário ({salaryTier} SM)</span>
            <span className="font-semibold tabular-nums text-foreground">
              R$ {salary.toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Comprometido</span>
            <span className={`font-bold tabular-nums ${status.color}`}>
              {pctSalary > 0 ? `${pctSalary.toFixed(1)}%` : '—'}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Sobra estimada</span>
            <span
              className={`font-semibold tabular-nums ${remaining >= 0 ? 'text-success' : 'text-danger'}`}
            >
              {avgCost > 0 ? `R$ ${remaining.toFixed(2)}` : '—'}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        {pctSalary > 0 && (
          <div>
            <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden">
              <div
                className="h-2.5 rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(pctSalary, 100)}%`,
                  backgroundColor:
                    pctSalary >= 60
                      ? '#DC2626'
                      : pctSalary >= 40
                        ? '#D97706'
                        : pctSalary >= 25
                          ? '#0369A1'
                          : '#059669',
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground mt-1">
              <span>0%</span>
              <span>100%</span>
            </div>
          </div>
        )}

        {/* Min/Max range */}
        {minCost > 0 && maxCost > 0 && (
          <div className="rounded-lg bg-muted/30 p-3 space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Faixa entre redes
            </p>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Mais barata</span>
              <span className="font-semibold text-success tabular-nums">
                R$ {minCost.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Mais cara</span>
              <span className="font-semibold text-danger tabular-nums">
                R$ {maxCost.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Diferença</span>
              <span className="font-semibold tabular-nums">
                R$ {(maxCost - minCost).toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* Extension info */}
        {extPct > 0 && (
          <div className="rounded-lg border border-accent/20 bg-accent/5 p-3">
            <p className="text-xs text-accent font-semibold">Extensão +{extPct}%</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Quantidades {multiplier.toFixed(1)}× maiores que a cesta padrão DIEESE
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
