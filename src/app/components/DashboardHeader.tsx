'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  RefreshCw,
  Download,
  Calendar,
  ChevronDown,
  FileText,
  Table2,
  FileDown,
} from 'lucide-react';
import {
  exportPriceDataset,
  exportDashboardCSV,
  exportDashboardPDF,
  type InflationTrendRow,
  type TopMoverExportRow,
  type LiveProductRow,
  type LiveChainPrices,
} from '@/lib/exportData';
import {
  fetchDashboardKPIs,
  fetchInflationMetrics,
  fetchTopMovers,
} from '@/lib/services/dbService';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

interface DashboardHeaderProps {
  subtitle?: React.ReactNode;
  onScanComplete?: () => void;
  onManualRefresh?: () => void | Promise<void>;
}

export default function DashboardHeader({
  subtitle,
  onScanComplete,
  onManualRefresh,
}: DashboardHeaderProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'pdf' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { canExport, canTriggerScan } = useAuth();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    }
    if (showExportMenu) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showExportMenu]);

  const handleRefresh = async () => {
    if (isRefreshing || !canTriggerScan) return;
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/trigger-scan', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error('[Varrer] scan API error:', res.status, JSON.stringify(err));
      }
    } catch (e) {
      console.error('[Varrer] network error:', e);
    } finally {
      setIsRefreshing(false);
    }
    // Delay the KPI refresh so the scan has time to update avg_price in the DB.
    // The realtime subscription on scan_runs will also trigger a refresh when the
    // scan completes, but this fallback fires after a safe window.
    setTimeout(() => {
      onScanComplete?.();
    }, 12000);
  };

  const handleReloadData = async () => {
    if (isReloading) return;
    setIsReloading(true);
    try {
      await onManualRefresh?.();
    } finally {
      setTimeout(() => setIsReloading(false), 800);
    }
  };

  const handleExport = async (format: 'csv' | 'excel') => {
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      const productsRaw = await fetchTopMovers(200);
      const products: LiveProductRow[] = (productsRaw ?? []) as LiveProductRow[];
      // Preços reais por rede (nunca derivados de índice): chain_prices dos produtos exportados.
      const supabase = createClient();
      const ids = products.map((p) => p.id).filter((id): id is string => Boolean(id));
      const chainNames = new Map<string, string>();
      const byProduct: Record<string, Record<string, number>> = {};
      const { data: chainsData } = await supabase
        .from('supermarket_chains')
        .select('id, name, short_name')
        .eq('enabled', true);
      for (const c of chainsData ?? []) chainNames.set(c.id, c.short_name ?? c.name);
      for (let i = 0; i < ids.length; i += 100) {
        const { data: cp } = await supabase
          .from('chain_prices')
          .select('product_id, chain_id, price')
          .eq('in_stock', true)
          .in('product_id', ids.slice(i, i + 100));
        for (const r of cp ?? []) {
          const cn = chainNames.get(r.chain_id);
          if (!cn) continue;
          (byProduct[r.product_id] ??= {})[cn] = Number(r.price);
        }
      }
      const used = new Set<string>();
      for (const m of Object.values(byProduct)) for (const k of Object.keys(m)) used.add(k);
      const chainPrices: LiveChainPrices = {
        chains: [...used].sort((x, y) => x.localeCompare(y, 'pt-BR')),
        byProduct,
      };
      exportPriceDataset(format, products, chainPrices);
    } finally {
      setTimeout(() => setIsExporting(false), 800);
    }
  };

  async function gatherDashboardData() {
    const [kpisRaw, metricsRaw, topMoversRaw] = await Promise.all([
      fetchDashboardKPIs(),
      fetchInflationMetrics(52),
      fetchTopMovers(50),
    ]);

    const kpis = kpisRaw ?? {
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
      kpiComputedAt: null,
      kpiIsStale: false,
      newestObservation: null,
      totalProducts: 0,
      newProductsThisWeek: 0,
      activeChains: 0,
      totalChains: 0,
      failedChain: null,
    };

    const inflationTrends: InflationTrendRow[] = (metricsRaw ?? []).map(
      (m: { week_label?: string; week_date: string; inflacao: number; ipca: number | null }) => ({
        week: m.week_label ?? m.week_date,
        PrecoBR: Number(m.inflacao),
        IPCA: m.ipca === null || m.ipca === undefined ? null : Number(m.ipca),
      })
    );

    const rawMovers = topMoversRaw ?? [];
    const topMoversData: TopMoverExportRow[] = rawMovers.map(
      (p: {
        name: string;
        brand?: string | null;
        category?: string | null;
        ean?: string | null;
        avg_price?: number | null;
        min_price?: number | null;
        max_price?: number | null;
        weekly_change?: number | null;
        monthly_change?: number | null;
        yearly_change?: number | null;
        price_spread?: number | null;
        cheapest_chain?: string | null;
        most_expensive_chain?: string | null;
        product_status?: string | null;
      }) => ({
        name: p.name,
        brand: p.brand ?? '',
        category: p.category ?? '',
        ean: p.ean ?? '',
        avgPrice: p.avg_price ?? 0,
        minPrice: p.min_price ?? 0,
        maxPrice: p.max_price ?? 0,
        weeklyChange: p.weekly_change ?? 0,
        monthlyChange: p.monthly_change ?? null,
        yearlyChange: p.yearly_change ?? null,
        priceSpread: p.price_spread ?? 0,
        cheapestChain: p.cheapest_chain ?? '-',
        mostExpensiveChain: p.most_expensive_chain ?? '-',
        status:
          p.product_status === 'flagged'
            ? 'Alerta'
            : p.product_status === 'new'
              ? 'Novo'
              : p.product_status === 'archived'
                ? 'Arquivado'
                : 'Monitorado',
      })
    );

    return { kpis, inflationTrends, topMoversData };
  }

  const handleDashboardCSV = async () => {
    setShowExportMenu(false);
    setExportingFormat('csv');
    try {
      const { kpis, inflationTrends, topMoversData } = await gatherDashboardData();
      exportDashboardCSV(kpis, inflationTrends, topMoversData);
    } finally {
      setTimeout(() => setExportingFormat(null), 800);
    }
  };

  const handleDashboardPDF = async () => {
    setShowExportMenu(false);
    setExportingFormat('pdf');
    try {
      const { kpis, inflationTrends, topMoversData } = await gatherDashboardData();
      exportDashboardPDF(kpis, inflationTrends, topMoversData);
    } finally {
      setTimeout(() => setExportingFormat(null), 800);
    }
  };

  const isBusy = isExporting || exportingFormat !== null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
      <div>
        <h1 className="page-title">Painel de Inteligência de Preços</h1>
        {subtitle}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Date range chip */}
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-sm text-muted-foreground font-medium cursor-pointer hover:bg-muted transition-colors duration-150">
          <Calendar size={14} />
          <span>Semana atual</span>
        </div>

        {/* Export buttons — admin only */}
        {canExport && (
          <>
            {/* Dashboard CSV export button */}
            <button
              onClick={handleDashboardCSV}
              disabled={isBusy}
              className="btn-secondary flex items-center gap-1.5"
              title="Exportar KPIs, tendências e maiores variações em CSV"
            >
              <FileText
                size={14}
                className={
                  exportingFormat === 'csv' ? 'animate-bounce text-green-600' : 'text-green-600'
                }
              />
              <span className="hidden sm:inline text-xs font-semibold">
                {exportingFormat === 'csv' ? 'Gerando...' : 'CSV'}
              </span>
            </button>

            {/* Dashboard PDF export button */}
            <button
              onClick={handleDashboardPDF}
              disabled={isBusy}
              className="btn-secondary flex items-center gap-1.5"
              title="Exportar relatório completo do painel em PDF"
            >
              <FileDown
                size={14}
                className={
                  exportingFormat === 'pdf' ? 'animate-bounce text-red-600' : 'text-red-600'
                }
              />
              <span className="hidden sm:inline text-xs font-semibold">
                {exportingFormat === 'pdf' ? 'Gerando...' : 'PDF'}
              </span>
            </button>

            {/* Full dataset export dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                aria-expanded={showExportMenu}
                onClick={() => setShowExportMenu((prev) => !prev)}
                disabled={isBusy}
                className="btn-secondary flex items-center gap-1"
                title="Exportar dataset completo de preços"
              >
                <Download size={14} className={isExporting ? 'animate-bounce' : ''} />
                <span className="hidden sm:inline">
                  {isExporting ? 'Exportando...' : 'Dataset'}
                </span>
                <ChevronDown
                  size={12}
                  className={`hidden sm:inline transition-transform duration-150 ${showExportMenu ? 'rotate-180' : ''}`}
                />
              </button>

              {showExportMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-3 py-2 border-b border-border">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Dataset completo de preços
                    </p>
                  </div>
                  <button
                    onClick={() => handleExport('csv')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-foreground hover:bg-muted transition-colors duration-100 text-left"
                  >
                    <FileText size={15} className="text-green-600 flex-shrink-0" />
                    <div>
                      <p className="font-medium">CSV (.csv)</p>
                      <p className="text-xs text-muted-foreground">Compatível com Excel, Sheets</p>
                    </div>
                  </button>
                  <button
                    onClick={() => handleExport('excel')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-foreground hover:bg-muted transition-colors duration-100 text-left"
                  >
                    <Table2 size={15} className="text-blue-600 flex-shrink-0" />
                    <div>
                      <p className="font-medium">Excel (.xls)</p>
                      <p className="text-xs text-muted-foreground">
                        Abre direto no Microsoft Excel
                      </p>
                    </div>
                  </button>
                  <div className="px-4 py-2 border-t border-border bg-muted/40">
                    <p className="text-xs text-muted-foreground">
                      Inclui todos os produtos com preços por rede, inflação e datas de varredura
                    </p>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <button
          onClick={handleReloadData}
          disabled={isReloading}
          className="btn-secondary flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Atualizar dados agora (sem aguardar a atualização automática de 20s)"
        >
          <RefreshCw size={14} className={isReloading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline text-xs font-semibold">
            {isReloading ? 'Atualizando...' : 'Atualizar'}
          </span>
        </button>

        <button
          onClick={handleRefresh}
          disabled={isRefreshing || !canTriggerScan}
          className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          title={
            canTriggerScan
              ? 'Iniciar nova varredura manual'
              : 'Apenas o Master Admin pode iniciar varreduras manuais'
          }
        >
          <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">{isRefreshing ? 'Varrendo...' : 'Varrer Agora'}</span>
        </button>
      </div>
    </div>
  );
}
