'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import ElasticityHeader from './components/ElasticityHeader';
import ElasticityKPIStrip from './components/ElasticityKPIStrip';
import ElasticityFilters from './components/ElasticityFilters';
import ElasticityScatterChart from './components/ElasticityScatterChart';
import ElasticityTable from './components/ElasticityTable';
import AvailabilityHeatmap from './components/AvailabilityHeatmap';

export default function ElasticidadePrecosPage() {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedChain, setSelectedChain] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<'30d' | '60d' | '90d'>('30d');
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            <ElasticityHeader
              timeRange={timeRange}
              onTimeRangeChange={setTimeRange}
              onRefresh={handleRefresh}
            />
            <ElasticityKPIStrip timeRange={timeRange} refreshKey={refreshKey} />

            <ElasticityFilters
              selectedCategory={selectedCategory}
              onCategoryChange={setSelectedCategory}
              selectedChain={selectedChain}
              onChainChange={setSelectedChain}
            />

            <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
              <div className="xl:col-span-3">
                <ElasticityScatterChart
                  selectedCategory={selectedCategory}
                  selectedChain={selectedChain}
                  timeRange={timeRange}
                  refreshKey={refreshKey}
                />
              </div>
              <div className="xl:col-span-2">
                <AvailabilityHeatmap
                  selectedCategory={selectedCategory}
                  timeRange={timeRange}
                  refreshKey={refreshKey}
                />
              </div>
            </div>

            <ElasticityTable
              selectedCategory={selectedCategory}
              selectedChain={selectedChain}
              timeRange={timeRange}
              refreshKey={refreshKey}
            />
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
