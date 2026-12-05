'use client';

import React, { useState } from 'react';
import KPIBentoGrid from './KPIBentoGrid';
import InflationTrendChart from './InflationTrendChart';
import ChainPriceIndexChart from './ChainPriceIndexChart';
import TopMoversTable from './TopMoversTable';
import ChainScanStatus from './ChainScanStatus';
import DashboardHeader from './DashboardHeader';
import AlertBanner from './AlertBanner';
import LayoutSwitcher from './LayoutSwitcher';
import SaveLayoutModal from './SaveLayoutModal';
import DashboardSearchBar from './DashboardSearchBar';
import { useRealtimeScanRefresh } from '@/hooks/useRealtimeScanRefresh';
import { useDashboardLayouts } from '@/hooks/useDashboardLayouts';
import { useAuth } from '@/contexts/AuthContext';
import { useEngagementTracking } from '@/hooks/useEngagementTracking';
import type { DashboardLayout, DashboardLayoutConfig } from '@/lib/services/dashboardLayoutService';
import WatchlistWidget from './WatchlistWidget';
import RegionalChainPriceIndexChart from './RegionalChainPriceIndexChart';
import StaleScanBanner from './StaleScanBanner';

interface DashboardClientProps {
  headerSubtitle: React.ReactNode;
}

export default function DashboardClient({ headerSubtitle }: DashboardClientProps) {
  const { refreshKey, lastScanAt, lastScanEvent, manualRefresh } = useRealtimeScanRefresh();
  const { user, role, region: userRegion } = useAuth();
  const { track: _track } = useEngagementTracking();
  const {
    layouts,
    activeLayout,
    activeConfig,
    loading: layoutsLoading,
    saveLayout,
    deleteLayout,
    setDefault,
    switchLayout,
  } = useDashboardLayouts();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLayout, setEditingLayout] = useState<DashboardLayout | null>(null);

  function openNewModal() {
    setEditingLayout(null);
    setModalOpen(true);
  }

  function openEditModal(layout: DashboardLayout) {
    setEditingLayout(layout);
    setModalOpen(true);
  }

  async function handleSave(
    name: string,
    config: DashboardLayoutConfig,
    role: string | null,
    region: string | null
  ) {
    return saveLayout(name, config, role, region, editingLayout?.id);
  }

  const showInflationTrend = activeConfig.visibleCharts.includes('inflation-trend');
  const showChainPriceIndex = activeConfig.visibleCharts.includes('chain-price-index');
  const showTopMovers = activeConfig.visibleWidgets.includes('top-movers');
  const showChainScanStatus = activeConfig.visibleWidgets.includes('chain-scan-status');

  // Region from the active layout; fall back to user's profile region
  const activeRegion = activeLayout?.region ?? userRegion ?? null;

  return (
    <div className="min-h-screen bg-background">
      <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
        {/* Header row with layout switcher */}
        <div className="flex items-start justify-between gap-4 mb-1">
          <div className="flex-1 min-w-0">
            <DashboardHeader
              subtitle={headerSubtitle}
              onScanComplete={manualRefresh}
              onManualRefresh={manualRefresh}
            />
          </div>
          {user && (
            <div className="flex items-center gap-2 pt-1 shrink-0">
              {!layoutsLoading && (
                <LayoutSwitcher
                  layouts={layouts}
                  activeLayout={activeLayout}
                  onSwitch={switchLayout}
                  onNew={openNewModal}
                  onEdit={openEditModal}
                  onDelete={deleteLayout}
                  onSetDefault={setDefault}
                />
              )}
            </div>
          )}
        </div>

        {/* Search bar */}
        <div className="mb-4 mt-3">
          <DashboardSearchBar />
        </div>

        {/* Role + Region context badge */}
        {(role || activeRegion) && (
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            {role && (
              <span className="inline-flex items-center gap-1.5 text-xs bg-primary/10 border border-primary/20 rounded-lg px-3 py-1.5 font-semibold text-primary">
                👤{' '}
                {role === 'master_admin'
                  ? 'Master Admin'
                  : role === 'admin'
                    ? 'Admin'
                    : role === 'analyst'
                      ? 'Analista'
                      : 'Visualizador'}
              </span>
            )}
            {activeRegion && activeRegion !== 'Nacional' && (
              <span className="inline-flex items-center gap-1.5 text-xs bg-primary/10 border border-primary/20 rounded-lg px-3 py-1.5 font-semibold text-primary">
                📍 {activeRegion} — dados filtrados por cobertura regional
              </span>
            )}
          </div>
        )}

        {lastScanAt && (
          <div className="mb-3 flex items-center gap-3 text-xs bg-success/10 border border-success/20 rounded-lg px-3 py-2 w-fit flex-wrap">
            <div className="flex items-center gap-2 text-success">
              <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse inline-block" />
              <span className="font-semibold">
                Dados atualizados às{' '}
                {lastScanAt?.toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>
            {lastScanEvent &&
              (lastScanEvent.priceChanges != null || lastScanEvent.newProducts != null) && (
                <div className="flex items-center gap-3 border-l border-success/30 pl-3">
                  {lastScanEvent.priceChanges != null && lastScanEvent.priceChanges > 0 && (
                    <span className="text-success font-medium">
                      {lastScanEvent.priceChanges.toLocaleString('pt-BR')} variações de preço
                    </span>
                  )}
                  {lastScanEvent.newProducts != null && lastScanEvent.newProducts > 0 && (
                    <span className="text-success font-medium">
                      +{lastScanEvent.newProducts} novos produtos
                    </span>
                  )}
                  {lastScanEvent.avgInflation != null && (
                    <span
                      className={`font-medium ${lastScanEvent.avgInflation > 0 ? 'text-warning' : 'text-success'}`}
                    >
                      inflação média {lastScanEvent.avgInflation > 0 ? '+' : ''}
                      {lastScanEvent.avgInflation.toFixed(2)}%
                    </span>
                  )}
                </div>
              )}
          </div>
        )}
        <AlertBanner />
        <StaleScanBanner refreshKey={refreshKey} />

        {/* KPI Grid — filtered by activeConfig and region */}
        <KPIBentoGrid
          refreshKey={refreshKey}
          visibleKpis={activeConfig.visibleKpis}
          region={activeRegion}
        />

        {/* Charts Row */}
        {(showInflationTrend || showChainPriceIndex) && (
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-5 mt-5">
            {showInflationTrend && (
              <div className={showChainPriceIndex ? 'xl:col-span-3' : 'xl:col-span-5'}>
                <InflationTrendChart refreshKey={refreshKey} />
              </div>
            )}
            {showChainPriceIndex && (
              <div className={showInflationTrend ? 'xl:col-span-2' : 'xl:col-span-5'}>
                <ChainPriceIndexChart refreshKey={refreshKey} region={activeRegion} />
              </div>
            )}
          </div>
        )}

        {/* Regional Chain Price Index */}
        {showChainPriceIndex && (
          <div className="mt-5">
            <RegionalChainPriceIndexChart refreshKey={refreshKey} />
          </div>
        )}

        {/* Bottom Row */}
        {(showTopMovers || showChainScanStatus) && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mt-5">
            {showTopMovers && (
              <div className={showChainScanStatus ? 'xl:col-span-2' : 'xl:col-span-3'}>
                <TopMoversTable refreshKey={refreshKey} region={activeRegion} />
              </div>
            )}
            {showChainScanStatus && (
              <div className={showTopMovers ? 'xl:col-span-1' : 'xl:col-span-3'}>
                <ChainScanStatus refreshKey={refreshKey} />
              </div>
            )}
          </div>
        )}

        {/* Watchlist quick-access */}
        <div className="mt-5">
          <WatchlistWidget />
        </div>
      </div>

      {/* key: the modal copies its props into state on first mount, so remount it per layout and per open */}
      <SaveLayoutModal
        key={`${editingLayout?.id ?? 'new'}-${modalOpen ? 'open' : 'closed'}`}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialName={editingLayout?.name ?? ''}
        initialConfig={editingLayout?.config}
        initialRole={editingLayout?.role}
        initialRegion={editingLayout?.region}
        editId={editingLayout?.id}
      />
    </div>
  );
}
