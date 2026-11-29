'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import SalaryReportHeader from './components/SalaryReportHeader';
import SalaryTierSelector from './components/SalaryTierSelector';
import BasketTypeSelector from './components/BasketTypeSelector';
import BasketProductList from './components/BasketProductList';
import BasketCostSummary from './components/BasketCostSummary';
import BasketMonthlyHistory from './components/BasketMonthlyHistory';
import ExportPDFButton from './components/ExportPDFButton';

export default function RelatoriosSalarioPage() {
  const [selectedTier, setSelectedTier] = useState<number>(1);
  const [selectedBasket, setSelectedBasket] = useState<string>('cesta');

  const basketId = `${selectedTier}sm-${selectedBasket}`;

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex-1">
              <SalaryReportHeader />
            </div>
            <div className="flex-shrink-0 sm:mt-1">
              <ExportPDFButton
                basketId={basketId}
                salaryTier={selectedTier}
                basketType={selectedBasket}
              />
            </div>
          </div>

          {/* Tier selector */}
          <div className="mt-5">
            <SalaryTierSelector selected={selectedTier} onChange={setSelectedTier} />
          </div>

          {/* Basket type selector */}
          <div className="mt-4">
            <BasketTypeSelector selected={selectedBasket} onChange={setSelectedBasket} />
          </div>

          {/* Main content grid */}
          <div className="mt-5 grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* Left: product list */}
            <div className="xl:col-span-2">
              <BasketProductList
                basketId={basketId}
                salaryTier={selectedTier}
                basketType={selectedBasket}
              />
            </div>

            {/* Right: cost summary */}
            <div>
              <BasketCostSummary
                basketId={basketId}
                salaryTier={selectedTier}
                basketType={selectedBasket}
              />
            </div>
          </div>

          {/* Monthly history chart */}
          <div className="mt-5">
            <BasketMonthlyHistory
              basketId={basketId}
              salaryTier={selectedTier}
              basketType={selectedBasket}
            />
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
