'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import BudgetPlannerHeader from './components/BudgetPlannerHeader';
import BudgetInput from './components/BudgetInput';
import BasketOptimizationResults from './components/BasketOptimizationResults';
import ChainSavingsBreakdown from './components/ChainSavingsBreakdown';
import { useBudgetData } from './components/useBudgetData';

export default function PlanejadorOrcamentoPage() {
  const [budget, setBudget] = useState<number>(0);
  const [submitted, setSubmitted] = useState(false);
  const data = useBudgetData();

  function handleSubmit(value: number) {
    setBudget(value);
    setSubmitted(true);
  }

  function handleReset() {
    setBudget(0);
    setSubmitted(false);
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          <BudgetPlannerHeader />

          <div className="mt-5">
            <BudgetInput
              onSubmit={handleSubmit}
              onReset={handleReset}
              submitted={submitted}
              budget={budget}
            />
          </div>

          {submitted && budget > 0 && (
            <>
              <div className="mt-5">
                <BasketOptimizationResults budget={budget} data={data} />
              </div>
              <div className="mt-5">
                <ChainSavingsBreakdown budget={budget} data={data} />
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
