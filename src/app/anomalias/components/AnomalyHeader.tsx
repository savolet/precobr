'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { TimeRange } from '../page';

interface AnomalyHeaderProps {
  timeRange: TimeRange;
  onTimeRangeChange: (r: TimeRange) => void;
  onRefresh: () => void;
}

const RANGES: { value: TimeRange; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
];

export default function AnomalyHeader({
  timeRange,
  onTimeRangeChange,
  onRefresh,
}: AnomalyHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle size={22} className="text-warning" />
          <h1 className="page-title">Detecção de Anomalias</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Picos de preço estatisticamente incomuns vs. padrões sazonais por produto e rede
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="flex items-center bg-muted rounded-lg p-1 gap-0.5">
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => onTimeRangeChange(r.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 ${
                timeRange === r.value
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all duration-150 text-xs font-medium"
        >
          <RefreshCw size={13} />
          <span>Atualizar</span>
        </button>
      </div>
    </div>
  );
}
