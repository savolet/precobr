'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import RegionalKPIStrip from './components/RegionalKPIStrip';
import StateComparisonChart from './components/StateComparisonChart';
import RegionalChainsTable from './components/RegionalChainsTable';
import RegionalChainPriceIndexChart from '@/app/components/RegionalChainPriceIndexChart';
import RegionalPriceReport from './components/RegionalPriceReport';
import YoYRegionalTrends from './components/YoYRegionalTrends';
import RegionalAlertRules from './components/RegionalAlertRules';
import ExportRegionalReport from './components/ExportRegionalReport';
import PriceSpikeAlerts from './components/PriceSpikeAlerts';
import ScheduleRegionalScans from './components/ScheduleRegionalScans';
import RegionalChainInventory from './components/RegionalChainInventory';
import { useRealtimeRegionalPrices } from '@/hooks/useRealtimeRegionalPrices';
import { ChevronDown, ChevronUp, MapPin, RefreshCw, Radio } from 'lucide-react';

// ── Brazilian regions and states ──────────────────────────────────────────────
const REGIONS = [
  {
    label: 'Sul',
    states: [
      { code: 'RS', name: 'Rio Grande do Sul' },
      { code: 'SC', name: 'Santa Catarina' },
      { code: 'PR', name: 'Paraná' },
    ],
  },
  {
    label: 'Sudeste',
    states: [
      { code: 'SP', name: 'São Paulo' },
      { code: 'RJ', name: 'Rio de Janeiro' },
      { code: 'MG', name: 'Minas Gerais' },
      { code: 'ES', name: 'Espírito Santo' },
    ],
  },
  {
    label: 'Centro-Oeste',
    states: [
      { code: 'GO', name: 'Goiás' },
      { code: 'MT', name: 'Mato Grosso' },
      { code: 'MS', name: 'Mato Grosso do Sul' },
      { code: 'DF', name: 'Distrito Federal' },
    ],
  },
  {
    label: 'Norte',
    states: [
      { code: 'AM', name: 'Amazonas' },
      { code: 'PA', name: 'Pará' },
      { code: 'RO', name: 'Rondônia' },
      { code: 'AC', name: 'Acre' },
      { code: 'RR', name: 'Roraima' },
      { code: 'AP', name: 'Amapá' },
      { code: 'TO', name: 'Tocantins' },
    ],
  },
  {
    label: 'Nordeste',
    states: [
      { code: 'BA', name: 'Bahia' },
      { code: 'PE', name: 'Pernambuco' },
      { code: 'CE', name: 'Ceará' },
      { code: 'MA', name: 'Maranhão' },
      { code: 'PB', name: 'Paraíba' },
      { code: 'RN', name: 'Rio Grande do Norte' },
      { code: 'AL', name: 'Alagoas' },
      { code: 'SE', name: 'Sergipe' },
      { code: 'PI', name: 'Piauí' },
    ],
  },
];

// ── State multi-selector ──────────────────────────────────────────────────────
interface StateSelectorProps {
  selectedStates: string[];
  onChange: (states: string[]) => void;
}

function StateSelector({ selectedStates, onChange }: StateSelectorProps) {
  const [open, setOpen] = useState(false);

  function toggleState(code: string) {
    if (selectedStates.includes(code)) onChange(selectedStates.filter((s) => s !== code));
    else onChange([...selectedStates, code]);
  }

  function toggleRegion(codes: string[]) {
    const allSelected = codes.every((c) => selectedStates.includes(c));
    if (allSelected) onChange(selectedStates.filter((s) => !codes.includes(s)));
    else onChange([...selectedStates, ...codes.filter((c) => !selectedStates.includes(c))]);
  }

  const label =
    selectedStates.length === 0
      ? 'Selecionar estados…'
      : selectedStates.length === 1
        ? selectedStates[0]
        : `${selectedStates.length} estados selecionados`;

  return (
    <div className="relative">
      <button
        aria-expanded={open}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground hover:bg-muted transition-colors min-w-[220px] justify-between"
      >
        <span className="flex items-center gap-2">
          <MapPin size={14} className="text-muted-foreground shrink-0" />
          <span className="truncate">{label}</span>
        </span>
        {open ? (
          <ChevronUp size={14} className="text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown size={14} className="text-muted-foreground shrink-0" />
        )}
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-card border border-border rounded-xl shadow-elevated w-72 max-h-96 overflow-y-auto p-2">
          {REGIONS.map((region) => {
            const regionCodes = region.states.map((s) => s.code);
            const allSelected = regionCodes.every((c) => selectedStates.includes(c));
            const someSelected = regionCodes.some((c) => selectedStates.includes(c));
            return (
              <div key={region.label} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleRegion(regionCodes)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted text-left"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${allSelected ? 'bg-primary border-primary' : someSelected ? 'bg-primary/40 border-primary' : 'border-border'}`}
                  >
                    {(allSelected || someSelected) && (
                      <span className="block w-1.5 h-1.5 rounded-sm bg-white" />
                    )}
                  </span>
                  <span className="text-xs font-semibold text-foreground uppercase tracking-wide">
                    Região {region.label}
                  </span>
                </button>
                <div className="pl-4">
                  {region.states.map((st) => (
                    <button
                      key={st.code}
                      type="button"
                      onClick={() => toggleState(st.code)}
                      className="w-full flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-muted text-left"
                    >
                      <span
                        className={`w-3 h-3 rounded border flex items-center justify-center shrink-0 ${selectedStates.includes(st.code) ? 'bg-primary border-primary' : 'border-border'}`}
                      >
                        {selectedStates.includes(st.code) && (
                          <span className="block w-1.5 h-1.5 rounded-sm bg-white" />
                        )}
                      </span>
                      <span className="text-xs text-foreground">
                        <span className="font-mono text-muted-foreground mr-1">{st.code}</span>
                        {st.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Live indicator badge ──────────────────────────────────────────────────────
interface LiveBadgeProps {
  isConnected: boolean;
  liveEventCount: number;
  lastEventAt: Date | null;
}

function LiveBadge({ isConnected, liveEventCount, lastEventAt }: LiveBadgeProps) {
  return (
    <div
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
        isConnected
          ? 'bg-success/10 text-success border-success/20'
          : 'bg-muted text-muted-foreground border-border'
      }`}
      title={
        isConnected
          ? `Conectado ao Supabase Realtime — ${liveEventCount} evento(s) recebido(s)${lastEventAt ? ` — último: ${lastEventAt.toLocaleTimeString('pt-BR')}` : ''}`
          : 'Aguardando conexão com Supabase Realtime…'
      }
    >
      <Radio size={11} className={isConnected ? 'animate-pulse' : ''} />
      {isConnected ? 'Ao Vivo' : 'Conectando…'}
      {isConnected && liveEventCount > 0 && (
        <span className="ml-0.5 bg-success/20 text-success rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none">
          {liveEventCount}
        </span>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AnalyticsRegionalPage() {
  const [selectedStates, setSelectedStates] = useState<string[]>(['RS', 'SC', 'PR']);

  const { refreshKey, lastPriceEvent, lastAlertFired, liveEventCount, isConnected, manualRefresh } =
    useRealtimeRegionalPrices(selectedStates);

  return (
    <AppLayout>
      <RoleGuard minRole="viewer">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <MapPin size={20} className="text-primary" />
                  <h1 className="text-2xl font-bold text-foreground">Analytics Regional</h1>
                  <LiveBadge
                    isConnected={isConnected}
                    liveEventCount={liveEventCount}
                    lastEventAt={lastPriceEvent?.at ?? null}
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  Análise comparativa de preços por estado e região do Brasil
                  {lastPriceEvent && (
                    <span className="ml-2 text-success font-medium">
                      · Atualizado às {lastPriceEvent.at.toLocaleTimeString('pt-BR')}
                      {lastPriceEvent.state ? ` (${lastPriceEvent.state})` : ''}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StateSelector selectedStates={selectedStates} onChange={setSelectedStates} />
                <button
                  type="button"
                  onClick={manualRefresh}
                  className="p-2 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  title="Atualizar dados"
                >
                  <RefreshCw size={15} />
                </button>
              </div>
            </div>

            {/* Live alert fired banner */}
            {lastAlertFired && (
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-warning/10 border border-warning/20 text-warning text-sm font-medium animate-pulse">
                <Radio size={14} />
                <span>
                  Alerta disparado em tempo real
                  {lastAlertFired.actualValue !== undefined && (
                    <>
                      {' '}
                      — valor atual: <strong>{lastAlertFired.actualValue.toFixed(2)}</strong>
                    </>
                  )}
                  {lastAlertFired.thresholdValue !== undefined && (
                    <> (limite: {lastAlertFired.thresholdValue.toFixed(2)})</>
                  )}
                  <span className="ml-2 text-warning/70 text-xs font-normal">
                    às {lastAlertFired.at.toLocaleTimeString('pt-BR')}
                  </span>
                </span>
              </div>
            )}

            {/* Selected states chips */}
            {selectedStates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedStates.map((s) => {
                  const stateName =
                    REGIONS.flatMap((r) => r.states).find((st) => st.code === s)?.name ?? s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSelectedStates(selectedStates.filter((x) => x !== s))}
                      className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors"
                    >
                      <span className="font-mono">{s}</span>
                      <span className="text-primary/70">{stateName}</span>
                      <span className="ml-0.5 text-primary/50 hover:text-primary">×</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* KPI Strip */}
            <RegionalKPIStrip selectedStates={selectedStates} refreshKey={refreshKey} />

            {/* Charts Row */}
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
              <div className="xl:col-span-3">
                <StateComparisonChart selectedStates={selectedStates} refreshKey={refreshKey} />
              </div>
              <div className="xl:col-span-2">
                <RegionalChainPriceIndexChart refreshKey={refreshKey} />
              </div>
            </div>

            {/* Chains Table */}
            <RegionalChainsTable selectedStates={selectedStates} refreshKey={refreshKey} />

            {/* Regional Price Report */}
            <RegionalPriceReport selectedStates={selectedStates} refreshKey={refreshKey} />

            {/* Year-over-Year Regional Trends */}
            <YoYRegionalTrends selectedStates={selectedStates} refreshKey={refreshKey} />

            {/* Alert Rules + Export side by side */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <RegionalAlertRules
                selectedStates={selectedStates}
                refreshKey={refreshKey}
                lastAlertFired={lastAlertFired}
              />
              <ExportRegionalReport selectedStates={selectedStates} />
            </div>

            {/* Price Spike Alerts */}
            <PriceSpikeAlerts selectedStates={selectedStates} refreshKey={refreshKey} />

            {/* Schedule Regional Scans + Chain Inventory side by side */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <ScheduleRegionalScans selectedStates={selectedStates} />
              <RegionalChainInventory selectedStates={selectedStates} refreshKey={refreshKey} />
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
