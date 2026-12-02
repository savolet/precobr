'use client';

import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import ComparacaoHeader from './components/ComparacaoHeader';
import StrataSelector from './components/StrataSelector';
import BasketComparisonTable from './components/BasketComparisonTable';
import DivergenceChart from './components/DivergenceChart';
import QuarterlyEvolutionChart from './components/QuarterlyEvolutionChart';
import MethodologyPanel from './components/MethodologyPanel';
import IbgeReferenceEditor from './components/IbgeReferenceEditor';
import VariacaoIpcaSection from './components/VariacaoIpcaSection';
import DataErrorState from '@/components/ui/DataErrorState';
import {
  EconomicStrata,
  StrataBasket,
  fetchAvailableQuarters,
  fetchBaskets,
  fetchStrata,
  getCurrentQuarterLabel,
} from './components/ibgeData';

export default function ComparacaoIbgePage() {
  const [selectedStrata, setSelectedStrata] = useState<string>('all');
  const [selectedQuarter, setSelectedQuarter] = useState<string>(getCurrentQuarterLabel());
  const [quarters, setQuarters] = useState<string[]>([getCurrentQuarterLabel()]);
  const [strata, setStrata] = useState<EconomicStrata[]>([]);
  const [baskets, setBaskets] = useState<StrataBasket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [s, q, b] = await Promise.all([
          fetchStrata(),
          fetchAvailableQuarters(),
          fetchBaskets(selectedQuarter),
        ]);
        if (!active) return;
        setStrata(s);
        setQuarters(q);
        setBaskets(b);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Erro ao carregar dados');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [selectedQuarter, reloadKey]);

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
            <ComparacaoHeader
              selectedQuarter={selectedQuarter}
              onQuarterChange={setSelectedQuarter}
              selectedStrata={selectedStrata}
              quarters={quarters}
              strata={strata}
              baskets={baskets}
            />

            {error ? (
              <div className="mt-5">
                <DataErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
              </div>
            ) : loading && baskets.length === 0 ? (
              // Skeleton only on the very first load; later reloads keep the screen mounted so the editor keeps its
              // "saved" message and the charts do not flash.
              <div className="mt-5 space-y-4">
                <div className="animate-pulse bg-muted rounded-xl h-24 w-full" />
                <div className="animate-pulse bg-muted rounded-xl h-64 w-full" />
              </div>
            ) : (
              <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
                <div className="mt-5">
                  <StrataSelector
                    strata={strata}
                    selected={selectedStrata}
                    onChange={setSelectedStrata}
                  />
                </div>

                <div className="mt-5">
                  <DivergenceChart
                    strata={strata}
                    baskets={baskets}
                    selectedStrata={selectedStrata}
                    selectedQuarter={selectedQuarter}
                  />
                </div>

                <div className="mt-5">
                  <QuarterlyEvolutionChart
                    strata={strata}
                    quarters={quarters}
                    selectedStrata={selectedStrata}
                  />
                </div>

                <div className="mt-5">
                  <BasketComparisonTable
                    strata={strata}
                    baskets={baskets}
                    selectedStrata={selectedStrata}
                    selectedQuarter={selectedQuarter}
                  />
                </div>

                <div className="mt-5">
                  <VariacaoIpcaSection />
                </div>

                <div className="mt-5">
                  <IbgeReferenceEditor
                    quarter={selectedQuarter}
                    baskets={baskets}
                    onSaved={() => setReloadKey((k) => k + 1)}
                  />
                </div>

                <div className="mt-5">
                  <MethodologyPanel />
                </div>
              </div>
            )}
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
