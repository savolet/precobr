'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ShoppingBasket, Calendar, Info, RefreshCw, Download, FileText } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useCestaBasicaData, computeBasketTotal } from './cestaBasicaUtils';
import { exportCestaBasicaCSV, exportCestaBasicaPDF } from '@/lib/exportData';
import { SALARIO_MINIMO, salarioMinimoLabel } from '@/lib/constants';
import DataNotice, { STALE_AFTER_DAYS, daysSince } from '@/components/DataNotice';

const SALARY_MULTIPLES = [1, 1.5, 2, 3, 5];
const _STATUS_LABELS: Record<string, string> = {
  critical: 'Crítico',
  warning: 'Elevado',
  moderate: 'Moderado',
  ok: 'Confortável',
};

function getSalaryStatus(pct: number): string {
  if (pct >= 60) return 'Crítico';
  if (pct >= 40) return 'Elevado';
  if (pct >= 25) return 'Moderado';
  return 'Confortável';
}

export default function CestaBasicaHeader() {
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [lastScanIso, setLastScanIso] = useState<string | null>(null);
  const [scanChecked, setScanChecked] = useState(false);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const { items, comparableItems, itemsWithPrice, mergedChains, chainPrices, chains, loading } =
    useCestaBasicaData();

  useEffect(() => {
    async function fetchLastScan() {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('cesta_basica_chain_prices')
        .select('scanned_at')
        .not('scanned_at', 'is', null)
        .order('scanned_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      // Terminou a consulta (com erro ou sem linha): para de girar o ícone.
      setScanChecked(true);
      if (error) console.error('[CestaBasicaHeader] última coleta:', error);
      if (data?.scanned_at) {
        setLastScanIso(data.scanned_at);
        const d = new Date(data.scanned_at);
        setLastScan(
          d?.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
        );
      }
    }
    fetchLastScan();
  }, []);

  const buildExportData = useCallback(() => {
    const chainTotals = chains
      .map((c) => ({
        chain: c,
        ...computeBasketTotal(comparableItems, chainPrices, c.id, items.length),
      }))
      .filter((c) => c.total > 0)
      .sort((a, b) => a.total - b.total);

    const avgBasketCost = chainTotals.length
      ? chainTotals.reduce((s, c) => s + c.total, 0) / chainTotals.length
      : 0;

    const cheapestChain = chainTotals[0]?.chain.short_name ?? '—';
    const cheapestTotal = chainTotals[0]?.total ?? 0;

    const exportItems = items.map((item) => {
      const prices = chains.map((c) => {
        const cp = chainPrices.find((p) => p.item_id === item.id && p.chain_id === c.id);
        return { name: c.short_name, price: cp?.in_stock ? cp.price : null };
      });
      const validPrices = prices.map((p) => p.price).filter((p): p is number => p != null);
      return {
        name: item.name,
        category: item.category,
        unit: item.unit,
        quantity: item.quantity,
        chainPrices: Object.fromEntries(prices.map((p) => [p.name, p.price])),
        avgPrice: validPrices.length
          ? validPrices.reduce((a, b) => a + b, 0) / validPrices.length
          : 0,
        minPrice: validPrices.length ? Math.min(...validPrices) : 0,
        maxPrice: validPrices.length ? Math.max(...validPrices) : 0,
      };
    });

    const salaryRows = SALARY_MULTIPLES.map((mult) => {
      const salary = SALARIO_MINIMO * mult;
      const pct = avgBasketCost > 0 ? Math.round((avgBasketCost / salary) * 10000) / 100 : 0;
      return {
        label: mult === 1 ? '1 SM' : `${mult} SM`,
        salary,
        basketCost: avgBasketCost,
        pct,
        remaining: salary - avgBasketCost,
        status: getSalaryStatus(pct),
      };
    });

    return {
      items: exportItems,
      chains: chains.map((c) => c.short_name),
      salaryRows,
      avgBasketCost,
      cheapestChain,
      cheapestTotal,
      generatedAt: new Date().toLocaleString('pt-BR'),
    };
  }, [items, comparableItems, chainPrices, chains]);

  const handleCSV = useCallback(async () => {
    if (loading || exporting) return;
    setExporting('csv');
    try {
      exportCestaBasicaCSV(buildExportData());
    } finally {
      setExporting(null);
    }
  }, [loading, exporting, buildExportData]);

  const handlePDF = useCallback(async () => {
    if (loading || exporting) return;
    setExporting('pdf');
    try {
      exportCestaBasicaPDF(buildExportData());
    } finally {
      setExporting(null);
    }
  }, [loading, exporting, buildExportData]);

  const ageDays = daysSince(lastScanIso);

  return (
    <>
      {ageDays !== null && ageDays >= STALE_AFTER_DAYS && (
        <div className="mb-5">
          <DataNotice tone="stale" title="Preços da cesta desatualizados">
            Os preços desta tela foram calculados em {lastScan} (há {ageDays} dias) e não foram
            atualizados desde então. Trate os valores como referência, não como preço atual.
          </DataNotice>
        </div>
      )}
      {itemsWithPrice < items.length && (
        <div className="mb-5">
          <DataNotice tone="partial" title="Cesta parcial: só parte dos itens tem preço coletado">
            {itemsWithPrice} de {items.length} itens têm preço real. A banana não é coletada (o item
            da cesta é por dúzia e não há conversão para kg definida), e nem toda rede vende todos
            os outros. Os totais e o ranking comparam as redes apenas nos {comparableItems.length}{' '}
            itens que todas as redes comparadas têm, pelo menor preço do item em preço por kg, litro
            ou embalagem padrão; por isso não equivalem à cesta DIEESE completa.
            {mergedChains.length > 0 &&
              ` Redes com preços idênticos foram agrupadas (${mergedChains.join(', ')}).`}
          </DataNotice>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
            <ShoppingBasket size={20} className="text-primary" />
          </div>
          <div>
            <h1 className="page-title">Cesta Básica</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {items.length > 0 ? `${items.length} itens DIEESE` : 'Itens DIEESE'} · Comparativo por
              rede · Impacto salarial
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Export buttons */}
          <button
            onClick={handleCSV}
            disabled={loading || exporting !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Exportar CSV"
          >
            <Download size={13} />
            {exporting === 'csv' ? 'Exportando…' : 'CSV'}
          </button>
          <button
            onClick={handlePDF}
            disabled={loading || exporting !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Exportar PDF"
          >
            <FileText size={13} />
            {exporting === 'pdf' ? 'Gerando…' : 'PDF'}
          </button>

          {/* Scan info */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/60 px-3 py-2 rounded-lg border border-border">
            {lastScan ? (
              <>
                <Calendar size={13} />
                <span>Atualizado: {lastScan}</span>
                <span className="mx-1 text-border">|</span>
              </>
            ) : (
              <>
                <RefreshCw
                  size={13}
                  className={scanChecked ? 'opacity-50' : 'animate-spin opacity-50'}
                />
                <span>{scanChecked ? 'Sem coleta registrada' : 'Carregando…'}</span>
                <span className="mx-1 text-border">|</span>
              </>
            )}
            <Info size={13} />
            <span>Salário mínimo: {salarioMinimoLabel()}</span>
          </div>
        </div>
      </div>
    </>
  );
}
