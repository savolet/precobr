'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import AnomalyHeader from './components/AnomalyHeader';
import AnomalyKPIStrip from './components/AnomalyKPIStrip';
import AnomalyFilters from './components/AnomalyFilters';
import AnomalyTable from './components/AnomalyTable';
import AnomalyTrendChart from './components/AnomalyTrendChart';

export type AnomalySeverity = 'low' | 'medium' | 'high' | 'critical';
export type AnomalyStatus = 'open' | 'reviewed' | 'dismissed' | 'confirmed';
export type TimeRange = '7d' | '30d' | '90d';

export default function AnomaliasPage() {
  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const [severityFilter, setSeverityFilter] = useState<AnomalySeverity | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<AnomalyStatus | 'all'>('open');
  const [chainFilter, setChainFilter] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            <AnomalyHeader
              timeRange={timeRange}
              onTimeRangeChange={setTimeRange}
              onRefresh={handleRefresh}
            />
            <AnomalyKPIStrip timeRange={timeRange} refreshKey={refreshKey} />

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <div className="xl:col-span-2">
                <AnomalyTrendChart timeRange={timeRange} refreshKey={refreshKey} />
              </div>
              <div>
                <AnomalyFilters
                  severityFilter={severityFilter}
                  onSeverityChange={setSeverityFilter}
                  statusFilter={statusFilter}
                  onStatusChange={setStatusFilter}
                  chainFilter={chainFilter}
                  onChainChange={setChainFilter}
                />
              </div>
            </div>

            <AnomalyTable
              timeRange={timeRange}
              severityFilter={severityFilter}
              statusFilter={statusFilter}
              chainFilter={chainFilter}
              refreshKey={refreshKey}
              onRefresh={handleRefresh}
            />
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
