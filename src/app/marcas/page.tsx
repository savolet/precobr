'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice from '@/components/DataNotice';
import { compareDescNullsLast } from '@/lib/formatChange';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import BrandKPIStrip from './components/BrandKPIStrip';
import BrandInflationRanking from './components/BrandInflationRanking';
import BrandMarketShare from './components/BrandMarketShare';
import BrandPriceTrend from './components/BrandPriceTrend';
import { Tag, RefreshCw, AlertCircle } from 'lucide-react';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';

interface ProductRow {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  avg_price: number | null;
  weekly_change: number | null;
  monthly_change: number | null;
  yearly_change: number | null;
  price_spread: number | null;
  product_status: string | null;
  last_updated: string | null;
}

interface BrandAnalytics {
  brand: string;
  product_count: number;
  avg_price: number;
  avg_weekly_change: number | null;
  avg_monthly_change: number | null;
  avg_yearly_change: number | null;
  min_price: number;
  max_price: number;
  avg_price_spread: number;
  flagged_count: number;
  new_count: number;
  categories: string[];
  product_ids: string[];
  product_names: string[];
  product_prices: number[];
  product_weekly_changes: (number | null)[];
  last_updated: string | null;
}

export default function MarcasPage() {
  const [brands, setBrands] = useState<BrandAnalytics[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const { refreshKey, lastScanAt } = useRealtimeScanRefresh();

  const loadBrands = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      // Try the view first
      const { data, error: viewError } = await supabase
        .from('brand_analytics')
        .select('*')
        .order('avg_yearly_change', { ascending: false });

      if (!viewError && data && data.length > 0) {
        setBrands(data as BrandAnalytics[]);
        setLastRefresh(new Date());
        setLoading(false);
        return;
      }

      // The view is the primary source; if it fails (not just empty), say so in the console before using the fallback.
      if (viewError)
        console.warn(
          '[marcas] brand_analytics unavailable, using products fallback:',
          viewError.message
        );

      // Fallback: aggregate directly from products table
      // paginado: o PostgREST corta em 1.000 linhas e a análise de marcas mostraria totais parciais como exatos
      const { data: products, error: prodError } = await fetchAllRowsResult<ProductRow>(
        (from, to) =>
          supabase
            .from('products')
            .select(
              'id, name, brand, category, avg_price, weekly_change, monthly_change, yearly_change, price_spread, product_status, last_updated'
            )
            .not('brand', 'is', null)
            .neq('product_status', 'archived')
            .order('id')
            .range(from, to)
      );

      if (prodError) throw new Error(prodError.message);
      if (!products || products.length === 0) {
        setBrands([]);
        setLoading(false);
        return;
      }

      // Group by brand
      const grouped: Record<string, typeof products> = {};
      products.forEach((p) => {
        const b = p.brand as string;
        if (!grouped[b]) grouped[b] = [];
        grouped[b].push(p);
      });

      const aggregated: BrandAnalytics[] = Object.entries(grouped).map(([brand, prods]) => {
        const avg = (arr: (number | null)[]) => {
          const valid = arr.filter((v) => v !== null) as number[];
          return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
        };
        // NULL (not measurable) stays NULL: 0 would say "the price did not change"
        const avgOrNull = (arr: (number | null)[]): number | null => {
          const valid = arr.filter((v) => v !== null) as number[];
          return valid.length > 0
            ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100
            : null;
        };
        const sorted = [...prods].sort((a, b) => (b.avg_price ?? 0) - (a.avg_price ?? 0));
        return {
          brand,
          product_count: prods.length,
          avg_price: Math.round(avg(prods.map((p) => p.avg_price)) * 100) / 100,
          avg_weekly_change: avgOrNull(prods.map((p) => p.weekly_change)),
          avg_monthly_change: avgOrNull(prods.map((p) => p.monthly_change)),
          avg_yearly_change: avgOrNull(prods.map((p) => p.yearly_change)),
          min_price: Math.min(...prods.map((p) => p.avg_price ?? 0)),
          max_price: Math.max(...prods.map((p) => p.avg_price ?? 0)),
          avg_price_spread: Math.round(avg(prods.map((p) => p.price_spread)) * 100) / 100,
          flagged_count: prods.filter((p) => p.product_status === 'flagged').length,
          new_count: prods.filter((p) => p.product_status === 'new').length,
          categories: [...new Set(prods.map((p) => p.category).filter(Boolean) as string[])],
          product_ids: sorted.map((p) => p.id),
          product_names: sorted.map((p) => p.name),
          product_prices: sorted.map((p) => p.avg_price ?? 0),
          product_weekly_changes: sorted.map((p) => p.weekly_change ?? null),
          last_updated: prods.reduce(
            (latest, p) => {
              if (!p.last_updated) return latest;
              return !latest || p.last_updated > latest ? p.last_updated : latest;
            },
            null as string | null
          ),
        };
      });

      aggregated.sort(
        (a, b) =>
          compareDescNullsLast(a.avg_monthly_change, b.avg_monthly_change) ||
          compareDescNullsLast(a.avg_weekly_change, b.avg_weekly_change)
      );
      setBrands(aggregated);
      setLastRefresh(new Date());
    } catch (e: unknown) {
      setError((e as Error).message ?? 'Erro ao carregar dados de marcas');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBrands();
  }, [loadBrands]);

  // Auto-refresh when a weekly scan completes
  useEffect(() => {
    if (refreshKey > 0) {
      loadBrands();
    }
  }, [refreshKey, loadBrands]);

  const selectedBrandData = selectedBrand
    ? (brands.find((b) => b.brand === selectedBrand) ?? null)
    : null;

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
            <div className="mb-5">
              <DataNotice
                tone="partial"
                title="Variação de 30 dias parcial; a de 12 meses ainda não existe"
              >
                A variação de 30 dias só é calculada para os produtos com histórico comparável
                (preço atual contra o de 25 a 35 dias atrás); as marcas sem esses produtos mostram
                “—”. A de 12 meses não pode ser medida: o histórico real tem pouco mais de um mês. A
                de 7 dias vem das varreduras.
              </DataNotice>
            </div>
            {/* Header */}
            <div className="flex items-start justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Tag size={18} className="text-primary" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-foreground leading-tight">
                    Análise por Marca / Fabricante
                  </h1>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Tendências de preço, ranking de inflação e participação de mercado por marca
                    {lastRefresh && (
                      <span className="ml-2 opacity-60">
                        • atualizado{' '}
                        {lastRefresh.toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={loadBrands}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground text-xs font-medium transition-all disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>

            {/* Live scan update indicator */}
            {lastScanAt && (
              <div className="mb-4 flex items-center gap-2 text-xs text-success bg-success/10 border border-success/20 rounded-lg px-3 py-2 w-fit">
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse inline-block" />
                Dados atualizados automaticamente às{' '}
                {lastScanAt.toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </div>
            )}

            {/* Error */}
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-center gap-2 bg-danger/10 border border-danger/20 text-danger rounded-xl px-4 py-3 text-sm"
              >
                <AlertCircle size={16} />
                {error}
              </div>
            )}

            {/* KPI Strip */}
            <div className="mb-5">
              <BrandKPIStrip brands={brands} loading={loading} />
            </div>

            {/* Main grid */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              {/* Ranking table — spans 2 cols */}
              <div className="xl:col-span-2 space-y-5">
                <BrandInflationRanking
                  brands={brands}
                  loading={loading}
                  selectedBrand={selectedBrand}
                  onSelectBrand={setSelectedBrand}
                />
                <BrandMarketShare brands={brands} loading={loading} />
              </div>

              {/* Detail panel */}
              <div className="xl:col-span-1">
                <BrandPriceTrend
                  brand={selectedBrandData}
                  allBrands={brands}
                  onClose={() => setSelectedBrand(null)}
                />
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
