'use client';

import React, { useEffect, useState } from 'react';
import { csvCell } from '@/lib/csv';
import KPICard from './KPICard';
import { fetchDashboardKPIs, type DashboardKPIs } from '@/lib/services/dbService';
import { Download } from 'lucide-react';
import DataErrorState from '@/components/ui/DataErrorState';
import { type SupabaseErrorKind } from '@/lib/supabaseValidation';

// Presentation rules live in a unit-tested module (tests/inflationKpiLogic.test.ts) instead of being copied here.
import { formatKpiValue, staleLabel } from '@/lib/inflationKpiLogic';

function buildKpiData(kpis: DashboardKPIs) {
  const staleNote =
    kpis.kpiIsStale && kpis.kpiComputedAt ? ` · ${staleLabel(kpis.kpiComputedAt)}` : '';
  const fmt = (v: number | null) => formatKpiValue({ value: v, spanDays: null, partial: false });
  const fmtAnnual = () =>
    formatKpiValue({
      value: kpis.annualInflation,
      spanDays: kpis.annualSpanDays ?? null,
      partial: false,
      insufficient: kpis.annualInsufficient,
    });
  const partialBadge = (partial: boolean, span: number | null) =>
    partial ? `Parcial · ${span ?? 0} dias de histórico` : undefined;
  const fmtDelta = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
  const sev = (
    v: number | null,
    danger: number,
    warn: number,
    okLevel: 'success' | 'neutral' = 'success'
  ): 'danger' | 'warning' | 'success' | 'neutral' =>
    v === null ? 'neutral' : v > danger ? 'danger' : v > warn ? 'warning' : okLevel;
  const trendOf = (v: number | null): 'up' | 'down' => ((v ?? 0) >= 0 ? 'up' : 'down');

  return [
    {
      id: 'kpi-media',
      label: 'Custo da Cesta',
      sublabel:
        kpis.avgPrice > 0
          ? 'Cesta básica, média entre redes comparáveis'
          : 'Sem dados suficientes para comparar',
      value: kpis.avgPrice > 0 ? `R$ ${kpis.avgPrice.toFixed(2).replace('.', ',')}` : '—',
      rawValue: kpis.avgPrice,
      change: fmtDelta(kpis.weeklyInflation),
      changePeriod: 'esta semana',
      trend: trendOf(kpis.weeklyInflation),
      severity: sev(kpis.weeklyInflation, 2, 0),
      hero: true,
      icon: 'price',
      footnote:
        kpis.avgPrice > 0
          ? `${kpis.cestaItems} itens em ${kpis.cestaChains} redes · ${kpis.totalProducts.toLocaleString('pt-BR')} produtos monitorados`
          : `${kpis.totalProducts.toLocaleString('pt-BR')} produtos monitorados`,
    },
    {
      id: 'kpi-semanal',
      label: 'Inflação Semanal',
      sublabel: 'Variação vs semana anterior',
      value: fmt(kpis.weeklyInflation),
      rawValue: kpis.weeklyInflation ?? 0,
      change: fmtDelta(kpis.weeklyInflationDelta),
      changePeriod:
        kpis.weeklyInflationDelta === null ? 'sem período anterior' : 'vs semana passada',
      trend: trendOf(kpis.weeklyInflation),
      severity: sev(kpis.weeklyInflation, 2, 0),
      hero: false,
      icon: 'weekly',
      footnote: `${kpis.weeklySource ?? 'Sem dados suficientes'}${kpis.weeklyInflation !== null ? staleNote : ''}`,
      badge: partialBadge(kpis.weeklyPartial, kpis.weeklySpanDays),
    },
    {
      id: 'kpi-mensal',
      label: 'Inflação Mensal',
      sublabel: 'Variação 30 dias',
      value: fmt(kpis.monthlyInflation),
      rawValue: kpis.monthlyInflation ?? 0,
      change: fmtDelta(kpis.monthlyInflationDelta),
      changePeriod:
        kpis.monthlyInflationDelta === null ? 'sem período anterior' : 'vs mês anterior',
      trend: trendOf(kpis.monthlyInflation),
      severity: sev(kpis.monthlyInflation, 5, 0),
      hero: false,
      icon: 'monthly',
      footnote: `${kpis.monthlySource ?? 'Sem dados suficientes'}${kpis.monthlyInflation !== null ? staleNote : ''}`,
      badge: partialBadge(kpis.monthlyPartial, kpis.monthlySpanDays),
    },
    {
      id: 'kpi-anual',
      label: 'Inflação Anual',
      sublabel: 'Variação 52 semanas',
      value: fmtAnnual(),
      rawValue: kpis.annualInflation ?? 0,
      change: fmtDelta(kpis.annualInflationDelta),
      changePeriod: kpis.annualInflationDelta === null ? 'sem período anterior' : 'vs ano anterior',
      trend: trendOf(kpis.annualInflation),
      severity: sev(kpis.annualInflation, 15, 5, 'neutral'),
      hero: false,
      icon: 'yearly',
      footnote: `${kpis.annualSource ?? 'Sem dados suficientes'}${kpis.annualInflation !== null ? staleNote : ''}`,
      badge: partialBadge(kpis.annualPartial, kpis.annualSpanDays),
    },
    {
      id: 'kpi-novos',
      label: 'Novos Produtos',
      sublabel: 'Descobertos nesta semana',
      value: String(kpis.newProductsThisWeek),
      rawValue: kpis.newProductsThisWeek,
      change: kpis.newProductsThisWeek,
      changePeriod: 'vs semana passada',
      trend: (kpis.newProductsThisWeek >= 0 ? 'up' : 'down') as 'up' | 'down',
      severity: 'success' as const,
      hero: false,
      icon: 'new',
      footnote: `Total: ${kpis.totalProducts.toLocaleString('pt-BR')} rastreados`,
    },
    {
      id: 'kpi-cadeias',
      label: 'Cadeias Ativas',
      sublabel: 'Com dados desta semana',
      value: `${kpis.activeChains} / ${kpis.totalChains}`,
      rawValue: kpis.activeChains,
      change: kpis.activeChains - kpis.totalChains,
      changePeriod: kpis.failedChain ? `${kpis.failedChain} com erro` : 'Todas operacionais',
      trend: (kpis.activeChains < kpis.totalChains ? 'down' : 'up') as 'up' | 'down',
      severity: (kpis.activeChains < kpis.totalChains ? 'warning' : 'success') as
        | 'danger'
        | 'warning'
        | 'success'
        | 'neutral',
      hero: false,
      icon: 'chains',
      footnote: kpis.failedChain ? `${kpis.failedChain}: falha na varredura` : 'Todas as redes OK',
    },
  ];
}

const FALLBACK_KPIS: DashboardKPIs = {
  avgPrice: 0,
  cestaChains: 0,
  cestaItems: 0,
  weeklyInflation: null,
  weeklyInflationDelta: null,
  weeklySamples: 0,
  weeklySpanDays: null,
  weeklyPartial: false,
  monthlyInflation: null,
  monthlyInflationDelta: null,
  monthlySamples: 0,
  monthlySpanDays: null,
  monthlyPartial: false,
  annualInflation: null,
  annualInflationDelta: null,
  annualSamples: 0,
  annualSpanDays: null,
  annualPartial: false,
  annualInsufficient: false,
  newestObservation: null,
  kpiComputedAt: null,
  kpiIsStale: false,
  totalProducts: 0,
  newProductsThisWeek: 0,
  activeChains: 0,
  totalChains: 0,
  failedChain: null,
};

export default function KPIBentoGrid({
  refreshKey,
  visibleKpis,
  region,
}: {
  refreshKey?: number;
  visibleKpis?: string[];
  region?: string | null;
}) {
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<SupabaseErrorKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = React.useCallback(() => {
    setLoading(true);
    setErrorKind(null);
    setErrorMsg(null);
    fetchDashboardKPIs(region)
      .then((data) => {
        if (!data) {
          setErrorKind('empty');
          setErrorMsg('Não foi possível carregar os KPIs do painel.');
          setKpis(null);
        } else {
          setKpis(data);
        }
        setLoading(false);
      })
      .catch((err) => {
        setErrorKind('unknown');
        setErrorMsg((err as Error)?.message ?? null);
        setKpis(null);
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey/mountKey re-create this callback on purpose: it is the realtime/manual refresh trigger
  }, [refreshKey, region]);

  useEffect(() => {
    load();
  }, [load]);

  function downloadKPICSV() {
    const data = kpis ?? FALLBACK_KPIS;
    const pct = (v: number | null) => (v === null ? 'Sem dados suficientes' : v.toFixed(2));
    const annualValue = data.annualInsufficient
      ? `Histórico insuficiente (${data.annualSpanDays ?? 0} dias)`
      : pct(data.annualInflation);
    const status = (value: number | null, partial: boolean, insufficient = false) =>
      insufficient
        ? 'Histórico insuficiente'
        : value === null
          ? 'Sem dados suficientes'
          : partial
            ? 'Parcial'
            : 'Normal';
    const rows = [
      [
        'Métrica',
        'Valor',
        'Variação Semanal',
        'Variação Mensal',
        'Variação Anual',
        'Status',
        'Dias de histórico',
        'Pares',
      ],
      [
        'Cache calculado em',
        data.kpiComputedAt ?? 'Sem cache',
        '',
        '',
        '',
        data.kpiIsStale ? 'Desatualizado' : 'Atualizado',
        '',
        '',
      ],
      [
        'Custo da Cesta Básica (média entre redes)',
        data.avgPrice > 0 ? `R$ ${data.avgPrice.toFixed(2)}` : '—',
        '',
        '',
        '',
        '',
        '',
        '',
      ],
      [
        'Inflação Semanal (%)',
        pct(data.weeklyInflation),
        data.weeklyInflationDelta === null ? '' : data.weeklyInflationDelta.toFixed(2),
        '',
        '',
        status(data.weeklyInflation, data.weeklyPartial),
        data.weeklySpanDays === null ? '' : String(data.weeklySpanDays),
        String(data.weeklySamples),
      ],
      [
        'Inflação Mensal (%)',
        pct(data.monthlyInflation),
        '',
        data.monthlyInflationDelta === null ? '' : data.monthlyInflationDelta.toFixed(2),
        '',
        status(data.monthlyInflation, data.monthlyPartial),
        data.monthlySpanDays === null ? '' : String(data.monthlySpanDays),
        String(data.monthlySamples),
      ],
      [
        'Inflação Anual (%)',
        annualValue,
        '',
        '',
        data.annualInflationDelta === null ? '' : data.annualInflationDelta.toFixed(2),
        status(data.annualInflation, data.annualPartial, data.annualInsufficient),
        data.annualSpanDays === null ? '' : String(data.annualSpanDays),
        String(data.annualSamples),
      ],
      ['Novos Produtos', String(data.newProductsThisWeek), '', '', '', '', '', ''],
      ['Total de Produtos', String(data.totalProducts), '', '', '', '', '', ''],
      ['Cadeias Ativas', String(data.activeChains), '', '', '', '', '', ''],
      ['Total de Cadeias', String(data.totalChains), '', '', '', '', '', ''],
    ];
    const csv = rows.map((r) => r.map((c) => `${csvCell(c)}`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kpi-resumo-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4"
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className={`rounded-xl border bg-card animate-pulse h-[140px] ${i === 0 ? 'col-span-2 xl:col-span-2' : 'col-span-1'}`}
          />
        ))}
      </div>
    );
  }

  if (errorKind && !kpis) {
    return (
      <DataErrorState
        kind={errorKind}
        message={errorMsg}
        onRetry={load}
        minHeight="min-h-[140px]"
      />
    );
  }

  const kpiData = buildKpiData(kpis ?? FALLBACK_KPIS);
  const filtered =
    visibleKpis && visibleKpis.length > 0
      ? kpiData.filter((kpi) => visibleKpis.includes(kpi.id))
      : kpiData;

  if (filtered.length === 0) {
    return (
      <div className="flex items-center justify-center h-20 rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Nenhuma métrica selecionada neste layout.
      </div>
    );
  }

  return (
    <div>
      {kpis?.kpiIsStale && kpis.kpiComputedAt && (
        <div
          className="mb-2 px-3 py-2 rounded-lg border border-warning/30 bg-warning/10 text-xs text-warning"
          role="status"
        >
          {staleLabel(kpis.kpiComputedAt)}. A última atualização das métricas de inflação passou de
          36 horas.
        </div>
      )}
      <div className="flex justify-end mb-2">
        <button
          onClick={downloadKPICSV}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-all duration-150"
          title="Baixar KPIs como CSV"
        >
          <Download size={13} />
          Exportar KPIs
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {filtered.map((kpi) => (
          <KPICard key={kpi.id} {...kpi} />
        ))}
      </div>
    </div>
  );
}
