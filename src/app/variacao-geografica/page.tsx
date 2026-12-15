'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import GeoHeader from './components/GeoHeader';
import GeoKPIStrip from './components/GeoKPIStrip';
import GeoFilters from './components/GeoFilters';
import GeoRegionMap from './components/GeoRegionMap';
import GeoStateInflation from './components/GeoStateInflation';
import GeoCityTable from './components/GeoCityTable';
import GeoChainHeatmap from './components/GeoChainHeatmap';

export default function VariacaoGeograficaPage() {
  const [selectedState, setSelectedState] = useState<string>('all');
  const [selectedChain, setSelectedChain] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <AppLayout>
      <RoleGuard minRole="viewer">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            <GeoHeader onRefresh={handleRefresh} />
            <GeoKPIStrip refreshKey={refreshKey} />
            <GeoStateInflation refreshKey={refreshKey} />

            <GeoFilters
              selectedState={selectedState}
              onStateChange={setSelectedState}
              selectedChain={selectedChain}
              onChainChange={setSelectedChain}
              selectedCategory={selectedCategory}
              onCategoryChange={setSelectedCategory}
            />

            <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
              <div className="xl:col-span-2">
                <GeoRegionMap
                  selectedState={selectedState}
                  onStateSelect={setSelectedState}
                  refreshKey={refreshKey}
                />
              </div>
              <div className="xl:col-span-3">
                <GeoChainHeatmap
                  selectedState={selectedState}
                  selectedChain={selectedChain}
                  refreshKey={refreshKey}
                />
              </div>
            </div>

            <GeoCityTable
              selectedState={selectedState}
              selectedChain={selectedChain}
              selectedCategory={selectedCategory}
              refreshKey={refreshKey}
            />
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
