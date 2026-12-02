import React, { Suspense } from 'react';
import AppLayout from '@/components/AppLayout';
import ProductDetailHeader from './components/ProductDetailHeader';
import ProductInflationBadges from './components/ProductInflationBadges';
import ProductPriceHistoryChart from './components/ProductPriceHistoryChart';
import ChainPriceTable from './components/ChainPriceTable';
import ProductScanHistory from './components/ProductScanHistory';
import ProductCatalogInfo from './components/ProductCatalogInfo';

export default function ProductPriceDetailPage() {
  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          <ProductDetailHeader />
          <ProductInflationBadges />

          {/* Main content grid */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mt-5">
            {/* Left: chart + table */}
            <div className="xl:col-span-2 flex flex-col gap-5">
              <Suspense
                fallback={<div className="card p-5 animate-pulse h-[380px] bg-muted rounded-xl" />}
              >
                <ProductPriceHistoryChart />
              </Suspense>
              <Suspense
                fallback={<div className="card p-5 animate-pulse h-[320px] bg-muted rounded-xl" />}
              >
                <ChainPriceTable />
              </Suspense>
            </div>
            {/* Right: sidebar info */}
            <div className="xl:col-span-1 flex flex-col gap-5">
              <ProductCatalogInfo />
              <ProductScanHistory />
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
