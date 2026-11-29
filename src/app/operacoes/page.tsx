'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import OpsHeader from './components/OpsHeader';
import OpsKPIStrip from './components/OpsKPIStrip';
import ScraperSuccessRates from './components/ScraperSuccessRates';
import FailurePatterns from './components/FailurePatterns';
import DataFreshnessGrid from './components/DataFreshnessGrid';
import CoverageGapsPanel from './components/CoverageGapsPanel';
import DrillDownTimeline from './components/DrillDownTimeline';

export default function OperacoesPage() {
  const [selectedChain, setSelectedChain] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            <OpsHeader timeRange={timeRange} onTimeRangeChange={setTimeRange} />
            <OpsKPIStrip timeRange={timeRange} />

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <div className="xl:col-span-2">
                <ScraperSuccessRates
                  timeRange={timeRange}
                  selectedChain={selectedChain}
                  onChainSelect={setSelectedChain}
                />
              </div>
              <div>
                <FailurePatterns timeRange={timeRange} selectedChain={selectedChain} />
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <DataFreshnessGrid selectedChain={selectedChain} onChainSelect={setSelectedChain} />
              <CoverageGapsPanel timeRange={timeRange} selectedChain={selectedChain} />
            </div>

            <DrillDownTimeline
              timeRange={timeRange}
              selectedChain={selectedChain}
              onChainSelect={setSelectedChain}
            />
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
